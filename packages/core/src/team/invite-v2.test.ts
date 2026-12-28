import { describe, expect, it } from 'vitest';
import { agentProfile, listingAgent, membership, teamMember, user, type Db } from '@repo/db';
import type { Actor } from '../permissions';
import { seatsLeftForInvites } from '../billing/seats';
import { attachListingAgents } from '../listings/listing-agents';
import { checkWorkflow } from '../workflows/manage';
import { assignableMember } from '../contacts/write-contacts';
import { claimAgentInvite } from './invite-agent';
import { editTeamMember } from './edit-member';
import { saveOwnProfile } from './own-profile';
import { draftMembership, inviteDraftV2Schema, parseStoredInviteDraft } from './invite-schema';

/**
 * A recording stand-in for drizzle: every awaited select takes the next queued result, `execute` the next queued
 * execute result, and inserts and updates are written down with their table. Enough to follow ADR 0140/0141's paths.
 */
function fakeDb(selects: unknown[][], executes: unknown[][] = []) {
  const inserts: { table: unknown; values: unknown }[] = [];
  const updates: { table: unknown; set: unknown }[] = [];
  let s = 0;
  let e = 0;
  const query = () => {
    const q: Record<string, unknown> = {};
    for (const m of ['from', 'innerJoin', 'leftJoin', 'where', 'orderBy', 'limit']) q[m] = () => q;
    q.then = (ok: (v: unknown) => unknown) => ok(selects[s++] ?? []);
    return q;
  };
  const write = (rows: unknown[]) => {
    const w: Record<string, unknown> = {};
    for (const m of ['onConflictDoUpdate', 'onConflictDoNothing', 'where']) w[m] = () => w;
    w.returning = () => Promise.resolve(rows);
    w.then = (ok: (v: unknown) => unknown) => ok([]);
    return w;
  };
  const db: Record<string, unknown> = {
    select: () => query(),
    execute: () => Promise.resolve(executes[e++] ?? []),
    insert: (table: unknown) => ({ values: (values: unknown) => (inserts.push({ table, values }), write([{ id: 'membership-1' }])) }),
    update: (table: unknown) => ({ set: (set: unknown) => (updates.push({ table, set }), write([{ id: 'row-1' }])) }),
    delete: () => write([]),
  };
  db.transaction = (cb: (tx: unknown) => unknown) => cb(db);
  return { db: db as unknown as Db, inserts, updates };
}

const admin: Actor = { userId: 'admin-1', agencyId: 'agency-a', membershipRole: 'admin' };
const v2 = (over: Record<string, unknown> = {}) => ({
  v: 2, memberKind: 'agent', firstName: 'Jess', lastName: 'Tran', displayName: '', email: 'jess@harbour.com.au', role: 'agent', ...over,
});

describe('quick invite draft (ADR 0141)', () => {
  it('takes the roles each kind may hold (ADR 0140 Q1) and nothing else', () => {
    expect(inviteDraftV2Schema.safeParse(v2()).success).toBe(true);
    expect(inviteDraftV2Schema.safeParse(v2({ memberKind: 'staff', role: 'read_only' })).success).toBe(true);
    expect(inviteDraftV2Schema.safeParse(v2({ memberKind: 'staff', role: 'agent' })).success).toBe(false);
    expect(inviteDraftV2Schema.safeParse(v2({ memberKind: 'agent', role: 'read_only' })).success).toBe(false);
    expect(inviteDraftV2Schema.safeParse(v2({ role: 'owner' })).success).toBe(false);
  });

  it('reads a stored draft of either shape, and v1 still maps its preset', () => {
    const stored2 = parseStoredInviteDraft(v2({ memberKind: 'staff', role: 'assistant' }));
    expect(stored2?.v).toBe(2);
    expect(stored2 && draftMembership(stored2)).toEqual({ role: 'assistant', memberKind: 'staff' });
    const v1 = { firstName: 'Dan', lastName: 'Vance', displayName: 'Dan', email: 'd@x.com', phone: '0418 920 441', licenceNumber: '123',
      territorySuburbs: ['Bondi'], operationalRole: 'principal', commissionTier: 't1' };
    const stored1 = parseStoredInviteDraft(v1);
    expect(stored1?.v).toBe(1);
    expect(stored1 && draftMembership(stored1)).toEqual({ role: 'admin', memberKind: 'agent' });
    expect(parseStoredInviteDraft({ v: 2, email: 'x' })).toBeNull();
  });
});

