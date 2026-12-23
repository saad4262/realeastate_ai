import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import type { ReadableContact } from './get-contact';
import { listContactTimeline, type TimelineItem } from './timeline';

const owner: Actor = { userId: 'u-owner', agencyId: '11111111-1111-1111-1111-111111111111', membershipRole: 'owner' };
const ref = { id: '99999999-9999-9999-9999-999999999999', agencyId: owner.agencyId } as ReadableContact;

/** Records the one statement the timeline sends. */
function fakeDb() {
  const sent: { sql: string; params: unknown[] }[] = [];
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from', 'innerJoin', 'leftJoin', 'where', 'orderBy', 'limit']) chain[m] = () => chain;
  chain.execute = (q: SQL) => {
    sent.push(new PgDialect().sqlToQuery(q));
    return Promise.resolve([]);
  };
  return { db: chain as unknown as Db, sent };
}

describe("the workspace's timeline chips", () => {
  it('narrow the one statement to the kinds asked for, and only known kinds reach the SQL', async () => {
    const { db, sent } = fakeDb();
    await listContactTimeline(db, owner, ref, { types: ['lead', 'email', 'bogus' as TimelineItem['type']] });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.sql).toMatch(/where t\.type in \(\$\d+, \$\d+, ''\)/);
    expect(sent[0]!.params).toEqual(expect.arrayContaining(['lead', 'email']));
    expect(sent[0]!.params).not.toContain('bogus');
  });

  it('leave the timeline whole when no kind is asked for', async () => {
    const { db, sent } = fakeDb();
    await listContactTimeline(db, owner, ref);
    expect(sent[0]!.sql).not.toContain('t.type in');
  });
});
