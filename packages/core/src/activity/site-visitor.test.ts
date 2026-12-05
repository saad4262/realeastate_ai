import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import { claimSiteVisitor, GUIDE_FREE_QUESTIONS, hashVisitorIp, takeGuideQuestion, touchSiteVisitor, visitorIdFrom } from './site-visitor';

/** ADR 0111: the cookie is checked, the IP is never stored as itself, and a used-up visitor is refused. */

const V = '44444444-4444-4444-4444-444444444444';
const dbAnswering = (rows: unknown[]) => {
  let sqlText = '';
  const db = { execute: (q: { queryChunks?: unknown[] }) => ((sqlText = JSON.stringify(q)), Promise.resolve(rows)) } as unknown as Db;
  return { db, sql: () => sqlText };
};

describe('site visitor', () => {
  it('takes the cookie only when it is a uuid', () => {
    expect(visitorIdFrom(V.toUpperCase())).toBe(V);
    for (const bad of [undefined, null, '', 'x', `${V}'; drop`, '1234']) expect(visitorIdFrom(bad)).toBeNull();
  });

  it('hashes the IP under the secret, never returns it, and gives nothing without one', () => {
    const h = hashVisitorIp('203.0.113.9', 's');
    expect(h).toMatch(/^[0-9a-f]{32}$/);
    expect(h).not.toContain('203');
    expect(hashVisitorIp('203.0.113.9', 's')).toBe(h);
    expect(hashVisitorIp('203.0.113.9', 'other')).not.toBe(h);
    expect(hashVisitorIp('203.0.113.9', null)).toBeNull();
    expect(hashVisitorIp('unknown', 's')).toBeNull();
  });

  it('a question is allowed while the row comes back, refused when the guarded update returns none', async () => {
    const ok = dbAnswering([{ guide_questions: 3 }]);
    expect(await takeGuideQuestion(ok.db, { id: V, ipHash: null })).toEqual({ allowed: true, used: 3 });
    expect(ok.sql()).toContain('guide_questions <');
    expect(await takeGuideQuestion(dbAnswering([]).db, { id: V, ipHash: null })).toEqual({ allowed: false, used: GUIDE_FREE_QUESTIONS });
  });

  it('signing in claims the browser only when it is nobody else\'s, and moves only its anonymous rows', async () => {
    const d = dbAnswering([]);
    await claimSiteVisitor(d.db, V, '55555555-5555-5555-5555-555555555555');
    expect(d.sql()).toContain('user_id is null or user_id =');
    expect(d.sql()).toContain('a.user_id is null');
    // ADR 0112: its guide chats and their messages go with it, only those no account holds yet.
    expect(d.sql()).toContain('update chat_thread t');
    expect(d.sql()).toContain('t.user_id is null');
    expect(d.sql()).toContain('update chat_message m');
  });

  it('a visit writes an existing visitor at most once a minute (the presence ping calls it every minute)', async () => {
    const d = dbAnswering([]);
    await touchSiteVisitor(d.db, { id: V, ipHash: null });
    expect(d.sql()).toContain("last_seen_at < now() - interval '60 seconds'");
  });
});