describe('seats an invite may still promise (ADR 0141)', () => {
  const env = { PLAN_STARTER_SEATS: '3' } as NodeJS.ProcessEnv;
  it('counts active members and live invites against the plan', async () => {
    expect(await seatsLeftForInvites(fakeDb([], [[{ plan: 'starter', used: 3 }]]).db, 'a', env)).toBe(0);
    expect(await seatsLeftForInvites(fakeDb([], [[{ plan: 'starter', used: 2 }]]).db, 'a', env)).toBe(1);
  });
  it('has no limit on a trial', async () => {
    expect(await seatsLeftForInvites(fakeDb([], [[{ plan: 'trial', used: 99 }]]).db, 'a', env)).toBeNull();
  });
});

describe('claiming a quick invite (ADR 0140/0141)', () => {
  const invite = (draft: unknown) => ({
    id: 'invite-1', agencyId: 'agency-a', token: 'tok', status: 'pending', expiresAt: new Date(Date.now() + 60_000), draft, invitedBy: 'admin-1',
  });
  const claimer = { userId: 'jess-1', email: 'jess@harbour.com.au', token: 'tok' };

  it('makes an agent with a names-only profile, in the agency office', async () => {
    const { db, inserts } = fakeDb([[invite(v2())], [], [{ id: 'office-1' }], [], []], [[{ plan: 'trial' }]]);
    await expect(claimAgentInvite(db, claimer)).resolves.toEqual({ claimed: true, membershipId: 'membership-1' });
    const mem = inserts.find((i) => i.table === membership)?.values as Record<string, unknown>;
    expect(mem).toMatchObject({ role: 'agent', memberKind: 'agent', officeId: 'office-1' });
    const profile = inserts.find((i) => i.table === agentProfile)?.values as Record<string, unknown>;
    expect(profile).toMatchObject({ firstName: 'Jess', lastName: 'Tran', displayName: 'Jess Tran', public: false });
    expect(profile.licenceNumber).toBeUndefined();
  });

  it('makes staff with no agent profile at all', async () => {
    const { db, inserts } = fakeDb([[invite(v2({ memberKind: 'staff', role: 'assistant' }))], [], [{ id: 'office-1' }]], [[{ plan: 'trial' }]]);
    await expect(claimAgentInvite(db, claimer)).resolves.toMatchObject({ claimed: true });
    expect(inserts.find((i) => i.table === membership)?.values).toMatchObject({ role: 'assistant', memberKind: 'staff' });
    expect(inserts.some((i) => i.table === agentProfile)).toBe(false);
  });

  it('joins the team chosen on the invite (ADR 0144), only if it is still the agency’s', async () => {
    const teamId = '5b2a7c1e-0d4f-4c3a-9e8b-1a2b3c4d5e6f';
    const draft = v2({ memberKind: 'staff', role: 'assistant', teamId });
    const yes = fakeDb([[invite(draft)], [], [{ id: 'office-1' }], [{ id: teamId }]], [[{ plan: 'trial' }]]);
    await expect(claimAgentInvite(yes.db, claimer)).resolves.toMatchObject({ claimed: true });
    expect(yes.inserts.find((i) => i.table === teamMember)?.values).toEqual({ teamId, userId: 'jess-1' });
    const gone = fakeDb([[invite(draft)], [], [{ id: 'office-1' }], []], [[{ plan: 'trial' }]]);
    await expect(claimAgentInvite(gone.db, claimer)).resolves.toMatchObject({ claimed: true });
    expect(gone.inserts.some((i) => i.table === teamMember)).toBe(false);
  });
});

