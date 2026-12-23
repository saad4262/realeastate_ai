import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';
import type { DbOrTx } from '@repo/db';
import { activeAutomationCount, MAX_ACTIVE_AUTOMATIONS, roomMessage, withAutomationRoom } from './allowance';

/** ADR 0131: twelve on at a time per person, tasks, repeating sends, workflows and AI skills together. */

const U = '22222222-2222-2222-2222-222222222222';
const dialect = new PgDialect();
function fakeTx(n: number) {
  const seen: { sql: string; params: unknown[] }[] = [];
  const tx = {
    execute: async (q: Parameters<typeof dialect.sqlToQuery>[0]) => {
      const r = dialect.sqlToQuery(q);
      seen.push({ sql: r.sql, params: r.params });
      return /count\(\*\)/.test(r.sql) ? [{ n: String(n) }] : [];
    },
  } as Record<string, unknown>;
  tx.transaction = async (fn: (t: unknown) => unknown) => fn(tx);
  return { tx: tx as unknown as DbOrTx, seen };
}
const refuse = (m: string): never => {
  throw new Error(m);
};

describe('the allowance of 12 (ADR 0131)', () => {
  it('is 12, and says so only when it is used up', () => {
    expect(MAX_ACTIVE_AUTOMATIONS).toBe(12);
    expect(roomMessage(11)).toBeNull();
    expect(roomMessage(12)).toContain('12 automations');
  });

  it('counts what is on of all four kinds, for this person, and not a workflow’s own tasks or a task of reminders only', async () => {
    const { tx, seen } = fakeTx(3);
    expect(await activeAutomationCount(tx, U)).toBe(3);
    const q = seen[0]!.sql;
    for (const t of ['from assistant_task t', 'from automation', 'from workflow', 'from agent_skill']) expect(q).toContain(t);
    expect(q).toContain("t.status = 'active'");
    expect(q).toContain("w.origin = 'workflow'");
    expect(q).toContain("s.tool <> 'remind'");
    expect(q).toContain('enabled and archived_at is null');
    expect(q).not.toMatch(/status = 'paused'/);
    expect(seen[0]!.params).toEqual([U, U, U, U]);
  });

  it('with 11 on, the write runs inside the lock; with 12, it never runs and the caller’s refusal is thrown', async () => {
    const ok = fakeTx(11);
    const write = vi.fn(async () => 'made');
    await expect(withAutomationRoom(ok.tx, U, refuse, write)).resolves.toBe('made');
    expect(ok.seen[0]!.sql).toContain('pg_advisory_xact_lock');
    expect(ok.seen[0]!.params).toContain(U);
    const full = fakeTx(12);
    const never = vi.fn();
    await expect(withAutomationRoom(full.tx, U, refuse, never)).rejects.toThrow('12 automations');
    expect(never).not.toHaveBeenCalled();
  });
});

describe('every way a console member turns something on asks for room (ADR 0131)', () => {
  const src = (...p: string[]) => readFileSync(join(__dirname, '..', ...p), 'utf8');
  it('a new or resumed repeating send, a new, changed or resumed workflow, a switched-on AI skill, an approved task', () => {
    expect(src('recurring', 'manage.ts').match(/withAutomationRoom\(/g)).toHaveLength(2);
    expect(src('workflows', 'manage.ts').match(/withAutomationRoom\(/g)).toHaveLength(3);
    expect(src('skills', 'skills.ts')).toMatch(/if \(enabled && !s\.enabled\) await withAutomationRoom\(db, s\.userId,/);
    expect(src('assistant', 'actions.ts')).toMatch(/withAutomationRoom\(tx, actor\.userId, taskLimit, \(t\) => activateTask\(/);
  });
  it('the owner’s allowance, not the admin’s who clicks', () => {
    expect(src('recurring', 'manage.ts')).toContain('withAutomationRoom(db, a.userId,');
    expect(src('workflows', 'manage.ts')).toContain('withAutomationRoom(db, w.ownerId,');
    expect(src('workflows', 'manage.ts')).toContain('withAutomationRoom(db, old.ownerId,');
  });
  it('a workflow’s own runs activate their tasks without it', () => {
    expect(src('workflows', 'engine.ts')).not.toContain('withAutomationRoom');
  });
});

describe('a task is refused before its card when 12 are on, unless it is only reminders (ADR 0131)', async () => {
  const { taskGate } = await import('../assistant/plan-task');
  const ctx = (n: number) => {
    const counted: string[] = [];
    const db = {
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
      execute: async (q: Parameters<typeof dialect.sqlToQuery>[0]) => (counted.push(dialect.sqlToQuery(q).sql), [{ n }]),
    };
    return { counted, ctx: { db, actor: { userId: U, agencyId: 'a1', membershipRole: 'agent' }, proposal: { conversationId: 'c1', turnId: 't', toolUseId: 'x', made: { count: 0 } }, handles: {}, timeZone: 'UTC', now: new Date() } as never };
  };
  it('at 12 a task of real steps is refused, and says why', async () => {
    const out = await taskGate(ctx(12).ctx, 'l');
    expect('stop' in out && JSON.stringify(out.stop.result)).toContain('12 automations');
  });
  it('at 11 it may go on to its card', async () => {
    expect(await taskGate(ctx(11).ctx, 'l')).toEqual({ key: 'c1:x' });
  });
  it('a reminder is never counted, even at 12', async () => {
    const c = ctx(12);
    expect(await taskGate(c.ctx, 'l', false)).toEqual({ key: 'c1:x' });
    expect(c.counted).toHaveLength(0);
  });
});
