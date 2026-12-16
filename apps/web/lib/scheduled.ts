import type { Db } from '@repo/db';
import { listScheduled, scheduledActivity, type ScheduledKind } from '@repo/core/scheduled';
import { AGENTS_WITH_TASKS, consumerSkill, SCHEDULING_SKILLS, type ConsumerSkillKey } from '@repo/core/consumer-skills/catalog';
import { MAX_ACTIVE_SCHEDULED } from '@repo/core/schedules';
import { daysApart } from './days';

/** What the right-hand panel shows (ADR 0122), in words already: the browser formats no date and counts nothing. */
export type ScheduledRow = {
  kind: ScheduledKind;
  id: string;
  name: string;
  when: string;
  area: string | null;
  asked: string | null;
  does: { text: string; agentKey: string; agent: string }[];
  on: boolean;
  /** Ran once: it has no switch. */
  done: boolean;
  status: string;
  next: string | null;
  threadId: string | null;
};
export type ActivityRow = { id: string; kind: ScheduledKind; itemId: string; name: string; text: string; time: string; href: string | null; failed: boolean; undo: boolean };
export type ScheduledData = { /** How many may be on at one time. */ max: number; items: ScheduledRow[]; /** Newest day first. */ days: { day: string; rows: ActivityRow[] }[] };

export const NO_SCHEDULED: ScheduledData = { max: MAX_ACTIVE_SCHEDULED, items: [], days: [] };

const STATUS: Record<string, string> = { active: 'On', paused: 'Off', failing: 'Stopped after errors', done: 'Done, it ran once' };
const at = (d: Date, timeZone: string) => d.toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone });

export function dayHeading(d: Date, now: Date): string {
  const ago = daysApart(d, now);
  if (ago <= 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  return d.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Australia/Sydney' });
}

/** Everything that runs by itself for Scheduled tasks; for an agent, only what was set up in its chat and what it did. */
export async function loadScheduled(db: Db, userId: string, agent: ConsumerSkillKey): Promise<ScheduledData> {
  const all = SCHEDULING_SKILLS.has(agent);
  if (!all && !AGENTS_WITH_TASKS.has(agent)) return NO_SCHEDULED;
  const actor = { userId };
  const [items, activity] = await Promise.all([listScheduled(db, actor), scheduledActivity(db, actor, all ? {} : { agent })]);
  const now = new Date();
  const days: ScheduledData['days'] = [];
  for (const a of activity) {
    const day = dayHeading(a.at, now);
    if (days.at(-1)?.day !== day) days.push({ day, rows: [] });
    days.at(-1)!.rows.push({ id: a.id, kind: a.kind, itemId: a.itemId, name: a.name, text: a.text, href: a.href, failed: a.failed, undo: a.undo, time: a.at.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: a.timezone }) });
  }
  return {
    max: MAX_ACTIVE_SCHEDULED,
    days,
    items: items
      .filter((x) => all || x.agentKey === agent)
      .map((x) => ({
        kind: x.kind, id: x.id, name: x.name, when: x.when, area: x.area, asked: x.asked, threadId: x.threadId,
        does: x.does.map((s) => ({ text: s.text, agentKey: s.agent, agent: consumerSkill(s.agent).name })),
        on: x.status === 'active', done: x.status === 'done', status: STATUS[x.status]!, next: x.nextRunAt ? at(x.nextRunAt, x.timezone) : null,
      })),
  };
}