describe('editing kind and role (ADR 0140)', () => {
  const member = (over: Record<string, unknown> = {}) => ({
    role: 'agent', memberKind: 'agent', status: 'active', email: 'ali@x.com', name: 'Ali Asad', phone: null, profileId: 'p1',
    firstName: 'Ali', lastName: 'Asad', displayName: 'Ali Asad', licenceNumber: '1', licenceExpiry: null, territorySuburbs: ['Berwick'],
    operationalRole: 'senior', commissionSplitAgent: 70, commissionSplitAgency: 30, ...over,
  });
  const target = { kind: 'member' as const, userId: '7f1c1a52-6f7b-4a43-9b7e-0d3a1f0b2c11' };
  const refusal = (p: Promise<unknown>) => p.then(() => { throw new Error('expected a refusal'); }, (err: { code: string; message: string }) => err);

  it('refuses agent → staff while they still hold work, and says what', async () => {
    const { db, updates } = fakeDb([[member()]], [[{ listings: 2, leads: 1, contacts: 0, workflows: 0 }]]);
    const err = await refusal(editTeamMember(db, admin, target, { memberKind: 'staff', role: 'assistant' }));
    expect(err.code).toBe('conflict');
    expect(err.message).toContain('2 listings and 1 open lead');
    expect(updates).toEqual([]);
  });

  it('makes an agent staff once they hold nothing', async () => {
    const { db, updates } = fakeDb([[member()]], [[{ listings: 0, leads: 0, contacts: 0, workflows: 0 }]]);
    await editTeamMember(db, admin, target, { memberKind: 'staff', role: 'assistant' });
    expect(updates.find((u) => u.table === membership)?.set).toMatchObject({ role: 'assistant', memberKind: 'staff' });
  });

  it('refuses a role that does not go with their kind', async () => {
    const { db } = fakeDb([[member({ role: 'assistant', memberKind: 'staff', profileId: null })]]);
    const err = await refusal(editTeamMember(db, admin, target, { role: 'agent' }));
    expect(err.message).toBe('Staff can be an admin, an assistant or read-only');
  });

  it('gives staff made an agent the profile agents have', async () => {
    const { db, inserts } = fakeDb([[member({ role: 'assistant', memberKind: 'staff', profileId: null })], []]);
    await editTeamMember(db, admin, target, { memberKind: 'agent' });
    expect(inserts.find((i) => i.table === agentProfile)?.values).toMatchObject({ displayName: 'Ali Asad', public: false });
  });

  it('sets commission as a whole split, on the agent’s profile', async () => {
    const bad = fakeDb([[member()]]);
    expect((await refusal(editTeamMember(bad.db, admin, target, { commissionSplitAgent: 60 }))).message).toContain('add up to 100%');
    const ok = fakeDb([[member()]]);
    await editTeamMember(ok.db, admin, target, { commissionSplitAgent: 60, commissionSplitAgency: 40 });
    expect(ok.updates.find((u) => u.table === agentProfile)?.set).toMatchObject({ commissionSplitAgent: 60, commissionSplitAgency: 40 });
  });

  it('leaves a quick invite’s profile fields to the person who joins', async () => {
    const { db, updates } = fakeDb([[{ email: 'jess@harbour.com.au', status: 'pending', draft: v2() }]]);
    const err = await refusal(
      editTeamMember(db, admin, { kind: 'invite', inviteId: '3d6f0f3e-5a2b-4c8d-9e1f-2a3b4c5d6e7f' }, { phone: '0418 920 441' }),
    );
    expect(err.message).toContain('adds their mobile, licence and territory themselves');
    expect(updates).toEqual([]);
  });
});

