import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import { teamInsights } from './insights';
import { roleMatrix } from './role-matrix';
import { loadRoster, memberNumberLabel, rosterStats, type RosterRow } from './roster';

const agency = '11111111-1111-1111-1111-111111111111';
const owner: Actor = { userId: 'u-owner', agencyId: agency, membershipRole: 'owner' };
const agent: Actor = { userId: 'u-agent', agencyId: agency, membershipRole: 'agent' };

function fakeDb(rows: unknown[]) {
  const calls: unknown[] = [];
  const db = {
    execute: async (q: unknown) => {
      calls.push(q);
      return rows;
    },
  } as unknown as Db;
  return { db, calls };
}

const raw = (o: Partial<Record<string, unknown>>) => ({
  user_id: 'u1',
  name: 'Sarah Williams',
  display_name: null,
  email: 's@x',
  member_kind: 'agent',
  role: 'agent',
  status: 'active',
  member_number: 104,
  position_title: 'Senior Sales Agent',
  department: null,
  teams: ['Sales Team'],
  photo_key: null,
  photo_url: null,
  licence_number: '084921-L',
  licence_expiry: null,
  last_seen_at: null,
  online: false,
  active_listings: 8,
  open_leads: 14,
  open_tasks: 0,
  ...o,
});

describe('roster (ADR 0144)', () => {
  it('is one statement, maps the numbers and labels, and needs team:manage', async () => {
    const { db, calls } = fakeDb([
      raw({}),
      raw({
        user_id: 'u2',
        name: 'Priya Nair',
        member_kind: 'staff',
        role: 'admin',
        member_number: 19,
        teams: null,
        open_tasks: 3,
      }),
    ]);
    const rows = await loadRoster(db, owner);
    expect(calls).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      memberNumber: 'AG-00104',
      activeListings: 8,
      openLeads: 14,
      teams: ['Sales Team'],
    });
    expect(rows[1]).toMatchObject({
      memberNumber: 'ST-00019',
      teams: [],
      openTasks: 3,
      isAgencyAdmin: true,
    });
    await expect(loadRoster(fakeDb([]).db, agent)).rejects.toThrow('Forbidden');
  });

  it('labels a member number by kind, and leaves an unnumbered one empty', () => {
    expect(memberNumberLabel('agent', 7)).toBe('AG-00007');
    expect(memberNumberLabel('staff', 12345)).toBe('ST-12345');
    expect(memberNumberLabel('agent', null)).toBeNull();
  });

  it('counts the stat cards from active rows only', () => {
    const row = (o: Partial<RosterRow>): RosterRow => ({
      userId: 'x',
      name: 'x',
      email: 'x',
      memberKind: 'agent',
      role: 'agent',
      status: 'active',
      memberNumber: null,
      positionTitle: null,
      department: null,
      teams: [],
      photoKey: null,
      photoUrl: null,
      licenceNumber: null,
      licenceExpiry: null,
      lastSeenAt: null,
      online: false,
      activeListings: 0,
      openLeads: 0,
      openTasks: 0,
      isAgencyAdmin: false,
      ...o,
    });
    const s = rosterStats(
      [
        row({ online: true, positionTitle: 'Sales Agent' }),
        row({ positionTitle: 'Sales Agent' }),
        row({ memberKind: 'staff', department: 'Finance' }),
        row({ status: 'suspended' }),
      ],
      [{ memberKind: 'agent' }, { memberKind: 'staff' }],
    );
    expect(s).toMatchObject({
      totalUsers: 3,
      online: 1,
      pending: 2,
      agents: 2,
      staff: 1,
      agentsPending: 1,
      staffPending: 1,
    });
    expect(s.agentsByPosition).toEqual([{ label: 'Sales Agent', count: 2 }]);
    expect(s.staffByDepartment).toEqual([{ label: 'Finance', count: 1 }]);
  });
});

describe('role matrix (ADR 0144): read from can(), never written by hand', () => {
  const cell = (
    role: Parameters<typeof roleMatrix>[0],
    key: string,
    col: 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export',
  ) => roleMatrix(role).find((r) => r.key === key)!.cells[col];

  it("an owner may do everything, except decide another person's AI proposal (each person decides their own)", () => {
    for (const r of roleMatrix('owner'))
      for (const [col, v] of Object.entries(r.cells)) {
        if (r.key === 'automation' && col === 'approve') expect(v).toBe('Own');
        else expect(['All', 'Yes', '—']).toContain(v);
      }
  });

  it('an agent works only their own listings and assigned leads, and cannot publish, delete or manage the team', () => {
    expect(cell('agent', 'listings', 'view')).toBe('All');
    expect(cell('agent', 'listings', 'edit')).toBe('Own');
    expect(cell('agent', 'listings', 'approve')).toBe('No');
    expect(cell('agent', 'listings', 'delete')).toBe('No');
    expect(cell('agent', 'leads', 'view')).toBe('Assigned');
    expect(cell('agent', 'contacts', 'edit')).toBe('Assigned');
    expect(cell('agent', 'team', 'view')).toBe('No');
    expect(roleMatrix('agent').find((r) => r.key === 'leads')!.scope).toBe('Assigned records');
  });

  it('read-only creates, deletes and approves nothing', () => {
    for (const r of roleMatrix('read_only'))
      for (const c of ['create', 'delete', 'approve'] as const)
        expect(['No', '—']).toContain(r.cells[c]);
  });

  it('read-only edits nothing, not even a listing they are named on or a lead given to them', () => {
    expect(cell('read_only', 'listings', 'edit')).toBe('No');
    expect(cell('read_only', 'leads', 'edit')).toBe('No');
    expect(cell('read_only', 'offers', 'edit')).toBe('No');
  });
});

describe('team insights (ADR 0144): from SQL rows, no model', () => {
  const now = new Date('2026-12-28T00:00:00Z');
  const base = {
    userId: 'u',
    email: 'e',
    memberKind: 'agent' as const,
    role: 'agent' as const,
    status: 'active',
    memberNumber: null,
    positionTitle: null,
    department: null,
    teams: [],
    photoKey: null,
    photoUrl: null,
    licenceNumber: null,
    online: false,
    activeListings: 0,
    openLeads: 0,
    openTasks: 0,
    isAgencyAdmin: false,
  };
  it('names the quiet, the lapsing licence and the pending invites', () => {
    const out = teamInsights(
      [
        { ...base, name: 'Quiet One', lastSeenAt: '2026-11-01T00:00:00Z', licenceExpiry: null },
        {
          ...base,
          userId: 'u2',
          name: 'Lapsing',
          lastSeenAt: '2026-12-27T00:00:00Z',
          licenceExpiry: '2027-01-10T00:00:00Z',
        },
      ],
      [{ name: 'Marcus Taylor' }],
      now,
    );
    expect(out.map((i) => i.text)).toEqual([
      'Quiet One has not opened the console in 14 days.',
      "Lapsing's licence expires within 60 days.",
      "Marcus Taylor's invitation is still pending.",
    ]);
  });
  it('says nothing when there is nothing to say', () => {
    expect(teamInsights([], [], now)).toEqual([]);
  });
});
