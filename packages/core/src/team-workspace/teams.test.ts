import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import { auditSentence } from '../audit';
import type { Actor } from '../permissions';
import { createTeam, deleteTeam, setTeamMembers } from './teams';

const agency = '11111111-1111-1111-1111-111111111111';
const teamId = '33333333-3333-3333-3333-333333333333';
const u1 = '44444444-4444-4444-4444-444444444444';
const u2 = '55555555-5555-5555-5555-555555555555';
const owner: Actor = { userId: 'u-owner', agencyId: agency, membershipRole: 'owner' };
const agent: Actor = { userId: 'u-agent', agencyId: agency, membershipRole: 'agent' };

function fakeDb(selects: unknown[][]) {
  let i = 0;
  const ops: { op: string; v?: unknown }[] = [];
  const chain = () => {
    const c: Record<string, unknown> = {};
    for (const m of ['from', 'where']) c[m] = () => c;
    c.limit = async () => selects[i++] ?? [];
    c.then = (res: (v: unknown) => unknown) => Promise.resolve(selects[i++] ?? []).then(res);
    return c;
  };
  const write = {
    insert: () => ({
      values: (v: unknown) => {
        ops.push({ op: 'insert', v });
        return { returning: async () => [{ id: 'new-team' }] };
      },
    }),
    delete: () => ({ where: async () => ops.push({ op: 'delete' }) }),
    update: () => ({ set: () => ({ where: async () => ops.push({ op: 'update' }) }) }),
  };
  const db = {
    select: () => chain(),
    ...write,
    transaction: async (cb: (t: unknown) => Promise<void>) => cb(write),
  } as unknown as Db;
  return { db, ops };
}

describe('teams (ADR 0144)', () => {
  it('creates a named team, refusing a duplicate name and a non-admin', async () => {
    await expect(createTeam(fakeDb([[]]).db, owner, ' Sales Team ')).resolves.toEqual({
      id: 'new-team',
    });
    await expect(createTeam(fakeDb([[{ id: 'x' }]]).db, owner, 'Sales Team')).rejects.toThrow(
      'already a team',
    );
    await expect(createTeam(fakeDb([]).db, agent, 'Sales Team')).rejects.toThrow('owner or admin');
    await expect(createTeam(fakeDb([[]]).db, owner, 'x')).rejects.toThrow('name');
  });

  it('sets members and the lead in one transaction, all from the agency, and audits it in words', async () => {
    const { db, ops } = fakeDb([
      [{ id: teamId, name: 'Sales Team' }],
      [{ userId: u1 }, { userId: u2 }],
    ]);
    await setTeamMembers(db, owner, teamId, { userIds: [u1, u2], leadUserId: u2 });
    expect(ops.map((o) => o.op)).toEqual(['delete', 'insert', 'insert']);
    expect(ops[1]!.v).toEqual([
      { teamId, userId: u1, roleInTeam: null },
      { teamId, userId: u2, roleInTeam: 'lead' },
    ]);
    const audit = ops[2]!.v as { action: string; detail: Record<string, unknown> };
    expect(
      auditSentence({ action: audit.action as never, subjectName: null, detail: audit.detail }),
    ).toBe('Changed the team “Sales Team” (2 members)');
  });

  it("refuses someone outside the agency, a lead who is not a member, and another agency's team", async () => {
    await expect(
      setTeamMembers(fakeDb([[{ id: teamId, name: 'S' }], [{ userId: u1 }]]).db, owner, teamId, {
        userIds: [u1, u2],
        leadUserId: null,
      }),
    ).rejects.toThrow('in the agency');
    await expect(
      setTeamMembers(fakeDb([[{ id: teamId, name: 'S' }]]).db, owner, teamId, {
        userIds: [u1],
        leadUserId: u2,
      }),
    ).rejects.toThrow('lead must be');
    await expect(deleteTeam(fakeDb([[]]).db, owner, teamId)).rejects.toThrow('not in this agency');
  });
});
