import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import { ContactError, contactDirectoryStats, lastActivity, listContacts } from './list-contacts';

const agencyA = '11111111-1111-1111-1111-111111111111';
const owner: Actor = { userId: 'u-owner', agencyId: agencyA, membershipRole: 'owner' };
const agent: Actor = { userId: 'u-agent', agencyId: agencyA, membershipRole: 'agent' };
const viewer: Actor = { userId: 'u-view', agencyId: agencyA, membershipRole: 'read_only' };

/**
 * Records the WHERE it was handed. It cannot tell whether the clause is
 * CORRECT — Postgres answers that and the smoke parity check asks it — but it
 * proves an agent's directory is narrowed and an admin's is not, from can().
 */
function fakeDb(rows: unknown[] = []) {
  const wheres: { sql: string; params: unknown[] }[] = [];
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from', 'innerJoin', 'leftJoin', 'orderBy', 'limit', 'offset']) {
    chain[m] = () => chain;
  }
  const dialect = new PgDialect();
  chain.where = (clause: SQL) => {
    const q = dialect.sqlToQuery(clause);
    wheres.push({ sql: q.sql, params: q.params });
    return chain;
  };
  chain.then = (res: (v: unknown) => unknown) => Promise.resolve(rows).then(res);
  return { db: chain as unknown as Db, wheres };
}

describe('the contact directory', () => {
  it('refuses an actor with no agency before touching the database', async () => {
    const { db, wheres } = fakeDb();
    await expect(listContacts(db, { userId: 'x' })).rejects.toBeInstanceOf(ContactError);
    expect(wheres).toHaveLength(0);
  });

  it("narrows an agent's directory to their own people, and not an admin's", async () => {
    const forAgent = fakeDb();
    await listContacts(forAgent.db, agent);
    // The directory's own WHERE is built last: the per-row subqueries (leads, inbox) come first.
    const agentWhere = forAgent.wheres.at(-1)!;
    expect(agentWhere.sql).toContain('c.assigned_to = ');
    expect(agentWhere.sql).toContain("l.kind <> 'offer'");
    expect(agentWhere.params).toContain('u-agent');

    const forOwner = fakeDb();
    await listContacts(forOwner.db, owner);
    expect(forOwner.wheres.at(-1)!.sql).not.toContain('c.assigned_to = ');
  });

  it('lets a read-only member look but not add', async () => {
    const { db } = fakeDb();
    const page = await listContacts(db, viewer);
    expect(page.mayCreate).toBe(false);
    expect(page.seesAll).toBe(false);
  });

  it("ignores another member's book as a filter for a non-admin", async () => {
    const { db, wheres } = fakeDb();
    await listContacts(db, agent, { assigned: '22222222-2222-2222-2222-222222222222' });
    expect(wheres.at(-1)!.params).not.toContain('22222222-2222-2222-2222-222222222222');
  });

  it('treats LIKE wildcards in a search as plain characters', async () => {
    const { db, wheres } = fakeDb();
    await listContacts(db, owner, { q: '50%_off' });
    expect(wheres.at(-1)!.params).toContain('%50\\%\\_off%');
  });

  it('reports an empty directory as zero, not undefined', async () => {
    const { db } = fakeDb([]);
    expect((await listContacts(db, owner)).total).toBe(0);
  });

  it("counts an agent's open leads and last activity under their own leads' and inbox's scope", async () => {
    const { db, wheres } = fakeDb();
    await listContacts(db, agent);
    const sub = wheres.slice(0, -1).map((w) => w.sql);
    expect(sub.some((q) => q.includes('"lead"."kind" <> ') && q.includes('"lead"."contact_id" = "contact"."id"'))).toBe(true);
    const mail = sub.filter((q) => q.includes('"mail_thread"."contact_id" = "contact"."id"'));
    expect(mail).toHaveLength(1);
    // The inbox's own rule: an agent never sees an offer's thread.
    expect(mail[0]).toContain("is distinct from 'offer'");
  });
});

describe("the directory's cards", () => {
  it('are empty, without a query, for someone who may not read contacts', async () => {
    const { db, wheres } = fakeDb();
    const stats = await contactDirectoryStats(db, { userId: 'x' });
    expect(stats.total).toBe(0);
    expect(stats.monthly).toEqual([0, 0, 0, 0, 0, 0]);
    expect(wheres).toHaveLength(0);
  });
});

describe('last activity', () => {
  it('is the newer of the last enquiry and the last email, or nothing', () => {
    expect(lastActivity(null, null)).toBeNull();
    expect(lastActivity('2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z')).toEqual({ at: new Date('2026-12-02T00:00:00Z'), channel: 'email' });
    expect(lastActivity('2026-12-03T00:00:00Z', '2026-12-02T00:00:00Z')).toEqual({ at: new Date('2026-12-03T00:00:00Z'), channel: 'enquiry' });
    expect(lastActivity('2026-12-03T00:00:00Z', null)?.channel).toBe('enquiry');
  });
});
