import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { agentProfile, membership, user, type Db } from '@repo/db';
import { recordAudit } from '../audit';
import { can, type Actor } from '../permissions';
import { inviteAgentDraftSchema, phoneSchema } from './invite-schema';
import { agentProfileIncomplete } from './list-agents';

/**
 * "Complete your profile" (ADR 0140): after a quick invite, the agent gives their own mobile, licence and territory.
 * Same field rules as the invite wizard always had; never commission, role or kind (`team:manage` owns those).
 */
const f = inviteAgentDraftSchema.shape;
export const ownProfilePatchSchema = z
  .object({
    phone: phoneSchema,
    licenceNumber: f.licenceNumber,
    licenceClass: z.string().trim().min(1, 'Licence class is required').max(64, 'Licence class is too long'),
    /** YYYY-MM-DD, or null to clear it. */
    licenceExpiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Licence expiry must be a date as YYYY-MM-DD').nullable(),
    territorySuburbs: f.territorySuburbs,
    territoryRadiusKm: z.number().min(0.5, 'Territory radius must be at least 0.5 km').max(50, 'Territory radius cannot exceed 50 km'),
    languages: z.array(z.string().trim().min(1).max(40)).max(20),
    specialties: z.array(z.string().trim().min(1).max(80)).max(20),
    bio: z.string().trim().max(4000, 'Bio is too long').nullable(),
  })
  .partial()
  .strict()
  .refine((p) => Object.keys(p).length > 0, 'Say which detail to change');
export type OwnProfilePatch = z.infer<typeof ownProfilePatchSchema>;

export type OwnProfile = {
  name: string;
  phone: string | null;
  licenceNumber: string | null;
  licenceClass: string | null;
  licenceExpiry: string | null;
  territorySuburbs: string[];
  territoryRadiusKm: number | null;
  languages: string[];
  specialties: string[];
  bio: string | null;
  incomplete: boolean;
};

export class OwnProfileError extends Error {
  constructor(
    readonly code: 'forbidden' | 'not_found' | 'invalid',
    message: string,
  ) {
    super(message);
    this.name = 'OwnProfileError';
  }
}

function resource(actor: Actor) {
  return { type: 'profile', agencyId: actor.agencyId ?? '', ownerId: actor.userId };
}

/** The signed-in agent's own profile, or null when they have none (staff, or an owner who was never an agent). */
export async function loadOwnProfile(db: Db, actor: Actor): Promise<OwnProfile | null> {
  if (!actor.agencyId) return null;
  const [r] = await db
    .select({
      memberKind: membership.memberKind,
      name: user.name,
      email: user.email,
      phone: user.phone,
      displayName: agentProfile.displayName,
      licenceNumber: agentProfile.licenceNumber,
      licenceClass: agentProfile.licenceClass,
      licenceExpiry: agentProfile.licenceExpiry,
      territorySuburbs: agentProfile.territorySuburbs,
      territoryRadiusKm: agentProfile.territoryRadiusKm,
      languages: agentProfile.languages,
      specialties: agentProfile.specialties,
      bio: agentProfile.bio,
    })
    .from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .innerJoin(agentProfile, eq(agentProfile.userId, membership.userId))
    .where(and(eq(membership.userId, actor.userId), eq(membership.agencyId, actor.agencyId), eq(membership.status, 'active')))
    .limit(1);
  if (!r) return null;
  return {
    name: r.displayName || r.name || r.email,
    phone: r.phone,
    licenceNumber: r.licenceNumber,
    licenceClass: r.licenceClass,
    licenceExpiry: r.licenceExpiry ? r.licenceExpiry.toISOString().slice(0, 10) : null,
    territorySuburbs: r.territorySuburbs ?? [],
    territoryRadiusKm: r.territoryRadiusKm === null ? null : Number(r.territoryRadiusKm),
    languages: r.languages ?? [],
    specialties: r.specialties ?? [],
    bio: r.bio,
    incomplete: agentProfileIncomplete({ ...r, hasProfile: true }),
  };
}

/** Save the signed-in agent's own details. Phone lives on the user (it is their sign-in contact); the rest on the profile. */
export async function saveOwnProfile(db: Db, actor: Actor, rawPatch: unknown): Promise<{ changed: string[] }> {
  if (!actor.agencyId || !can(actor, 'profile:edit_own', resource(actor))) {
    throw new OwnProfileError('forbidden', 'You cannot change this profile');
  }
  const parsed = ownProfilePatchSchema.safeParse(rawPatch);
  if (!parsed.success) throw new OwnProfileError('invalid', parsed.error.issues[0]?.message ?? 'Those details are not valid');
  const p = parsed.data;
  const agencyId = actor.agencyId;
  const fields = Object.keys(p);

  await db.transaction(async (tx) => {
    const { phone, licenceExpiry, territoryRadiusKm, ...rest } = p;
    const [row] = await tx
      .update(agentProfile)
      .set({
        ...rest,
        ...(licenceExpiry !== undefined ? { licenceExpiry: licenceExpiry ? new Date(`${licenceExpiry}T00:00:00.000Z`) : null } : {}),
        ...(territoryRadiusKm !== undefined ? { territoryRadiusKm: String(territoryRadiusKm) } : {}),
        updatedAt: sql`now()`,
      })
      // Only an active member of this agency, and only their own row.
      .where(
        and(
          eq(agentProfile.userId, actor.userId),
          sql`exists (select 1 from membership m where m.user_id = ${actor.userId} and m.agency_id = ${agencyId} and m.status = 'active')`,
        ),
      )
      .returning({ id: agentProfile.id });
    if (!row) throw new OwnProfileError('not_found', 'You have no agent profile to complete');
    if (phone !== undefined) await tx.update(user).set({ phone, updatedAt: sql`now()` }).where(eq(user.id, actor.userId));
    // Field names only, as every member edit (ADR 0033).
    await recordAudit(tx, { agencyId, actorUserId: actor.userId, action: 'member_edited', subjectUserId: actor.userId, detail: { fields, own: true } });
  });
  return { changed: fields };
}
