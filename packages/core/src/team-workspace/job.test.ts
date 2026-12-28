import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import { editMemberJob } from './job';

const agency = '11111111-1111-1111-1111-111111111111';
const member = '22222222-2222-2222-2222-222222222222';
const boss = '33333333-3333-3333-3333-333333333333';
const owner: Actor = { userId: 'u-owner', agencyId: agency, membershipRole: 'owner' };
const agent: Actor = { userId: 'u-agent', agencyId: agency, membershipRole: 'agent' };

/** Answers each select in turn; records every write made in the transaction. */
function fakeDb(selects: unknown[][]) {
  let i = 0;
  const writes: { op: string; values: unknown }[] = [];
  const chain = () => {
    const c: Record<string, unknown> = {};
    for (const m of ['from', 'leftJoin', 'innerJoin', 'where']) c[m] = () => c;
    c.limit = async () => selects[i++] ?? [];
    return c;
  };
  const tx = {
    update: () => ({
      set: (values: unknown) => ({ where: async () => writes.push({ op: 'update', values }) }),
    }),
    insert: () => ({ values: async (values: unknown) => writes.push({ op: 'insert', values }) }),
  };
  const db = {
    select: () => chain(),
    transaction: async (cb: (t: unknown) => Promise<void>) => cb(tx),
  } as unknown as Db;
  return { db, writes };
}

describe('editMemberJob (ADR 0144)', () => {
  it('saves job facts and CPD in one transaction and audits the field names only', async () => {
    const { db, writes } = fakeDb([[{ id: 'm1', hasProfile: 'p1' }], [{ id: 'm2' }]]);
    const r = await editMemberJob(db, owner, member, {
      positionTitle: ' Senior Sales Agent ',
      reportsTo: boss,
      cpdPoints: '12',
      mandate: '',
    });
    expect(r.changed.sort()).toEqual(['cpdPoints', 'mandate', 'positionTitle', 'reportsTo']);
    expect(writes[0]).toMatchObject({
      op: 'update',
      values: { positionTitle: 'Senior Sales Agent', reportsTo: boss, mandate: null },
    });
    expect(writes[1]).toMatchObject({ op: 'update', values: { cpdPoints: 12 } });
    expect(writes[2]).toMatchObject({
      op: 'insert',
      values: { action: 'member_edited', detail: { fields: r.changed } },
    });
    expect(JSON.stringify(writes[2])).not.toContain('Senior Sales Agent');
  });

  it('refuses a member who may not manage the team', async () => {
    await expect(
      editMemberJob(fakeDb([]).db, agent, member, { department: 'Sales' }),
    ).rejects.toThrow('owner or admin');
  });

  it('refuses reporting to themselves, to someone outside the agency, and CPD for staff', async () => {
    await expect(
      editMemberJob(fakeDb([]).db, owner, member, { reportsTo: member }),
    ).rejects.toThrow('themselves');
    await expect(
      editMemberJob(fakeDb([[{ id: 'm1', hasProfile: 'p1' }], []]).db, owner, member, {
        reportsTo: boss,
      }),
    ).rejects.toThrow('in the agency');
    await expect(
      editMemberJob(fakeDb([[{ id: 'm1', hasProfile: null }]]).db, owner, member, { cpdPoints: 4 }),
    ).rejects.toThrow('for agents');
    await expect(
      editMemberJob(fakeDb([[]]).db, owner, member, { department: 'Sales' }),
    ).rejects.toThrow('not in this agency');
  });

  it('rejects unknown fields and an empty patch', async () => {
    await expect(editMemberJob(fakeDb([]).db, owner, member, { role: 'owner' })).rejects.toThrow();
    await expect(editMemberJob(fakeDb([]).db, owner, member, {})).rejects.toThrow('which detail');
  });
});
