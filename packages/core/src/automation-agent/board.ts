import { sql } from 'drizzle-orm';
import type { Db } from '@repo/db';
import { listAppointments, APPOINTMENT_TYPE_LABELS } from '../appointments';
import { can, type Actor } from '../permissions';
import { listEveryAutomation, type AutomationRow } from '../recurring';

/**
 * What the Automation Agent shows (ADR 0131): its right-hand panel and its four pages. Nothing new is stored: meetings are
 * appointments, a scheduled task is an assistant task with its steps, a reminder is a task's `remind` step, and a routine is
 * anything that repeats (a repeating send, a workflow, a scheduled AI skill). Each read is narrowed to this person in core.
 * A fixed number of statements, none per row.
 */

export type BoardMeeting = { id: string; title: string; who: string | null; type: string; startsAt: string; endsAt: string; timezone: string; place: string | null; rescheduled: boolean };
export type BoardTask = {
  key: string;
  id: string;
  title: string;
  status: string;
  total: number;
  done: number;
  failed: number;
  /** Steps done out of all of them, 0–100: how far the task has got. */
  percent: number;
  nextAt: string | null;
  finishedAt: string | null;
  error: string | null;
  owner: string | null;
  conversationId: string | null;
};
export type BoardReminder = { id: string; taskKey: string; text: string; at: string | null; status: 'due' | 'done' | 'cancelled' | 'failed'; overdue: boolean; owner: string | null };
export type AutomationBoard = { meetings: BoardMeeting[]; tasks: BoardTask[]; reminders: BoardReminder[]; routines: AutomationRow[] };

export type BoardStepRow = {
  id: string;
  title: string;
  status: string;
  error: string | null;
  user_id: string;
  owner: string;
  conversation_id: string | null;
  finished_at: unknown;
  step_id: string;
  tool: string;
  step_status: string;
  run_at: unknown;
  remind_text: string | null;
};

const TASKS = 50;
const iso = (v: unknown): string | null => (v === null || v === undefined ? null : new Date(v as string | Date).toISOString());

/** Rows of task steps, in task then step order, into tasks with their progress and the reminders among the steps. Pure. */
export function buildBoardTasks(rows: readonly BoardStepRow[], actorId: string, now: Date): Pick<AutomationBoard, 'tasks' | 'reminders'> {
  const byTask = new Map<string, BoardStepRow[]>();
  for (const r of rows) byTask.set(r.id, [...(byTask.get(r.id) ?? []), r]);
  const tasks: BoardTask[] = [];
  const reminders: BoardReminder[] = [];
  for (const steps of byTask.values()) {
    const t = steps[0]!;
    const owner = t.user_id === actorId ? null : t.owner;
    for (const s of steps) {
      if (s.tool !== 'remind') continue;
      const status = s.step_status === 'done' || s.step_status === 'cancelled' || s.step_status === 'failed' ? s.step_status : 'due';
      const at = iso(s.run_at);
      reminders.push({ id: s.step_id, taskKey: `task:${t.id}`, text: s.remind_text ?? t.title, at, status, overdue: status === 'due' && at !== null && new Date(at).getTime() < now.getTime(), owner });
    }
    // A task that is only a reminder is a reminder, not a scheduled task.
    if (steps.every((s) => s.tool === 'remind')) continue;
    const done = steps.filter((s) => s.step_status === 'done').length;
    const waiting = steps.filter((s) => s.step_status === 'blocked' || s.step_status === 'scheduled').map((s) => iso(s.run_at)).filter((a): a is string => a !== null).sort();
    tasks.push({
      key: `task:${t.id}`,
      id: t.id,
      title: t.title,
      status: t.status,
      total: steps.length,
      done,
      failed: steps.filter((s) => s.step_status === 'failed').length,
      percent: Math.round((done / steps.length) * 100),
      nextAt: t.status === 'active' ? (waiting[0] ?? null) : null,
      finishedAt: iso(t.finished_at),
      error: t.error,
      owner,
      conversationId: t.conversation_id,
    });
  }
  reminders.sort((a, b) => Number(b.status === 'due') - Number(a.status === 'due') || (a.at ?? '').localeCompare(b.at ?? ''));
  return { tasks, reminders };
}

export async function automationBoard(db: Db, actor: Actor, now = new Date()): Promise<AutomationBoard | null> {
  if (!actor.agencyId || !can(actor, 'automation_status:read', { type: 'automation_status', agencyId: actor.agencyId })) return null;
  const mineOnly = !can(actor, 'automation_status:read_all', { type: 'automation_status', agencyId: actor.agencyId });

  const [page, steps, every] = await Promise.all([
    listAppointments(db, actor, { when: 'upcoming', limit: 30, now }).catch(() => null),
    db.execute<BoardStepRow>(sql`
      with t as (
        select t.id, t.title, t.status, t.error, t.user_id, coalesce(nullif(u.name, ''), u.email) as owner, t.conversation_id, t.created_at, t.finished_at
        from assistant_task t
        join "user" u on u.id = t.user_id
        where t.agency_id = ${actor.agencyId}::uuid ${mineOnly ? sql`and t.user_id = ${actor.userId}::uuid` : sql``}
          and t.status <> 'proposed' and t.created_at > now() - interval '30 days'
          and not exists (select 1 from proposed_action w where w.task_id = t.id and w.origin = 'workflow')
        order by t.created_at desc
        limit ${TASKS}
      )
      select t.id, t.title, t.status, t.error, t.user_id, t.owner, t.conversation_id, t.finished_at,
        p.id as step_id, p.tool, p.status as step_status, p.run_at, p.args->>'text' as remind_text
      from t
      join proposed_action p on p.task_id = t.id and p.task_seq is not null
      order by t.created_at desc, p.task_seq`),
    listEveryAutomation(db, actor),
  ]);

  const meetings = (page?.rows ?? [])
    .filter((a) => !a.participants.some((p) => p.userId === actor.userId && p.declined))
    .map(
      (a): BoardMeeting => ({
        id: a.id,
        title: a.title,
        who: a.contactName ?? (a.participants.length ? a.participants.map((p) => p.name).join(', ') : null),
        type: APPOINTMENT_TYPE_LABELS[a.type] ?? a.type,
        startsAt: a.startsAt.toISOString(),
        endsAt: a.endsAt.toISOString(),
        timezone: a.timezone,
        place: a.location ?? (a.meetingUrl ? 'Online' : null),
        rescheduled: a.status === 'rescheduled',
      }),
    );
  return { meetings, ...buildBoardTasks(steps, actor.userId, now), routines: every.filter((r) => r.source !== 'task') };
}