describe('staff are not given work by someone else (ADR 0140)', () => {
  const staffRow = { userId: 'staff-1', name: 'Omar', email: 'omar@x.com', phone: null, displayName: null, memberKind: 'staff' };

  it('refuses naming staff as a listing’s agent', async () => {
    const { db, inserts } = fakeDb([[staffRow], []]);
    await expect(attachListingAgents(db, 'agency-a', 'listing-1', ['staff-1'], { self: 'admin-1' })).rejects.toThrow('is staff');
    expect(inserts).toEqual([]);
  });

  it('lets staff name themselves, and keeps staff already on the listing', async () => {
    const self = fakeDb([[staffRow]]);
    await attachListingAgents(self.db, 'agency-a', 'listing-1', ['staff-1'], { self: 'staff-1' });
    expect(self.inserts[0]?.table).toBe(listingAgent);
    const kept = fakeDb([[staffRow], [{ userId: 'staff-1' }]]);
    await attachListingAgents(kept.db, 'agency-a', 'listing-1', ['staff-1'], { replace: true, self: 'admin-1' });
    expect(kept.inserts[0]?.table).toBe(listingAgent);
  });

  it('refuses a workflow that would give leads to staff, but lets it message them', async () => {
    const [AGENT, STAFF] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
    const rows = [[{ id: AGENT, member_kind: 'agent' }, { id: STAFF, member_kind: 'staff' }]];
    const owner: Actor = { userId: 'owner-1', agencyId: 'agency-a', membershipRole: 'owner' };
    const turn = { trigger: { kind: 'lead.created' }, conditions: [], actions: [{ type: 'assign_in_turn', among: [AGENT, STAFF] }] };
    expect(await checkWorkflow(fakeDb([], rows).db, owner, 'agency', turn)).toEqual({ problem: expect.stringContaining('is staff') });
    const tell = { trigger: { kind: 'lead.created' }, conditions: [], actions: [{ type: 'message_colleagues', to: [AGENT, STAFF], subject: 'New lead', body: 'A new lead came in' }] };
    expect(await checkWorkflow(fakeDb([], rows).db, owner, 'agency', tell)).toHaveProperty('spec');
  });

  it('never offers staff as someone else’s contact assignee', async () => {
    const row = { role: 'assistant', memberKind: 'staff', name: 'Omar', email: 'omar@x.com', displayName: null };
    const id = '9b2e6c1d-4f3a-4e5b-8c7d-6a5b4c3d2e1f';
    expect(await assignableMember(fakeDb([[row]]).db, admin, id)).toBeNull();
    expect(await assignableMember(fakeDb([[row]]).db, { ...admin, userId: id, membershipRole: 'assistant' }, id)).toMatchObject({ userId: id });
  });
});

describe('completing your own profile (ADR 0141)', () => {
  const me: Actor = { userId: 'jess-1', agencyId: 'agency-a', membershipRole: 'agent' };

  it('saves licence and territory on the profile and the mobile on the account, and audits field names only', async () => {
    const { db, updates, inserts } = fakeDb([]);
    await expect(saveOwnProfile(db, me, { phone: '0418 920 441', licenceNumber: '084921-L', territorySuburbs: ['Richmond'] })).resolves.toEqual({
      changed: ['phone', 'licenceNumber', 'territorySuburbs'],
    });
    expect(updates.find((u) => u.table === agentProfile)?.set).toMatchObject({ licenceNumber: '084921-L', territorySuburbs: ['Richmond'] });
    expect(updates.find((u) => u.table === agentProfile)?.set).not.toHaveProperty('phone');
    expect(updates.find((u) => u.table === user)?.set).toMatchObject({ phone: '0418 920 441' });
    expect(JSON.stringify(inserts.at(-1)?.values)).not.toContain('084921');
  });

  it('never takes commission, role or kind', async () => {
    for (const patch of [{ commissionSplitAgent: 90 }, { role: 'admin' }, { memberKind: 'agent' }]) {
      await expect(saveOwnProfile(fakeDb([]).db, me, patch)).rejects.toMatchObject({ code: 'invalid' });
    }
  });

  it('refuses a read-only member, and someone with no agent profile', async () => {
    await expect(saveOwnProfile(fakeDb([]).db, { ...me, membershipRole: 'read_only' }, { bio: 'x' })).rejects.toMatchObject({ code: 'forbidden' });
    const none = fakeDb([]);
    (none.db as unknown as { update: unknown }).update = () => ({ set: () => ({ where: () => ({ returning: () => Promise.resolve([]) }) }) });
    await expect(saveOwnProfile(none.db, me, { bio: 'x' })).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('defaults never promote (ADR 0140)', () => {
  it('starts each kind, and each list, at a role that is not admin', async () => {
    const { DEFAULT_ROLE, ROLES_FOR_KIND } = await import('./kinds');
    for (const k of ['agent', 'staff'] as const) {
      expect(DEFAULT_ROLE[k]).not.toBe('admin');
      expect(ROLES_FOR_KIND[k][0]).not.toBe('admin');
      expect(ROLES_FOR_KIND[k]).toContain(DEFAULT_ROLE[k]);
    }
  });
});
