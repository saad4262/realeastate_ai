import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { agentProfile, membership, type Db } from '@repo/db';
import { recordAudit } from '../audit';
import { can, type Actor } from '../permissions';

/**
 * ADR 0144: the job facts the Stitch workspace shows (position, department, reports to, extension, hours, channel,
 * mandate, approval authority) and an agent's REIV membership and CPD. Free text the agency writes; names, role,
 * kind and commission stay with editTeamMember (ADR 0140). Every field optional; null or "" clears it.
 */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .transform((s) => s || null)
    .nullable();
const points = z.coerce.number().int('Whole points').min(0).max(500).nullable();

export const memberJobPatchSchema = z
  .object({
    positionTitle: text(120),
    department: text(80),
    employmentType: text(60),
    reportsTo: z.string().uuid('Choose someone in the agency').nullable(),
    officeExtension: text(20),
    workingHours: text(80),
    preferredChannel: text(60),
    mandate: text(2000),
    approvalAuthority: z
      .array(z.string().trim().min(1).max(200))
      .max(12, 'Up to 12 lines')
      .nullable(),
    reivMembership: text(120),
    cpdPoints: points,
    cpdRequired: points,
    cpdYear: z.coerce.number().int().min(2000).max(2100).nullable(),
  })
  .partial()
  .strict()
  .refine((p) => Object.keys(p).length > 0, 'Say which detail to change');
export type MemberJobPatch = z.infer<typeof memberJobPatchSchema>;

const PROFILE_FIELDS = ['reivMembership', 'cpdPoints', 'cpdRequired', 'cpdYear'] as const;

export class MemberJobError extends Error {
  constructor(
    readonly code: 'forbidden' | 'invalid' | 'not_found',
    message: string,
  ) {
    super(message);
  }
}

/** Save job facts for one member of the actor's agency. One transaction; the audit names the fields, never values. */
export async function editMemberJob(
  db: Db,
  actor: Actor,
  userId: string,
  raw: unknown,
): Promise<{ changed: string[] }> {
  const agencyId = actor.agencyId;
  if (!agencyId || !can(actor, 'team:manage', { type: 'team', agencyId }))
    throw new MemberJobError('forbidden', 'Only an owner or admin can change this');
  const parsed = memberJobPatchSchema.safeParse(raw);
  if (!parsed.success)
    throw new MemberJobError(
      'invalid',
      parsed.error.issues[0]?.message ?? 'Those details are not valid',
    );
  const p = parsed.data;
  if (p.reportsTo === userId)
    throw new MemberJobError('invalid', 'Someone cannot report to themselves');

  const [target] = await db
    .select({ id: membership.id, hasProfile: agentProfile.id })
    .from(membership)
    .leftJoin(agentProfile, eq(agentProfile.userId, membership.userId))
    .where(
      and(
        eq(membership.agencyId, agencyId),
        eq(membership.userId, userId),
        isNull(membership.removedAt),
      ),
    )
    .limit(1);
  if (!target) throw new MemberJobError('not_found', 'That person is not in this agency');
  if (p.reportsTo) {
    const [boss] = await db
      .select({ id: membership.id })
      .from(membership)
      .where(
        and(
          eq(membership.agencyId, agencyId),
          eq(membership.userId, p.reportsTo),
          isNull(membership.removedAt),
        ),
      )
      .limit(1);
    if (!boss) throw new MemberJobError('invalid', 'Choose someone in the agency');
  }
  if (PROFILE_FIELDS.some((f) => f in p) && !target.hasProfile)
    throw new MemberJobError('invalid', 'REIV and CPD are for agents');

  const { reivMembership, cpdPoints, cpdRequired, cpdYear, ...job } = p;
  const profileSet = Object.fromEntries(
    Object.entries({ reivMembership, cpdPoints, cpdRequired, cpdYear }).filter(([k]) => k in p),
  );
  const changed = Object.keys(p);
  await db.transaction(async (tx) => {
    if (Object.keys(job).length) {
      await tx
        .update(membership)
        .set({ ...job, updatedAt: sql`now()` })
        .where(eq(membership.id, target.id));
    }
    if (Object.keys(profileSet).length) {
      await tx
        .update(agentProfile)
        .set({ ...profileSet, updatedAt: sql`now()` })
        .where(eq(agentProfile.userId, userId));
    }
    await recordAudit(tx, {
      agencyId,
      actorUserId: actor.userId,
      action: 'member_edited',
      subjectUserId: userId,
      detail: { fields: changed },
    });
  });
  return { changed };
}
