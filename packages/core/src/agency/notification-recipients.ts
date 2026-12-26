import { and, eq, inArray, or } from 'drizzle-orm';
import { membership, user, type Db } from '@repo/db';

export type NotificationRecipient = {
  userId: string;
  email: string;
  name: string | null;
};

/**
 * Who at an agency should hear about something that just arrived.
 *
 * `agency` has no email column, deliberately — a shared inbox nobody owns is
 * where leads go to die. So the recipients are people: the agency's active
 * owners and admins, resolved through `membership` to `user.email`.
 *
 * Owners and admins, not every member. A private offer on a past sale is
 * commercially sensitive: it goes to whoever runs the agency and, since ADR 0137,
 * to the one agent it is assigned to (`alsoUserId`), the agent who sold the home.
 * Widening this to every `agent` would mail an offer to everyone who has ever had
 * a login there.
 *
 * `status = 'active'` matters as much: a membership that was revoked is somebody
 * who has left, and they must stop receiving the agency's mail the moment they
 * do.
 *
 * One query. The tempting shape — list the memberships, then look up each user —
 * is an N+1 that grows with the size of the agency, and `query-count.test.ts`
 * holds this to its number.
 */
export async function agencyNotificationRecipients(
  db: Db,
  agencyId: string,
  /** Billing notices go to owners only (`billing:manage`). */
  roles: ('owner' | 'admin')[] = ['owner', 'admin'],
  /** ADR 0137: also this member, while active — the agent a private offer is assigned to. */
  alsoUserId: string | null = null,
): Promise<NotificationRecipient[]> {
  const rows = await db
    .select({ userId: user.id, email: user.email, name: user.name })
    .from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .where(
      and(
        eq(membership.agencyId, agencyId),
        eq(membership.status, 'active'),
        alsoUserId ? or(inArray(membership.role, roles), eq(membership.userId, alsoUserId)) : inArray(membership.role, roles),
      ),
    );

  return rows;
}
