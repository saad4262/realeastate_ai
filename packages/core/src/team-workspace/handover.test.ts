import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import { handoverWork } from './handover';

const agency = '11111111-1111-1111-1111-111111111111';
const giver = '22222222-2222-2222-2222-222222222222';
const taker = '33333333-3333-3333-3333-333333333333';
const owner: Actor = { userId: 'u-owner', agencyId: agency, membershipRole: 'owner' };
const agent: Actor = { userId: 'u-agent', agencyId: agency, membershipRole: 'agent' };

function fakeDb(people: unknown[], offersLeft = 0) {
  const ops: string[] = [];
  const chain = () => {
    const c: Record<string, unknown> = {};
    for (const m of ['from', 'where']) c[m] = () => c;
    c.then = (res: (v: unknown) => unknown) => Promise.resolve(people).then(res);
    return c;
  };
  const tx = {
    update: (t: unknown) => ({
      set: () => ({
        where: () => ({
          returning: async () => {
            ops.push('update');
            return [{ id: 'x' }, { id: 'y' }];
          },
        }),
      }),
    }),
    insert: () => ({
      values: async (v: unknown) => {
        ops.push(
          Array.isArray(v)
            ? 'activity'
            : `audit:${JSON.stringify((v as { detail: unknown }).detail)}`,
        );
      },
    }),
    delete: () => ({ where: async () => ops.push('delete') }),
    execute: async (q: { queryChunks?: unknown[] }) => {
      ops.push('execute');
      return JSON.stringify(q).includes("kind = 'offer'")
        ? [{ n: offersLeft }]
        : [{ listing_id: 'l-1' }];
    },
  };
  const db = {
    select: () => chain(),
    transaction: async (cb: (t: unknown) => Promise<unknown>) => cb(tx),
  } as unknown as Db;
  return { db, ops };
}

const active = (userId: string, role: string, kind = 'agent') => ({
  userId,
  role,
  kind,
  status: 'active',
});

describe('Handover Records (ADR 0144)', () => {
  it('moves contacts, leads and listings to an agent, keeping offers with the giver, and audits the counts', async () => {
    const { db, ops } = fakeDb([active(giver, 'agent'), active(taker, 'agent')], 1);
    const r = await handoverWork(db, owner, giver, {
      to: taker,
      contacts: true,
      leads: true,
      listings: true,
    });
    expect(r).toMatchObject({
      contacts: 2,
      leads: 2,
      offersKept: 1,
      listings: 1,
      listingIds: ['l-1'],
    });
    expect(ops.at(-1)).toContain('"listings":1');
    expect(ops.at(-1)).not.toContain('listingIds');
  });

  it('refuses a non-admin, staff or a read-only receiver, the giver themself, and someone outside the agency', async () => {
    const all = { contacts: true, leads: true, listings: true };
    await expect(handoverWork(fakeDb([]).db, agent, giver, { to: taker, ...all })).rejects.toThrow(
      'owner or admin',
    );
    await expect(
      handoverWork(
        fakeDb([active(giver, 'agent'), active(taker, 'assistant', 'staff')]).db,
        owner,
        giver,
        { to: taker, ...all },
      ),
    ).rejects.toThrow('cannot receive');
    await expect(
      handoverWork(fakeDb([active(giver, 'agent'), active(taker, 'read_only')]).db, owner, giver, {
        to: taker,
        ...all,
      }),
    ).rejects.toThrow('cannot receive');
    await expect(handoverWork(fakeDb([]).db, owner, giver, { to: giver, ...all })).rejects.toThrow(
      'someone else',
    );
    await expect(
      handoverWork(fakeDb([active(giver, 'agent')]).db, owner, giver, { to: taker, ...all }),
    ).rejects.toThrow('cannot receive');
    await expect(
      handoverWork(fakeDb([]).db, owner, giver, {
        to: taker,
        contacts: false,
        leads: false,
        listings: false,
      }),
    ).rejects.toThrow('at least one');
  });
});
