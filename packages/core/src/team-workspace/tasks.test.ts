import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import { createMemberTask, listMemberTasks, setMemberTaskStatus } from './tasks';

const agency = '11111111-1111-1111-1111-111111111111';
const staff = '22222222-2222-2222-2222-222222222222';
const listingId = '44444444-4444-4444-4444-444444444444';
const owner: Actor = { userId: 'u-owner', agencyId: agency, membershipRole: 'owner' };
const agent: Actor = { userId: 'u-agent', agencyId: agency, membershipRole: 'agent' };

function fakeDb(selects: unknown[][], returning: unknown[] = [{ id: 'task-1' }]) {
  let i = 0;
  const inserts: unknown[] = [];
  const chain = () => {
    const c: Record<string, unknown> = {};
    for (const m of ['from', 'where']) c[m] = () => c;
    c.limit = async () => selects[i++] ?? [];
    return c;
  };
  const db = {
    select: () => chain(),
    insert: () => ({
      values: (v: unknown) => {
        inserts.push(v);
        return { returning: async () => returning };
      },
    }),
    update: () => ({ set: () => ({ where: () => ({ returning: async () => returning }) }) }),
    execute: async () => [],
  } as unknown as Db;
  return { db, inserts };
}

describe('member tasks (ADR 0144)', () => {
  it('an owner gives a task to an agency member, on an agency listing', async () => {
    const { db, inserts } = fakeDb([[{ id: 'm' }], [{ id: listingId }]]);
    await expect(
      createMemberTask(db, owner, {
        assignedTo: staff,
        title: '  Pool barrier certificate ',
        listingId,
        dueAt: '2027-01-02',
      }),
    ).resolves.toEqual({ id: 'task-1' });
    expect(inserts[0]).toMatchObject({
      agencyId: agency,
      assignedTo: staff,
      title: 'Pool barrier certificate',
      listingId,
      createdBy: 'u-owner',
    });
  });

  it("refuses a non-admin, someone outside the agency, and another agency's listing", async () => {
    await expect(
      createMemberTask(fakeDb([]).db, agent, { assignedTo: staff, title: 'x y' }),
    ).rejects.toThrow('owner or admin');
    await expect(
      createMemberTask(fakeDb([[]]).db, owner, { assignedTo: staff, title: 'Call vendor' }),
    ).rejects.toThrow('in the agency');
    await expect(
      createMemberTask(fakeDb([[{ id: 'm' }], []]).db, owner, {
        assignedTo: staff,
        title: 'Call vendor',
        listingId,
      }),
    ).rejects.toThrow('agency’s listings');
    await expect(listMemberTasks(fakeDb([]).db, agent, staff)).rejects.toThrow('owner or admin');
  });

  it('moves a task only within the agency, and only to a known status', async () => {
    await expect(
      setMemberTaskStatus(fakeDb([]).db, owner, '55555555-5555-5555-5555-555555555555', 'done'),
    ).resolves.toBeUndefined();
    await expect(
      setMemberTaskStatus(fakeDb([], []).db, owner, '55555555-5555-5555-5555-555555555555', 'done'),
    ).rejects.toThrow('not in this agency');
    await expect(
      setMemberTaskStatus(fakeDb([]).db, owner, '55555555-5555-5555-5555-555555555555', 'finished'),
    ).rejects.toThrow('task status');
  });
});
