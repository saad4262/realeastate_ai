import { asc, eq } from 'drizzle-orm';
import { agentInvite, agentProfile, membership, user, type Db } from '@repo/db';
import { can, isAgencyAdminRole, type Actor, type MembershipRole } from '../permissions';
import { draftMembership, parseStoredInviteDraft, type MemberKind } from './invite-schema';

export type AgencyAgentRow = {
  userId: string;
  membershipId: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  status: string;
  /** Legal names from the licence, separate from the display name. */
  firstName: string | null;
  lastName: string | null;
  displayName: string | null;
  photoUrl: string | null;
  /**
   * An uploaded portrait's key in the media bucket, never a URL.
   *
   * Preferred over photoUrl wherever both exist — an upload is a deliberate
   * act, photo_url is a link somebody pasted once. `mediaUrl()` in
   * packages/core/src/media is the only thing that turns one into the other.
   */
  photoKey: string | null;
  bio: string | null;
  licenceNumber: string | null;
  licenceClass: string | null;
  /** ISO date; the console shows how close it is to lapsing. */
  licenceExpiry: string | null;
  territorySuburbs: string[] | null;
  territoryRadiusKm: number | null;
  specialties: string[] | null;
  languages: string[] | null;
  operationalRole: string | null;
  commissionTier: string | null;
  commissionSplitAgent: number | null;
  commissionSplitAgency: number | null;
  permissionFlags: Record<string, boolean> | null;
  /** agent_profile.public — whether this agent appears on the consumer site. */
  publicProfile: boolean;
  joinedAt: string | null;
  /** Owner/admin run the agency — they are team, not part of the agent roster. */
  isAgencyAdmin: boolean;
  /** ADR 0139: staff are colleagues, never offered as an agent. */
  memberKind: MemberKind;
  /** ADR 0140: an agent who has not yet given a mobile, licence or territory. */
  profileIncomplete: boolean;
  /** Whether an agent_profile row exists (staff and an owner who never was an agent have none). */
  hasProfile: boolean;
};

/** ADR 0140: what "Complete your profile" asks for. An owner with no profile row is not an agent to complete. */
export function agentProfileIncomplete(r: {
  memberKind: MemberKind;
  hasProfile: boolean;
  phone: string | null;
  licenceNumber: string | null;
  territorySuburbs: string[] | null;
}): boolean {
  return r.memberKind === 'agent' && r.hasProfile && (!r.phone || !r.licenceNumber || !r.territorySuburbs?.length);
}

/**
 * List agents for the actor's agency. Requires team:manage (agency console).
 * Includes pending invites (no auth user yet) as status=invited rows.
 */
