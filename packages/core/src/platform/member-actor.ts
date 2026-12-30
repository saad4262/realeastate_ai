import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';
import { agency, membership, user } from '@repo/db/schema';
import type { Actor, MembershipRole } from '../permissions';
import { accessBlock, type AccessBlock } from './access';

/**
 * Who a console user is, in ONE statement (V1-PERFORMANCE-PLAN steps 3–4):
 * - their membership (the active one wins: a removed member keeps a suspended row, ADR 0030);
 * - the agency's status, name and sends pause;
 * - their name;
 * - their listing links.
 *
 * No header counts: those are the chrome's alone. Polls, the bell and every server action used to pay for seven
 * count sub-queries they threw away.
 *
 * Shut out by the platform (ADR 0050), waiting for its approval (ADR 0148), or no active membership: the actor has no agency, so every can() refuses,
 * and `blocked` says why.
 */
export type MemberContext = {
  actor: Actor;
  blocked: AccessBlock | null;
  agencyName: string | null;
  agencySlug: string | null;
  /** ADR 0113: whether the agency's own host is up (`host_ready_at`), so a member may be sent there. */
  agencyHostReady: boolean;
  /** The agency's clock (never null in an agency), so a page needs no lookup of its own (step 5). */
  agencyTimeZone: string | null;
  userName: string | null;
  sendsPaused: { reason: string | null } | null;
};

export async function memberContext(db: DbOrTx, userId: string): Promise<MemberContext> {
  const [mem] = await db
    .select({
      agencyId: membership.agencyId,
      role: membership.role,
      status: membership.status,
      removedAt: membership.removedAt,
      agencyStatus: agency.status,
      agencyName: agency.name,
      agencySlug: agency.slug,
      agencyHostReadyAt: agency.hostReadyAt,
      agencyApprovedAt: agency.approvedAt,
      agencyRejectedReason: agency.rejectedReason,
      agencyTimeZone: agency.timeZone,
      sendsPausedAt: agency.sendsPausedAt,
      sendsPausedReason: agency.sendsPausedReason,
      userName: user.name,
      links: sql<string[]>`coalesce((select json_agg(la.listing_id) from listing_agent la where la.user_id = ${userId}), '[]'::json)`,
    })
    .from(membership)
    .leftJoin(agency, eq(agency.id, membership.agencyId))
    .leftJoin(user, eq(user.id, membership.userId))
    .where(eq(membership.userId, userId))
    .orderBy(sql`(${membership.status} = 'active') desc`, desc(membership.updatedAt))
    .limit(1);

  const blocked = mem ? accessBlock({ membershipStatus: mem.status, removedAt: mem.removedAt, agencyStatus: mem.agencyStatus, agencyApprovedAt: mem.agencyApprovedAt, agencyRejectedReason: mem.agencyRejectedReason }) : null;
  if (!mem || mem.status !== 'active' || blocked) {
    return { actor: { userId }, blocked, agencyName: null, agencySlug: null, agencyHostReady: false, agencyTimeZone: null, userName: null, sendsPaused: null };
  }
  return {
    actor: { userId, agencyId: mem.agencyId, membershipRole: mem.role as MembershipRole, listingAgentOf: mem.links ?? [] },
    blocked: null,
    agencyName: mem.agencyName,
    agencySlug: mem.agencySlug,
    agencyHostReady: mem.agencyHostReadyAt !== null,
    agencyTimeZone: mem.agencyTimeZone,
    userName: mem.userName,
    sendsPaused: mem.sendsPausedAt ? { reason: mem.sendsPausedReason } : null,
  };
}

/**
 * ADR 0148: the agency this person's active membership waits on, for the console's /pending page — its name and,
 * once declined, why. Null: not waiting (approved, or no agency). One statement.
 */
export async function awaitingApproval(db: DbOrTx, userId: string): Promise<{ agencyName: string; rejectedReason: string | null } | null> {
  const [row] = await db
    .select({ agencyName: agency.name, rejectedReason: agency.rejectedReason })
    .from(membership)
    .innerJoin(agency, eq(agency.id, membership.agencyId))
    .where(and(eq(membership.userId, userId), eq(membership.status, 'active'), isNull(agency.approvedAt)))
    .limit(1);
  return row ?? null;
}

/**
 * ADR 0148: whether this account works in an agency (an active membership, approved or not), so signing in at the
 * public site sends it on to the console. One statement.
 */
export async function hasAgencyMembership(db: DbOrTx, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: membership.id })
    .from(membership)
    .where(and(eq(membership.userId, userId), eq(membership.status, 'active')))
    .limit(1);
  return row !== undefined;
}
