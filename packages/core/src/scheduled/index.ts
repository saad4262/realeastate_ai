import { sql } from 'drizzle-orm';
import type { Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { automationLog, deleteAutomation, listAutomations, setAutomationStatus, type AutomationLogLine } from '../automation';
import { isConsumerSkillKey, type ConsumerSkillKey } from '../consumer-skills/catalog';
import { deleteSchedule, describeCadence, listSchedules, updateSchedule } from '../schedules';
import { deleteTask, listTasks, setTaskStatus, stepKey, stepText, TASK_SECTION_TEXT, TASK_SECTIONS } from '../tasks';

/**
 * Everything a buyer has running by itself, as one list (ADR 0122): tasks, saved-search alerts and automations. They are
 * three tables with three runners; to the buyer they are one thing. Each write goes to its own module, which asks `can()`.
 */

export const SCHEDULED_KINDS = ['task', 'alert', 'automation'] as const;
export type ScheduledKind = (typeof SCHEDULED_KINDS)[number];

export type ScheduledItem = {
  kind: ScheduledKind;
  id: string;
  name: string;
  /** "Every Monday, 7:00 am"; for an automation, what it does and how soon: its name says when. */
  when: string;
  /** What it does, a line each, with the agent that does it: the one whose chat set it up, when there is one. */
  does: { text: string; agent: ConsumerSkillKey }[];
  /** Where it looks; null for an automation, whose name says it. */
  area: string | null;
  /** The buyer's own words, when the guide set it up. */
  asked: string | null;
  status: 'active' | 'paused' | 'failing' | 'done';
  /** The next run, when it has a clock and is on. */
  nextRunAt: Date | null;
  timezone: string;
  /** The agent and the chat it was set up in. */
  agentKey: ConsumerSkillKey | null;
  threadId: string | null;
  createdAt: Date;
};

const agentOf = (key: string | null) => (isConsumerSkillKey(key) ? key : null);

/** Newest first. Three reads, together; none of another person's. */
export async function listScheduled(db: Db, actor: Actor): Promise<ScheduledItem[]> {
  const [tasks, alerts, automations] = await Promise.all([listTasks(db, actor), listSchedules(db, actor), listAutomations(db, actor)]);
  return [
    ...tasks.map((t): ScheduledItem => ({
      kind: 'task', id: t.id, name: t.name, when: t.when, area: t.area, asked: t.prompt || null, status: t.status, timezone: t.timezone,
      does: t.sections.map((s) => ({ text: stepText(s), agent: agentOf(t.agentKey) ?? TASK_SECTION_TEXT[stepKey(s)].agent })),
      nextRunAt: t.status === 'active' ? t.nextRunAt : null, agentKey: agentOf(t.agentKey), threadId: t.threadId, createdAt: t.createdAt,
    })),
    ...alerts.map((a): ScheduledItem => ({
      kind: 'alert', id: a.id, name: a.name, when: describeCadence(a), area: a.description, asked: a.prompt, status: a.status, timezone: a.timezone,
      does: [{ text: 'Emails you the new homes', agent: 'property_search' }],
      nextRunAt: a.status === 'active' ? a.nextRunAt : null, agentKey: null, threadId: a.threadId, createdAt: a.createdAt,
    })),
    ...automations.map((a): ScheduledItem => ({
      kind: 'automation', id: a.id, name: a.when, when: a.then, area: null, asked: null, status: a.status === 'active' ? 'active' : 'paused', timezone: 'Australia/Sydney',
      does: [{ text: a.then.split(' · ')[0]!, agent: 'property_monitor' }], nextRunAt: null, agentKey: agentOf(a.agentKey), threadId: a.threadId, createdAt: a.createdAt,
    })),
  ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export type Activity = {
  id: string;
  kind: ScheduledKind;
  itemId: string;
  name: string;
  at: Date;
  timezone: string;
  /** "3 results" / "Nothing new" / "Could not finish" / what an automation found. */
  text: string;
  failed: boolean;
  /** Where it can be read in full. */
  href: string | null;
  /** An automation changed the shortlist and that can still be taken back. */
  undo: boolean;
};

/** How a run ended, in words: the count is the one its report stored, never worked out here. */
export function runText(r: { status: string; found: number; skipped?: boolean }): string {
  if (r.status === 'failed') return 'Could not finish. The next run tries again.';
  if (r.status === 'running') return 'Running now';
  if (r.skipped) return 'Skipped, the agent was off';
  return r.found ? `${r.found} ${r.found === 1 ? 'result' : 'results'}` : 'Nothing new this time';
}

const eventActivity = (e: AutomationLogLine): Activity => ({
  id: e.id, kind: 'automation', itemId: e.automationId, name: e.address, at: e.createdAt, timezone: 'Australia/Sydney', failed: false,
  text: `${e.text}${e.actionTaken === 'added' ? ' Added to your shortlist.' : e.actionTaken === 'removed' ? ' Taken off your shortlist.' : ''}${e.undoneAt ? ' Undone.' : ''}`,
  href: e.listingId ? `/listing/${e.listingId}` : e.propertyId ? `/property/${e.propertyId}` : null,
  undo: Boolean(e.actionTaken && !e.undoneAt),
});

/**
 * What ran, newest first. With `agent`, only that agent's part: the runs of tasks set up in its chat, and of any task
 * it had a step in. Two reads.
 */
export async function scheduledActivity(db: Db, actor: Actor, opts: { agent?: ConsumerSkillKey; limit?: number } = {}): Promise<Activity[]> {
  if (!can(actor, 'schedule:read', { type: 'schedule', ownerId: actor.userId })) return [];
  const limit = opts.limit ?? 40;
  const keys = opts.agent ? TASK_SECTIONS.filter((s) => TASK_SECTION_TEXT[s].agent === opts.agent) : [];
  const mine = sql`select x from jsonb_array_elements(r.report -> 'sections') x where x ->> 'key' in ${keys.length ? keys : ['']}`;
  const [runs, events] = await Promise.all([
    db.execute(sql`
      select r.id, s.id as item_id, s.kind, s.name, s.timezone, r.scheduled_for as at, r.status,
             ${opts.agent ? sql`case when s.agent_key = ${opts.agent} then coalesce(r.new_count, 0) else (select coalesce(sum(jsonb_array_length(m.x -> 'rows')), 0)::int from (${mine}) m) end` : sql`coalesce(r.new_count, 0)`} as found,
             ${opts.agent ? sql`coalesce(s.agent_key, '') <> ${opts.agent} and (select bool_and(m.x ? 'skipped') from (${mine}) m)` : sql`false`} as skipped
      from schedule_run r join search_schedule s on s.id = r.schedule_id
      where r.user_id = ${actor.userId} ${opts.agent ? sql`and s.kind = 'task' and (s.agent_key = ${opts.agent} or exists (${mine}))` : sql``}
      order by r.scheduled_for desc, r.id desc limit ${limit}`) as unknown as Promise<{ id: string; item_id: string; kind: string; name: string; timezone: string; at: Date | string; status: string; found: number; skipped: boolean | null }[]>,
    opts.agent && opts.agent !== 'property_monitor' ? [] : automationLog(db, actor, { limit }),
  ]);
  return [
    ...runs.map((r): Activity => {
      const kind = r.kind === 'task' ? 'task' : 'alert';
      return {
        id: r.id, kind, itemId: r.item_id, name: r.name, at: new Date(r.at), timezone: r.timezone, failed: r.status === 'failed', undo: false,
        text: runText({ status: r.status, found: Number(r.found), skipped: r.skipped ?? false }),
        href: r.status === 'failed' || r.status === 'running' ? null : kind === 'task' ? `/account/tasks/${r.item_id}?run=${r.id}` : `/chat?alert=${r.id}`,
      };
    }),
    ...events.filter((e) => !opts.agent || e.agentKey === opts.agent).map(eventActivity),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, limit);
}

/** Switch one on or off. On needs room under the shared limit; the refusal says so. */
export async function setScheduledStatus(db: Db, actor: Actor, kind: ScheduledKind, id: string, status: 'active' | 'paused'): Promise<void> {
  if (kind === 'task') return setTaskStatus(db, actor, id, status);
  if (kind === 'automation') return setAutomationStatus(db, actor, id, status);
  await updateSchedule(db, actor, id, { status });
}

export async function deleteScheduled(db: Db, actor: Actor, kind: ScheduledKind, id: string): Promise<void> {
  if (kind === 'task') return deleteTask(db, actor, id);
  if (kind === 'automation') return deleteAutomation(db, actor, id);
  return deleteSchedule(db, actor, id);
}
