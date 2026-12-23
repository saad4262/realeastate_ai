import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import { automationBoard, buildBoardTasks, type BoardStepRow } from './board';

const listEveryAutomation = vi.hoisted(() => vi.fn());
const listAppointments = vi.hoisted(() => vi.fn());
vi.mock('../recurring', () => ({ listEveryAutomation }));
vi.mock('../appointments', async (real) => ({ ...(await real<object>()), listAppointments }));
beforeEach(() => {
  listEveryAutomation.mockReset().mockResolvedValue([{ key: 'task:1', source: 'task' }, { key: 'recurring:2', source: 'recurring' }]);
  listAppointments.mockReset().mockResolvedValue({ rows: [] });
});

const A = '11111111-1111-1111-1111-111111111111';
const ME = '22222222-2222-2222-2222-222222222222';
const dialect = new PgDialect();
function fakeDb() {
  const seen: { sql: string; params: unknown[] }[] = [];
  const db = {
    execute: async (q: Parameters<typeof dialect.sqlToQuery>[0]) => {
      const r = dialect.sqlToQuery(q);
      seen.push({ sql: r.sql, params: r.params });
      return [];
    },
  } as unknown as Db;
  return { db, seen };
}

describe('who sees the Automation Agent’s board (ADR 0131)', () => {
  it('nothing, and no statement, for someone with no agency, an outsider, or the platform admin viewing an agency', async () => {
    const { db, seen } = fakeDb();
    for (const a of [{ userId: 'x' }, { userId: 'x', agencyId: A }, { userId: 'x', agencyId: A, membershipRole: 'owner', via: 'platform' }] as Actor[]) {
      expect(await automationBoard(db, a)).toBeNull();
    }
    expect(seen).toHaveLength(0);
    expect(listEveryAutomation).not.toHaveBeenCalled();
  });
  it('an agent reads only their own tasks; an owner reads the agency’s; both only their agency', async () => {
    const agent = fakeDb();
    await automationBoard(agent.db, { userId: ME, agencyId: A, membershipRole: 'agent' });
    expect(agent.seen).toHaveLength(1);
    expect(agent.seen[0]!.sql).toMatch(/t\.agency_id = \$1::uuid and t\.user_id = \$2::uuid/);
    expect(agent.seen[0]!.params.slice(0, 2)).toEqual([A, ME]);
    const owner = fakeDb();
    await automationBoard(owner.db, { userId: ME, agencyId: A, membershipRole: 'owner' });
    expect(owner.seen[0]!.sql).not.toMatch(/t\.user_id = /);
    expect(owner.seen[0]!.params[0]).toBe(A);
  });
  it('routines are what repeats: a task is not one', async () => {
    const { db } = fakeDb();
    const board = await automationBoard(db, { userId: ME, agencyId: A, membershipRole: 'agent' });
    expect(board!.routines.map((r) => r.key)).toEqual(['recurring:2']);
  });
});

const now = new Date('2026-12-23T00:00:00Z');
const step = (task: string, tool: string, status: string, extra: Partial<BoardStepRow> = {}): BoardStepRow => ({
  id: task, title: `Task ${task}`, status: 'active', error: null, user_id: 'me', owner: 'Me', conversation_id: null, finished_at: null,
  step_id: `${task}-${tool}-${status}-${Math.random()}`, tool, step_status: status, run_at: null, remind_text: null, ...extra,
});

describe('the Automation Agent board (ADR 0131)', () => {
  it('a task’s progress is its done steps out of all of them, and its next run the soonest waiting step', () => {
    const { tasks } = buildBoardTasks(
      [step('a', 'add_note', 'done'), step('a', 'send_email', 'done'), step('a', 'set_lead_status', 'scheduled', { run_at: '2026-12-24T09:00:00Z' }), step('a', 'remind', 'blocked')],
      'me',
      now,
    );
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ total: 4, done: 2, percent: 50, nextAt: '2026-12-24T09:00:00.000Z', owner: null });
  });

  it('a task that is only a reminder is listed as a reminder, not a task; a past due one is overdue', () => {
    const { tasks, reminders } = buildBoardTasks([step('r', 'remind', 'scheduled', { run_at: '2026-12-22T09:00:00Z', remind_text: 'Call Ali' })], 'me', now);
    expect(tasks).toEqual([]);
    expect(reminders).toEqual([expect.objectContaining({ text: 'Call Ali', status: 'due', overdue: true, taskKey: 'task:r' })]);
  });

  it('a reminder step inside a longer task shows in both; someone else’s names its owner; due ones come first', () => {
    const { tasks, reminders } = buildBoardTasks(
      [step('x', 'remind', 'done', { user_id: 'other', owner: 'Sam' }), step('x', 'add_note', 'done', { user_id: 'other', owner: 'Sam' }), step('y', 'remind', 'scheduled', { run_at: '2026-12-30T09:00:00Z' })],
      'me',
      now,
    );
    expect(tasks.map((t) => [t.id, t.owner, t.percent])).toEqual([['x', 'Sam', 100]]);
    expect(reminders.map((r) => [r.taskKey, r.status, r.owner])).toEqual([['task:y', 'due', null], ['task:x', 'done', 'Sam']]);
  });

  it('a finished task has no next run', () => {
    const { tasks } = buildBoardTasks([step('d', 'add_note', 'scheduled', { status: 'cancelled', run_at: '2026-12-24T09:00:00Z' }), step('d', 'add_note', 'done', { status: 'cancelled' })], 'me', now);
    expect(tasks[0]!.nextAt).toBeNull();
  });
});
