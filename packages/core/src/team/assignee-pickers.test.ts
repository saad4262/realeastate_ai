import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import { listContactAssignees } from '../contacts/write-contacts';
import { listLeadAssignees } from '../leads/list-leads';

const agency = '11111111-1111-1111-1111-111111111111';
const owner: Actor = { userId: 'u-owner', agencyId: agency, membershipRole: 'owner' };
/** A staff admin: may assign, and may take work themselves. */
const staffSelf: Actor = { userId: 'u-staff', agencyId: agency, membershipRole: 'admin' };

/** The rows the members query returns; the picker's filter is what is under test. */
function fakeDb(rows: unknown[]) {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from', 'innerJoin', 'leftJoin', 'where', 'orderBy']) chain[m] = () => chain;
  chain.then = (res: (v: unknown) => unknown) => Promise.resolve(rows).then(res);
  return chain as unknown as Db;
}

const members = [
  { userId: 'u-owner', name: 'Owner', email: 'o@x', displayName: null, role: 'owner', memberKind: 'agent' },
  { userId: 'u-agent', name: 'Agent', email: 'a@x', displayName: null, role: 'agent', memberKind: 'agent' },
  { userId: 'u-staff', name: 'Staff', email: 's@x', displayName: null, role: 'admin', memberKind: 'staff' },
];

describe('lead and contact pickers (ADR 0140): staff are offered only to themselves', () => {
  it('an owner is not offered a staff member for a lead or a contact', async () => {
    expect((await listLeadAssignees(fakeDb(members), owner)).map((r) => r.userId)).toEqual(['u-owner', 'u-agent']);
    expect((await listContactAssignees(fakeDb(members), owner)).map((r) => r.userId)).toEqual(['u-owner', 'u-agent']);
  });

  it('a staff admin is offered to themselves, never another staff member', async () => {
    expect((await listLeadAssignees(fakeDb(members), staffSelf)).map((r) => r.userId)).toEqual(['u-owner', 'u-agent', 'u-staff']);
    expect((await listContactAssignees(fakeDb(members), staffSelf)).map((r) => r.userId)).toEqual(['u-owner', 'u-agent', 'u-staff']);
  });
});
