import { and, count, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { scheduleRun, searchSchedule, type Db, type DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';
import { consumerSkillBlocks, consumerSkillOffMessage, type ConsumerSkillKey } from '../consumer-skills';
import { describeSavedQuery, savedSearchQuerySchema, type SavedSearchQuery } from '../listings/search-url';
import { nextRunFor } from '../schedules/next-run';
import { SAVED_QUERY_VERSION, ScheduleError } from '../schedules/manage-schedules';
import { readProposal, signProposal } from '../acting/signed';
import { areaQuery, MAX_TASKS, readSections, TASK_SECTION_TEXT, TASK_SECTIONS, taskInputSchema, whenText, type TaskInput, type TaskStep } from './sections';
import type { TaskReport } from './report';

/**
 * Tasks' own reads and writes (ADR 0080, C8 decision 5): rows of `search_schedule` with `kind = 'task'`, beside the
 * buyer's saved searches but never mixed with them. `can()` is the schedule's — the owner only. Creating one needs
 * Tasks switched on (an "acts" skill, off until then); pausing, deleting and reading never do.
 */

export type TaskSummary = {
  id: string;
  name: string;
  area: string;
  /** The buyer's own words, when the guide set it up. */
  prompt: string;
  sections: TaskStep[];
  when: string;
  cadence: string;
  status: 'active' | 'paused' | 'failing' | 'done';
  skipEmpty: boolean;
  timezone: string;
  nextRunAt: Date;
  lastRunAt: Date | null;
};

/** A task in the list, with its newest run: how it ended and how many rows it found. */
export type ListedTask = TaskSummary & { last: { at: Date; status: string; found: number } | null };

export type TaskRun = { id: string; scheduledFor: Date; status: string; summary: string | null; summarySource: string; emailStatus: string; report: TaskReport | null };

const resource = (ownerId: string, id?: string) => (id ? { type: 'schedule', id, ownerId } : { type: 'schedule', ownerId });
const asDate = (v: Date | string) => (v instanceof Date ? v : new Date(v));

function toSummary(row: typeof searchSchedule.$inferSelect): TaskSummary {
  const q = savedSearchQuerySchema.safeParse(row.query);
  return {
    id: row.id,
    name: row.name,
    area: q.success ? describeSavedQuery(q.data) : 'Your search',
    prompt: row.prompt,
    sections: readSections(row.sections),
    when: whenText(row),
    cadence: row.cadence,
    status: row.status,
    skipEmpty: row.skipEmpty,
    timezone: row.timezone,
    nextRunAt: asDate(row.nextRunAt),
    lastRunAt: row.lastRunAt ? asDate(row.lastRunAt) : null,
  };
}

export async function createTask(db: Db, actor: Actor, input: unknown, opts: { now?: Date } = {}): Promise<TaskSummary> {
  if (!can(actor, 'schedule:create', resource(actor.userId))) throw new ScheduleError('You need an account to set up a task', 'refused');
  const block = (await consumerSkillBlocks(db, actor)).get('tasks');
  if (block) throw new ScheduleError(consumerSkillOffMessage('tasks', block), 'refused');
  const parsed = taskInputSchema.safeParse(input);
  if (!parsed.success) throw new ScheduleError(parsed.error.issues[0]?.message ?? 'That task could not be saved', 'invalid');
  const t: TaskInput = parsed.data;
  const [existing] = await db.select({ n: count() }).from(searchSchedule).where(and(eq(searchSchedule.userId, actor.userId), eq(searchSchedule.kind, 'task'), sql`${searchSchedule.status} <> 'done'`));
  if ((existing?.n ?? 0) >= MAX_TASKS) throw new ScheduleError(`You can have ${MAX_TASKS} tasks. Delete one to add another.`, 'limit');
  const now = opts.now ?? new Date();
  const [row] = await db
    .insert(searchSchedule)
    .values({
      userId: actor.userId,
      kind: 'task',
      name: t.name,
      prompt: t.prompt,
      query: areaQuery(t.area),
      promptVersion: SAVED_QUERY_VERSION,
      sections: t.sections,
      skipEmpty: t.skipEmpty,
      cadence: t.cadence,
      sendAtMinute: t.sendAtMinute,
      sendOnWeekday: t.sendOnWeekday ?? null,
      timezone: t.timezone,
      nextRunAt: nextRunFor({ cadence: t.cadence, sendAtMinute: t.sendAtMinute, timezone: t.timezone, sendOnWeekday: t.sendOnWeekday, after: now }),
    })
    .returning();
  return toSummary(row!);
}

/** The buyer's tasks, newest first, each with its last run. One read. */
export async function listTasks(db: DbOrTx, actor: Actor): Promise<ListedTask[]> {
  if (!can(actor, 'schedule:read', resource(actor.userId))) return [];
  const rows = await db
    .select({
      task: searchSchedule,
      // Named in full: Drizzle writes a lone table's columns bare, and a bare "id" in here is the run's own.
      last: sql<{ at: string; status: string; found: number | null } | null>`(select jsonb_build_object('at', r.scheduled_for, 'status', r.status, 'found', r.new_count) from schedule_run r where r.schedule_id = "search_schedule"."id" order by r.scheduled_for desc, r.id desc limit 1)`,
    })
    .from(searchSchedule)
    .where(and(eq(searchSchedule.userId, actor.userId), eq(searchSchedule.kind, 'task')))
    .orderBy(desc(searchSchedule.createdAt), desc(searchSchedule.id))
    .limit(50);
  return rows.map((r) => ({ ...toSummary(r.task), last: r.last ? { at: new Date(r.last.at), status: r.last.status, found: r.last.found ?? 0 } : null }));
}

async function ownTask(db: DbOrTx, actor: Actor, id: string, action: 'schedule:read' | 'schedule:manage') {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db.select().from(searchSchedule).where(and(eq(searchSchedule.id, id), eq(searchSchedule.kind, 'task'))).limit(1);
  return row && can(actor, action, resource(row.userId, row.id)) ? row : null;
}

/** One task and its latest reports, newest first. Two reads. */
export async function getTask(db: DbOrTx, actor: Actor, id: string, opts: { runs?: number } = {}): Promise<{ task: TaskSummary; runs: TaskRun[] } | null> {
  const row = await ownTask(db, actor, id, 'schedule:read');
  if (!row) return null;
  const runs = await db
    .select({ id: scheduleRun.id, scheduledFor: scheduleRun.scheduledFor, status: scheduleRun.status, summary: scheduleRun.summary, summarySource: scheduleRun.summarySource, emailStatus: scheduleRun.emailStatus, report: scheduleRun.report })
    .from(scheduleRun)
    .where(eq(scheduleRun.scheduleId, row.id))
    .orderBy(desc(scheduleRun.scheduledFor), desc(scheduleRun.id))
    .limit(opts.runs ?? 10);
  return { task: toSummary(row), runs: runs.map((r) => ({ ...r, scheduledFor: asDate(r.scheduledFor), report: (r.report as TaskReport | null) ?? null })) };
}

/** A task's newest report, for a chat about it: null when the task is not this person's, or has no report yet. */
export async function latestReport(db: DbOrTx, actor: Actor, id: string): Promise<{ task: TaskSummary; run: TaskRun & { report: TaskReport } } | null> {
  const found = await getTask(db, actor, id);
  const run = found?.runs.find((r): r is TaskRun & { report: TaskReport } => r.report !== null);
  return found && run ? { task: found.task, run } : null;
}

export type FinishedRun = { id: string; taskId: string; taskName: string; at: Date; failed: boolean; found: number };

/** This person's latest task runs that have something to say, newest first: a report with news, or one that could not run. One read. */
export async function finishedRuns(db: DbOrTx, actor: Actor, limit: number): Promise<FinishedRun[]> {
  if (!can(actor, 'schedule:read', resource(actor.userId))) return [];
  const rows = await db
    .select({ id: scheduleRun.id, taskId: searchSchedule.id, taskName: searchSchedule.name, at: scheduleRun.finishedAt, status: scheduleRun.status, found: scheduleRun.newCount })
    .from(scheduleRun)
    .innerJoin(searchSchedule, eq(searchSchedule.id, scheduleRun.scheduleId))
    .where(and(eq(scheduleRun.userId, actor.userId), eq(searchSchedule.kind, 'task'), inArray(scheduleRun.status, ['delivered', 'failed']), isNotNull(scheduleRun.finishedAt)))
    .orderBy(desc(scheduleRun.finishedAt), desc(scheduleRun.id))
    .limit(limit);
  return rows.map((r) => ({ id: r.id, taskId: r.taskId, taskName: r.taskName, at: asDate(r.at!), failed: r.status === 'failed', found: r.found ?? 0 }));
}

export type AgentRun = { id: string; taskId: string; taskName: string; at: Date; timezone: string; found: number; skipped: boolean };

/** The runs of this person's tasks in which an agent had a step, newest first, at most ten. One read; none for an agent no step uses. */
export async function agentRuns(db: DbOrTx, actor: Actor, agent: ConsumerSkillKey): Promise<AgentRun[]> {
  const keys = TASK_SECTIONS.filter((s) => TASK_SECTION_TEXT[s].agent === agent);
  if (!keys.length || !can(actor, 'schedule:read', resource(actor.userId))) return [];
  const rows = (await db.execute(sql`
    select r.id, s.id as task_id, s.name, s.timezone, r.scheduled_for as at,
           sum(jsonb_array_length(x -> 'rows'))::int as found, bool_and(x ? 'skipped') as skipped
    from schedule_run r
    join search_schedule s on s.id = r.schedule_id and s.kind = 'task'
    cross join lateral jsonb_array_elements(r.report -> 'sections') x
    where r.user_id = ${actor.userId} and x ->> 'key' in ${keys}
    group by r.id, s.id
    order by r.scheduled_for desc, r.id desc
    limit 10`)) as unknown as { id: string; task_id: string; name: string; timezone: string; at: Date | string; found: number; skipped: boolean }[];
  return rows.map((r) => ({ id: r.id, taskId: r.task_id, taskName: r.name, at: asDate(r.at), timezone: r.timezone, found: Number(r.found), skipped: r.skipped }));
}

/** Pause or resume. Resuming re-anchors to the next real slot (the alerts' reasoning); a done task cannot resume. */
export async function setTaskStatus(db: DbOrTx, actor: Actor, id: string, status: 'active' | 'paused', opts: { now?: Date } = {}): Promise<void> {
  const row = await ownTask(db, actor, id, 'schedule:manage');
  if (!row) throw new ScheduleError('No such task', 'not_found');
  if (row.status === 'done') throw new ScheduleError('That task has already run. Set up a new one.', 'invalid');
  const resuming = status === 'active' && row.status !== 'active';
  await db
    .update(searchSchedule)
    .set({
      status,
      consecutiveFailures: resuming ? 0 : row.consecutiveFailures,
      ...(resuming ? { nextRunAt: nextRunFor({ cadence: row.cadence, sendAtMinute: row.sendAtMinute, timezone: row.timezone, sendOnWeekday: row.sendOnWeekday ?? undefined, after: opts.now ?? new Date() }), unsubscribedAt: null } : {}),
      updatedAt: sql`now()`,
    })
    .where(eq(searchSchedule.id, row.id));
}

export async function setTaskSkipEmpty(db: DbOrTx, actor: Actor, id: string, skipEmpty: boolean): Promise<void> {
  const row = await ownTask(db, actor, id, 'schedule:manage');
  if (!row) throw new ScheduleError('No such task', 'not_found');
  await db.update(searchSchedule).set({ skipEmpty, updatedAt: sql`now()` }).where(eq(searchSchedule.id, row.id));
}

/** Delete a task and, by cascade, its reports. */
export async function deleteTask(db: DbOrTx, actor: Actor, id: string): Promise<void> {
  const row = await ownTask(db, actor, id, 'schedule:manage');
  if (!row) throw new ScheduleError('No such task', 'not_found');
  await db.delete(searchSchedule).where(eq(searchSchedule.id, row.id));
}

/** How many of a set of schedule ids are tasks — the unsubscribe page says "task" rather than "saved search". */
export async function countTasks(db: DbOrTx, ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const [r] = await db.select({ n: count() }).from(searchSchedule).where(and(inArray(searchSchedule.id, ids), eq(searchSchedule.kind, 'task')));
  return Number(r?.n ?? 0);
}

// ── the guide's card (decision 12): a signed proposal, saved only on Accept ──

/** What the card shows: the server's words for what will be saved, never the model's. Pure. */
export function describeTaskInput(t: TaskInput): { name: string; when: string; area: string; sections: TaskStep[] } {
  return { name: t.name, when: whenText(t), area: describeSavedQuery(areaQuery(t.area) as SavedSearchQuery), sections: t.sections };
}

export function signTaskProposal(t: TaskInput, secret: string, opts: { now?: Date } = {}): string {
  return signProposal('task', t, secret, opts);
}

/** Accept the guide's card: the token's task, saved for the signed-in buyer, through the same checks as the page. */
export async function acceptTaskProposal(db: Db, actor: Actor, token: string, secret: string, opts: { now?: Date } = {}): Promise<TaskSummary> {
  const t = readProposal('task', token, z.unknown(), secret, opts);
  if (t === null) throw new ScheduleError('That card has expired. Ask the guide again.', 'invalid');
  return createTask(db, actor, t, opts);
}
