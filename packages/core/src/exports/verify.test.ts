import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { getTableName, type SQL } from 'drizzle-orm';
import { PgDialect, type PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import type { TransactionalMessage } from '../email/transport';
import { ExportError } from './quick';
import { CODE_MINUTES, MAX_TRIES, requireExportWindow, sendExportCode, verifyExportCode, WINDOW_MINUTES } from './verify';

const A = '11111111-1111-1111-1111-111111111111';
const agent: Actor = { userId: 'u-agent', agencyId: A, membershipRole: 'agent' };
const NOW = new Date('2026-11-28T10:00:00Z');
const MIN = 60_000;
const sha = (id: string, code: string) => createHash('sha256').update(`${id}:${code}`).digest('hex');

/** Selects take queued results in order; writes are recorded with their table. Transactions run on the same fake. */
function fakeDb(results: unknown[][]) {
  const dialect = new PgDialect();
  const wheres: { table: string; sql: string; params: unknown[] }[] = [];
  const writes: { op: 'insert' | 'update' | 'delete'; table: string; values?: Record<string, unknown> }[] = [];
  let touched = false;
  const select = () => {
    touched = true;
    let table = '';
    const chain: Record<string, unknown> = {};
    for (const m of ['innerJoin', 'leftJoin', 'orderBy', 'limit']) chain[m] = () => chain;
    chain.from = (t: PgTable) => ((table = getTableName(t)), chain);
    chain.where = (c: SQL) => (wheres.push({ table, ...dialect.sqlToQuery(c) }), chain);
    chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(results.shift() ?? []).then(res, rej);
    return chain;
  };
  const db: Record<string, unknown> = {
    select,
    execute: async () => [],
    insert: (t: PgTable) => ({ values: async (values: Record<string, unknown>) => void writes.push({ op: 'insert', table: getTableName(t), values }) }),
    update: (t: PgTable) => ({ set: (values: Record<string, unknown>) => ({ where: async () => void writes.push({ op: 'update', table: getTableName(t), values }) }) }),
    delete: (t: PgTable) => ({ where: async () => void writes.push({ op: 'delete', table: getTableName(t) }) }),
  };
  db.transaction = async (fn: (tx: unknown) => Promise<unknown>) => fn(db);
  return { db: db as unknown as Db, wheres, writes, touched: () => touched };
}

function mailer(fail: boolean | 'throw' = false) {
  const sent: TransactionalMessage[] = [];
  return {
    sent,
    m: {
      sender: { from: { email: 'notices@example.test', name: 'LocalAgentHub' }, postalAddress: '1 Test St, Melbourne VIC 3000' },
      transport: {
        send: vi.fn(async (msg: TransactionalMessage) => {
          if (fail === 'throw') throw new Error('Resend down');
          if (fail) return { ok: false, error: 'invalid address', retryable: false };
          sent.push(msg);
          return { ok: true, id: 'em-1' };
        }),
      },
    } as unknown as Parameters<typeof sendExportCode>[2],
  };
}

const ME = [{ email: 'sam@agency.test', name: 'Sam' }];
const live = (over: Record<string, unknown> = {}) => ({ id: 'c-1', agencyId: A, userId: 'u-agent', codeHash: sha('c-1', '123456'), attempts: 0, expiresAt: new Date(NOW.getTime() + 5 * MIN), verifiedAt: null, createdAt: NOW, ...over });

describe('the email code before an export (ADR 0108)', () => {
  it('refuses a platform view or an actor with no agency before reading anything', async () => {
    for (const actor of [{ userId: 'x' }, { ...agent, via: 'platform' as const }] as Actor[]) {
      const f = fakeDb([]);
      await expect(sendExportCode(f.db, actor, mailer().m, NOW)).rejects.toBeInstanceOf(ExportError);
      await expect(verifyExportCode(f.db, actor, '123456', NOW)).rejects.toBeInstanceOf(ExportError);
      expect(f.touched()).toBe(false);
    }
  });

  it('sends nothing, and says why, when no mail is set up', async () => {
    const f = fakeDb([ME]);
    await expect(sendExportCode(f.db, agent, null, NOW)).rejects.toThrow(/Email is not set up/);
    expect(f.writes).toEqual([]);
  });

  it('stores only a hash, emails the six digits with no link, and audits the request', async () => {
    const f = fakeDb([ME, []]);
    const { sent, m } = mailer();
    expect(await sendExportCode(f.db, agent, m, NOW)).toEqual({ email: 'sam@agency.test' });
    const row = f.writes.find((w) => w.table === 'export_code')!.values!;
    const code = /Code: (\d{6})/.exec(sent[0]!.text)![1]!;
    expect(row.codeHash).toBe(sha(row.id as string, code));
    expect(JSON.stringify(row)).not.toContain(code);
    expect(row).toMatchObject({ agencyId: A, userId: 'u-agent', expiresAt: new Date(NOW.getTime() + CODE_MINUTES * MIN) });
    expect(f.writes.find((w) => w.table === 'audit_log')!.values).toMatchObject({ action: 'export_code_sent', refId: row.id });
    expect(sent[0]!.to.email).toBe('sam@agency.test');
    expect(sent[0]!.subject).not.toContain(code);
    expect(sent[0]!.html).toContain(code);
    expect(sent[0]!.html).not.toMatch(/<a\s/);
  });

  it('three codes in 15 minutes, ten a day', async () => {
    const recent = (n: number, minsAgo: number) => Array.from({ length: n }, () => ({ createdAt: new Date(NOW.getTime() - minsAgo * MIN) }));
    await expect(sendExportCode(fakeDb([ME, recent(3, 5)]).db, agent, mailer().m, NOW)).rejects.toThrow(/last 15 minutes/);
    await expect(sendExportCode(fakeDb([ME, recent(10, 120)]).db, agent, mailer().m, NOW)).rejects.toThrow(/10 codes a day/);
    // Two recent and seven older still sends.
    const ok = fakeDb([ME, [...recent(2, 5), ...recent(7, 120)]]);
    await sendExportCode(ok.db, agent, mailer().m, NOW);
    expect(ok.writes.some((w) => w.table === 'export_code' && w.op === 'insert')).toBe(true);
    // The window is counted for this member only.
    const counted = ok.wheres.find((w) => w.table === 'export_code')!;
    expect(counted.params).toContain('u-agent');
    expect(counted.params.map(String)).toContain(new Date(NOW.getTime() - 24 * 60 * MIN).toISOString());
  });

  it('a code that could not be emailed (refused, or the network failed) is deleted, so it neither works nor counts', async () => {
    for (const fail of [true, 'throw'] as const) {
      const f = fakeDb([ME, []]);
      await expect(sendExportCode(f.db, agent, mailer(fail).m, NOW)).rejects.toThrow(/could not be emailed/);
      expect(f.writes.at(-1)).toMatchObject({ op: 'delete', table: 'export_code' });
    }
  });

  it('a right code opens the window; it is looked up for this member in this agency, live and unused', async () => {
    const f = fakeDb([[live()]]);
    await verifyExportCode(f.db, agent, ' 123 456 ', NOW);
    expect(f.writes).toEqual([{ op: 'update', table: 'export_code', values: { verifiedAt: NOW } }]);
    const w = f.wheres[0]!;
    expect(w.params).toEqual(expect.arrayContaining(['u-agent', A, MAX_TRIES]));
    expect(w.sql).toContain('"verified_at" is null');
    expect(w.sql).toContain('"expires_at" >');
  });

  it('a wrong code counts a try and says how many are left; the fifth burns it and is audited', async () => {
    const f = fakeDb([[live()]]);
    await expect(verifyExportCode(f.db, agent, '654321', NOW)).rejects.toThrow('That code is not right. 4 tries left.');
    expect(f.writes).toEqual([{ op: 'update', table: 'export_code', values: { attempts: 1 } }]);
    const last = fakeDb([[live({ attempts: MAX_TRIES - 1 })]]);
    await expect(verifyExportCode(last.db, agent, '654321', NOW)).rejects.toThrow(/Too many wrong tries/);
    expect(last.writes.find((x) => x.table === 'audit_log')!.values).toMatchObject({ action: 'export_code_locked', refId: 'c-1' });
  });

  it('no live code (expired, used, burnt, or someone else’s) is refused; so is a malformed one, unread', async () => {
    await expect(verifyExportCode(fakeDb([[]]).db, agent, '123456', NOW)).rejects.toThrow(/expired or was used/);
    const f = fakeDb([]);
    for (const bad of ['12345', '1234567', 'abcdef', '']) await expect(verifyExportCode(f.db, agent, bad, NOW)).rejects.toThrow(/6-digit/);
    expect(f.touched()).toBe(false);
  });

  it('the gate: no window means needs_code; a code verified in the last 15 minutes lets the export run', async () => {
    const shut = fakeDb([[]]);
    const err = await requireExportWindow(shut.db, agent, NOW).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExportError);
    expect((err as ExportError).code).toBe('needs_code');
    expect(shut.wheres[0]!.params).toEqual(expect.arrayContaining(['u-agent', A]));
    expect(shut.wheres[0]!.params.map(String)).toContain(new Date(NOW.getTime() - WINDOW_MINUTES * MIN).toISOString());
    await expect(requireExportWindow(fakeDb([[{ verifiedAt: new Date(NOW.getTime() - 5 * MIN) }]]).db, agent, NOW)).resolves.toBeUndefined();
  });
});

describe('what the data page shows', () => {
  it('masks the address the code goes to', async () => {
    const { maskEmail } = await import('./verify');
    expect(maskEmail('sam@agency.test')).toBe('s•m@agency.test');
    expect(maskEmail('alexandra.jones@agency.test')).toBe('a••••••s@agency.test');
    expect(maskEmail('jo@x.test')).toBe('j•@x.test');
  });
});
