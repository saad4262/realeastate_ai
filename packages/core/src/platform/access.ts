/**
 * Whether the platform has shut a person out (ADR 0050). Pure — the callers
 * already have the three facts from the row they loaded.
 *
 * - `agency_suspended`: their membership is active but a platform admin
 *   suspended the agency. Every member of it is out until it is reactivated.
 * - `member_blocked`: a platform admin blocked this one membership. Told apart
 *   from a removal (ADR 0030), which is also `suspended` but carries
 *   `removed_at` — removal is the agency's decision, blocking the platform's.
 */
import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';

/**
 * `wrong_agency` (ADR 0113): signed in at another agency's own host, or with no agency at all on an agency's host.
 * Not the platform's decision like the other two — the door is simply not theirs — but it shuts the actor the same way.
 */
export type AccessBlock = 'agency_suspended' | 'member_blocked' | 'wrong_agency' | 'agency_pending' | 'agency_rejected';

/** ADR 0148: the agency waits for a platform admin. The console sends these to /pending, never to the sign-in page. */
export const AWAITING_APPROVAL: ReadonlySet<AccessBlock> = new Set(['agency_pending', 'agency_rejected']);

/**
 * The agencies the platform has suspended, as a sub-select: `<agency id column> not in SUSPENDED_AGENCY_IDS`
 * fits any query, joined to agency or not. Public listings and the background jobs (workflows, skills,
 * scheduled actions, imports, bulk email) all skip them while it lasts.
 */
export const SUSPENDED_AGENCY_IDS = sql`(select sa.id from agency sa where sa.status = 'suspended')`;

/**
 * A billing hold (ADR 0092, PLATFORM-PLAN 2.8): past due for more than 7 days' grace, or canceled and past the end of
 * the period it paid for. Only that agency's AI and sends stop; its data stays.
 */
export const BILLING_HELD = (a: string) =>
  sql.raw(`((${a}.billing_status = 'past_due' and ${a}.past_due_since < now() - interval '7 days') or (${a}.billing_status = 'canceled' and ${a}.current_period_end < now()))`);

/**
 * Agencies whose outbound sends wait (PLATFORM-PLAN 3.7): suspended, or sends paused after a spike. For the send
 * paths only — texts, bulk email, repeating automations, AI call-backs, the job queue's send lane.
 */
export const SENDS_HELD_AGENCY_IDS = sql`(select sa.id from agency sa where sa.status = 'suspended' or sa.sends_paused_at is not null or ${BILLING_HELD('sa')})`;

export function accessBlock(row: {
  membershipStatus: string | null | undefined;
  removedAt: Date | string | null | undefined;
  agencyStatus: string | null | undefined;
  /** ADR 0148: null while a platform admin has not approved the agency. Omitted (a row without it) counts as approved. */
  agencyApprovedAt?: Date | string | null;
  agencyRejectedReason?: string | null;
}): AccessBlock | null {
  if (row.membershipStatus === 'suspended' && !row.removedAt) return 'member_blocked';
  if (row.membershipStatus === 'active' && row.agencyStatus === 'suspended') return 'agency_suspended';
  if (row.membershipStatus === 'active' && row.agencyApprovedAt === null) return row.agencyRejectedReason ? 'agency_rejected' : 'agency_pending';
  return null;
}

/** What the sign-in page says for each (`/login?error=…`). */
export const ACCESS_BLOCK_MESSAGES: Record<AccessBlock, string> = {
  agency_suspended: 'Your agency’s account is suspended. Contact the platform team to restore access.',
  member_blocked: 'Your access has been blocked by the platform team. Contact them to restore it.',
  wrong_agency: 'This sign-in page belongs to another agency. Sign in at your own agency’s link.',
  agency_pending: 'Your agency is waiting for verification by the platform team. We will email you when it is approved.',
  agency_rejected: 'Your agency’s registration was declined by the platform team. Contact them for details.',
};

/** Whether this agency's outbound sends are held right now (PLATFORM-PLAN 3.7), for a send that happens at once. */
export async function sendsHeld(db: DbOrTx, agencyId: string): Promise<boolean> {
  const rows = await db.execute<{ held: boolean }>(sql`select (a.status = 'suspended' or a.sends_paused_at is not null or ${BILLING_HELD('a')}) as held from agency a where a.id = ${agencyId}`);
  return rows[0]?.held === true;
}