export async function listAgencyAgents(
  db: Db,
  actor: Actor,
): Promise<AgencyAgentRow[]> {
  if (
    !actor.agencyId ||
    !can(actor, 'team:manage', { type: 'team', agencyId: actor.agencyId })
  ) {
    throw new Error('Forbidden');
  }

  const membersQuery = db
    .select({
      userId: user.id,
      membershipId: membership.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: membership.role,
      memberKind: membership.memberKind,
      status: membership.status,
      profileId: agentProfile.id,
      firstName: agentProfile.firstName,
      lastName: agentProfile.lastName,
      displayName: agentProfile.displayName,
      photoUrl: agentProfile.photoUrl,
      photoKey: agentProfile.photoKey,
      bio: agentProfile.bio,
      licenceNumber: agentProfile.licenceNumber,
      licenceClass: agentProfile.licenceClass,
      licenceExpiry: agentProfile.licenceExpiry,
      territorySuburbs: agentProfile.territorySuburbs,
      territoryRadiusKm: agentProfile.territoryRadiusKm,
      specialties: agentProfile.specialties,
      languages: agentProfile.languages,
      operationalRole: agentProfile.operationalRole,
      commissionTier: agentProfile.commissionTier,
      commissionSplitAgent: agentProfile.commissionSplitAgent,
      commissionSplitAgency: agentProfile.commissionSplitAgency,
      permissionFlags: agentProfile.permissionFlags,
      publicProfile: agentProfile.public,
      joinedAt: membership.createdAt,
    })
    .from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .leftJoin(agentProfile, eq(agentProfile.userId, membership.userId))
    .where(eq(membership.agencyId, actor.agencyId))
    .orderBy(asc(user.name));

  // The roster and the outstanding invites do not depend on each other, so
  // they go out together — each round trip to the database region is ~190 ms,
  // and running them in sequence simply doubled that for no reason.
  const invitesQuery = db
    .select()
    .from(agentInvite)
    .where(eq(agentInvite.agencyId, actor.agencyId));

  const [rows, invites] = await Promise.all([membersQuery, invitesQuery]);

  // Dates and numerics come back as Date / string from the driver; the row is
  // rendered in a client component, so both are normalised here rather than at
  // the boundary where a Date would silently become an object.
  const members: AgencyAgentRow[] = rows.map(({ profileId, ...r }) => ({
    ...r,
    name: r.displayName || r.name || r.email,
    licenceExpiry: r.licenceExpiry ? r.licenceExpiry.toISOString() : null,
    territoryRadiusKm: r.territoryRadiusKm === null ? null : Number(r.territoryRadiusKm),
    joinedAt: r.joinedAt ? r.joinedAt.toISOString() : null,
    // The profile is left-joined, so even its NOT NULL columns arrive as null
    // for an admin who has no agent profile at all.
    publicProfile: r.publicProfile ?? false,
    isAgencyAdmin: isAgencyAdminRole(r.role as MembershipRole),
    profileIncomplete: agentProfileIncomplete({ ...r, hasProfile: Boolean(profileId) }),
    hasProfile: Boolean(profileId),
  }));

  const memberEmails = new Set(members.map((m) => m.email.toLowerCase()));

  for (const inv of invites) {
    if (inv.status !== 'pending') continue;
    if (memberEmails.has(inv.email.toLowerCase())) continue;
    const stored = parseStoredInviteDraft(inv.draft);
    if (!stored) continue;
    const { role, memberKind } = draftMembership(stored);
    if (stored.v === 2) {
      // ADR 0140: a quick invite carries names, email, kind and role; the rest arrives once they complete their profile.
      const d = stored.draft;
      members.push({
        userId: inv.id, membershipId: inv.id, name: d.displayName || `${d.firstName} ${d.lastName}`.trim(), email: inv.email,
        phone: null, role, status: 'invited', firstName: d.firstName, lastName: d.lastName, displayName: d.displayName || null,
        photoUrl: null, photoKey: null, bio: null, licenceNumber: null, licenceClass: null, licenceExpiry: null,
        territorySuburbs: null, territoryRadiusKm: null, specialties: null, languages: null, operationalRole: null,
        commissionTier: null, commissionSplitAgent: null, commissionSplitAgency: null, permissionFlags: null,
        publicProfile: false, joinedAt: inv.createdAt ? inv.createdAt.toISOString() : null,
        isAgencyAdmin: isAgencyAdminRole(role), memberKind, profileIncomplete: false, hasProfile: false,
      });
      continue;
    }
    const d = stored.draft;
    // A pending invite has no profile row yet, so the wizard draft stands in
    // for one — the directory shows the same fields either way.
    members.push({
      userId: inv.id,
      membershipId: inv.id,
      name: d.displayName || `${d.firstName} ${d.lastName}`.trim(),
      email: inv.email,
      phone: d.phone,
      role,
      status: 'invited',
      firstName: d.firstName,
      lastName: d.lastName,
      displayName: d.displayName,
      photoUrl: d.photoUrl ?? null,
      // The wizard uploads the headshot before the agent exists, keyed on the
      // agency, and carries the key on the draft — so a pending invite with no
      // profile row still has a photo to show. This was `null` for one commit,
      // written when the wizard could only take a URL.
      photoKey: d.photoKey ?? null,
      bio: d.bio ?? null,
      licenceNumber: d.licenceNumber,
      licenceClass: d.licenceClass,
      licenceExpiry: d.licenceExpiry
        ? new Date(`${d.licenceExpiry}T00:00:00.000Z`).toISOString()
        : null,
      territorySuburbs: d.territorySuburbs,
      territoryRadiusKm: d.territoryRadiusKm,
      specialties: d.specialties,
      languages: d.languages,
      operationalRole: d.operationalRole,
      commissionTier: d.commissionTier,
      commissionSplitAgent: d.commissionSplitAgent,
      commissionSplitAgency: d.commissionSplitAgency,
      permissionFlags: d.permissionFlags,
      publicProfile: false,
      joinedAt: inv.createdAt ? inv.createdAt.toISOString() : null,
      isAgencyAdmin: false,
      memberKind,
      profileIncomplete: false,
      hasProfile: true,
    });
  }

  return members;
}
