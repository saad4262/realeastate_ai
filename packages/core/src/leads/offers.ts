import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { lead, listing, type DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';
import { listingScopeFilters } from '../listings/scope';
import { recordAudit } from '../audit';
import { atomically, emitWorkflowEvent } from '../workflows/events';
import { LeadTriageError } from './triage-lead';

/**
 * ADR 0139: an offer an agent takes in person or by phone, logged on the listing, and the agency's answer to any
 * offer (logged here or made on the website, ADR 0012): accepted, countered with a figure, declined, or back under
 * review. Every figure is what a person entered — never worked out, compared or suggested (non-negotiable #4).
 */

const money = z.coerce.number().positive('Enter the amount in dollars').max(1_000_000_000);
const optionalInt = (max: number, what: string) =>
  z.preprocess((v) => (v === '' || v === null || v === undefined ? null : v), z.coerce.number().int(`${what} is a whole number of days`).min(0).max(max).nullable());

export const offerTermsSchema = z.object({
  unconditional: z.boolean().nullable(),
  depositPct: z.preprocess((v) => (v === '' || v === null || v === undefined ? null : v), z.coerce.number().min(0).max(100, 'A deposit is 0 to 100%').nullable()),
  financeDays: optionalInt(365, 'Finance'),
  settlementDays: optionalInt(730, 'Settlement'),
});

export const logOfferSchema = offerTermsSchema.extend({
  listingId: z.string().uuid(),
  name: z.string().trim().min(1, 'Who made the offer?').max(120),
  email: z.string().trim().toLowerCase().email('Enter the buyer’s email — the offer is filed under their contact'),
  phone: z.string().trim().max(40).nullable(),
  amount: money,
  message: z.string().trim().max(2_000).nullable(),
});
/** What a form posts: strings, checked here. */
export type LogOfferInput = { [K in keyof z.input<typeof logOfferSchema>]?: unknown };

export const OFFER_RESPONSES = ['under_review', 'accepted', 'countered', 'declined'] as const;
export type OfferResponse = (typeof OFFER_RESPONSES)[number];

/** Log an offer on a listing this person's figures cover. It is theirs (assigned to them), so they read it (ADR 0137). */
export async function logOffer(db: DbOrTx, actor: Actor, input: LogOfferInput): Promise<{ leadId: string }> {
  if (!actor.agencyId || !can(actor, 'lead:create', { type: 'lead', agencyId: actor.agencyId })) {
    throw new LeadTriageError('forbidden', 'You may not record offers');
  }
  const parsed = logOfferSchema.safeParse(input);
  if (!parsed.success) throw new LeadTriageError('invalid', parsed.error.issues[0]?.message ?? 'Check the offer');
  const o = parsed.data;
  if (o.unconditional && o.financeDays) throw new LeadTriageError('invalid', 'An unconditional offer has no finance clause — clear one of them');
  const [l] = await db
    .select({ id: listing.id, propertyId: listing.propertyId, channel: listing.channel, status: listing.status })
    .from(listing)
    .where(and(eq(listing.id, o.listingId), ...listingScopeFilters(actor)))
    .limit(1);
  if (!l) throw new LeadTriageError('not_found', 'That listing is not one you can record offers on');
  if (l.channel === 'rent' || l.channel === 'leased') throw new LeadTriageError('invalid', 'A rental takes applications, not offers');
  if (l.status === 'sold' || l.status === 'withdrawn') throw new LeadTriageError('invalid', 'This listing is no longer on the market');
  const agencyId = actor.agencyId;
  const made = await atomically(db, async (tx) => {
    const [row] = await tx
      .insert(lead)
      .values({
        propertyId: l.propertyId,
        listingId: l.id,
        agencyId,
        name: o.name,
        email: o.email,
        phone: o.phone || null,
        message: o.message || null,
        kind: 'offer',
        status: 'new',
        source: 'manual',
        offerAmount: String(o.amount),
        offerStatus: 'under_review',
        offerUnconditional: o.unconditional,
        offerDepositPct: o.depositPct === null ? null : String(o.depositPct),
        offerFinanceDays: o.financeDays,
        offerSettlementDays: o.settlementDays,
        assignedTo: actor.userId,
      })
      .returning({ id: lead.id, contactId: lead.contactId });
    await emitWorkflowEvent(tx, { agencyId, kind: 'lead.created', leadId: row!.id, contactId: row!.contactId, listingId: l.id, actor, data: { source: 'manual' } });
    await recordAudit(tx, { agencyId, actorUserId: actor.userId, action: 'offer_logged', refId: row!.id, detail: { listingId: l.id } });
    return row!;
  });
  return { leadId: made.id };
}

/**
 * Answer an offer. Who may: whoever may read it (`lead:read_offer`: an admin, or the member it is assigned to) and
 * work it (`lead:update`). A counter carries its figure; any other answer clears it.
 */
export async function respondToOffer(
  db: DbOrTx,
  actor: Actor,
  leadId: string,
  input: { status: OfferResponse; counterAmount?: number | null },
): Promise<void> {
  if (!actor.agencyId || !z.string().uuid().safeParse(leadId).success) throw new LeadTriageError('not_found', 'That offer was not found');
  if (!OFFER_RESPONSES.includes(input.status)) throw new LeadTriageError('invalid', 'Choose accept, counter, decline or under review');
  const counter = input.status === 'countered' ? money.safeParse(input.counterAmount) : null;
  if (counter && !counter.success) throw new LeadTriageError('invalid', 'Enter the counter-offer in dollars');
  const [o] = await db
    .select({ id: lead.id, agencyId: lead.agencyId, listingId: lead.listingId, assignedTo: lead.assignedTo, kind: lead.kind })
    .from(lead)
    .where(and(eq(lead.id, leadId), eq(lead.agencyId, actor.agencyId)))
    .limit(1);
  // Not found and not allowed read the same: an offer you may not see does not exist for you.
  const resource = { type: 'lead' as const, id: leadId, agencyId: actor.agencyId, ownerId: o?.assignedTo ?? undefined, listingId: o?.listingId ?? undefined };
  if (!o || o.kind !== 'offer' || !can(actor, 'lead:read_offer', resource)) throw new LeadTriageError('not_found', 'That offer was not found');
  if (!can(actor, 'lead:update', resource)) throw new LeadTriageError('forbidden', 'Only the agent the offer is with, or an admin, can answer it');
  const agencyId = actor.agencyId;
  await atomically(db, async (tx) => {
    await tx
      .update(lead)
      .set({
        offerStatus: input.status,
        offerCounterAmount: counter?.success ? String(counter.data) : null,
        // The lead's own triage status is left alone: moving it is triage, with its own workflow event.
        updatedAt: sql`now()`,
      })
      .where(and(eq(lead.id, leadId), eq(lead.agencyId, agencyId)));
    await recordAudit(tx, { agencyId, actorUserId: actor.userId, action: 'offer_responded', refId: leadId, detail: { listingId: o.listingId, status: input.status } });
  });
}
