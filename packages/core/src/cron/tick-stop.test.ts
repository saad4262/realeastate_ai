import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import { runTick, type TickJob } from './tick';
import { runLeadUnderstanding } from '../leads/understand';
import { runSocialUnderstanding } from '../social/understand';
import { decideRun } from '../workflows/decide';
import { runWorkflowTick } from '../workflows/engine';

/**
 * The minute tick's stop (P0-1): a slow model call must not run the tick past its 60 s, and what the stop cuts is
 * left for the next tick — never recorded as "failed" or decided as "Not sure".
 */
const NOW = new Date('2026-12-26T00:00:00Z');
const ENV = {} as NodeJS.ProcessEnv;
const text = (q: SQL) => new PgDialect().sqlToQuery(q).sql;

/** Answers by what the statement is; records every statement. */
function fakeDb(claimed: Record<string, unknown>[]) {
  const ran: string[] = [];
  const db = {
    execute: async (q: SQL) => {
      const s = text(q);
      ran.push(s);
      if (s.includes('ai_run')) return [{ agency: '0', total: '0' }];
      if (/returning (l|m)\.id/.test(s) && !s.includes("ai_status = 'off'")) return claimed;
      if (s.includes('select l.message')) return [{ message: 'We want to sell', mail: null, subject: null }];
      return [];
    },
  };
  return { db: db as unknown as Db, ran };
}

describe('the tick runner hands every round its stop', () => {
  it('aborts when the budget is spent, in real time', async () => {
    const job: TickJob = {
      name: 'slow',
      mode: 'once',
      run: async (_round, signal) => {
        await new Promise((done) => signal.addEventListener('abort', done));
        return { result: { stopped: signal.aborted }, more: false };
      },
    };
    // The runner starts no round with under MIN_ROUND_MS (2 s) left, so the smallest real budget is just above it.
    const r = await runTick([job], { budgetMs: 2_100, minute: 0 });
    expect(r.jobs.slow?.result).toEqual({ stopped: true });
  });
});

describe('a lead the stop cuts', () => {
  it('is released with the rest of the batch for the next tick, not marked failed', async () => {
    const { db, ran } = fakeDb([
      { id: '00000000-0000-4000-8000-000000000001', agency_id: 'a1', assigned_to: null },
      { id: '00000000-0000-4000-8000-000000000002', agency_id: 'a1', assigned_to: null },
    ]);
    const stop = new AbortController();
    const report = await runLeadUnderstanding(
      db,
      async ({ signal }) => {
        expect(signal).toBe(stop.signal);
        stop.abort();
        throw new Error('This operation was aborted');
      },
      NOW,
      10,
      { env: ENV, signal: stop.signal },
    );
    expect(report).toMatchObject({ claimed: 2, failed: 0, skipped: 2 });
    expect(ran.some((s) => /ai_status = \$\d/.test(s))).toBe(false);
    const release = ran.find((s) => s.includes('set ai_understood_at = null'));
    expect(release).toMatch(/ai_status is null and id in \(\$1::uuid, \$2::uuid\)/);
  });

  it('starts no lead once the stop has come', async () => {
    const { db, ran } = fakeDb([{ id: '00000000-0000-4000-8000-000000000001', agency_id: 'a1', assigned_to: null }]);
    let asked = 0;
    const report = await runLeadUnderstanding(db, async () => (asked++, { intent: 'not_sure' }) as never, NOW, 10, { env: ENV, signal: AbortSignal.abort() });
    expect(asked).toBe(0);
    expect(report).toMatchObject({ skipped: 1, failed: 0 });
    expect(ran.some((s) => s.includes('set ai_understood_at = null'))).toBe(true);
  });
});

describe('a social message the stop cuts', () => {
  it('is released, not marked failed', async () => {
    const { db, ran } = fakeDb([{ id: '00000000-0000-4000-8000-000000000003', agency_id: 'a1', text: 'Selling soon?' }]);
    const stop = new AbortController();
    const report = await runSocialUnderstanding(
      db,
      async () => {
        stop.abort();
        throw new Error('This operation was aborted');
      },
      NOW,
      10,
      ENV,
      stop.signal,
    );
    expect(report).toMatchObject({ failed: 0, skipped: 1 });
    expect(ran.some((s) => s.includes('intent_status = '))).toBe(false);
    expect(ran.some((s) => s.includes('set intent_at = null'))).toBe(true);
  });
});

describe('a workflow decision the stop cuts', () => {
  const owner = { userId: 'u1', agencyId: 'a1', membershipRole: 'owner' } as const;
  const decide = { question: 'Sell or buy?', choices: [{ label: 'Sell', actions: [] }, { label: 'Buy', actions: [] }] } as never;
  const db = {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ enabled: true }] }) }) }),
    execute: async (q: SQL) => (text(q).includes('ai_run') ? [{ agency: '0', total: '0' }] : [{ message: 'We want to sell', mail: null, subject: null }]),
  } as unknown as Db;
  const facts = { agencyId: 'a1', leadId: 'l1', appointmentId: null };

  it('is thrown, so the event is asked again — never run as "Not sure"', async () => {
    const stop = new AbortController();
    const cut = async () => {
      stop.abort();
      throw new Error('This operation was aborted');
    };
    await expect(decideRun(db, owner, decide, facts, cut, { env: ENV, signal: stop.signal })).rejects.toThrow('aborted');
    // Any other failure still is "Not sure", as before.
    await expect(decideRun(db, owner, decide, facts, async () => Promise.reject(new Error('network')), { env: ENV })).resolves.toMatchObject({ by: 'failed' });
  });

  /** One claimed event; reading its workflows is counted and may cut the tick. Records every update. */
  function eventDb(onRead: () => void = () => undefined) {
    const updates: Record<string, unknown>[] = [];
    let reads = 0;
    const chain = (rows: () => unknown[]) => {
      const c: Record<string, unknown> = {};
      for (const m of ['select', 'from', 'where', 'orderBy', 'limit', 'for']) c[m] = () => c;
      c.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve().then(rows).then(res, rej);
      return c;
    };
    const ev = { id: 'ev-1', agencyId: 'a1', kind: 'lead.created', origin: 'website', attempts: 0, occurredAt: NOW, claimedAt: NOW, processedAt: null };
    const db = {
      transaction: async (fn: (t: unknown) => Promise<unknown>) =>
        fn({ select: () => chain(() => [{ id: 'ev-1' }]), update: () => ({ set: () => ({ where: () => ({ returning: async () => [ev] }) }) }) }),
      select: () => chain(() => {
        reads += 1;
        onRead();
        return [];
      }),
      update: () => ({ set: (s: Record<string, unknown>) => ({ where: async () => void updates.push(s) }) }),
    } as unknown as Db;
    return { db, updates, reads: () => reads };
  }

  it('starts no event once the stop has come, and spends no attempt', async () => {
    const { db, updates, reads } = eventDb();
    const report = await runWorkflowTick(db, NOW, 10, { scans: false, signal: AbortSignal.abort() });
    expect(reads()).toBe(0);
    expect(report).toMatchObject({ events: 0, failed: 0 });
    expect(updates).toEqual([{ claimedAt: null }]);
  });

  it('an event the stop cuts mid-way goes back to the queue — not a failed attempt', async () => {
    const stop = new AbortController();
    const { db, updates } = eventDb(() => {
      stop.abort();
      throw new Error('This operation was aborted');
    });
    const report = await runWorkflowTick(db, NOW, 10, { scans: false, signal: stop.signal });
    expect(report).toMatchObject({ events: 0, failed: 0 });
    expect(updates).toEqual([{ claimedAt: null }]);
  });
});
