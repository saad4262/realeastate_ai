import { and, eq, ne, sql } from 'drizzle-orm';
import { listing, type Db } from '@repo/db';
import type { Actor } from '../permissions';
import { createListing, type CreateListingResult } from './create-listing';
import { createPastSaleInputSchema, ListingError, soldDetailsSchema, toListingError } from './listing-schema';
import { setListingStatus } from './publish-listing';
import { resolvePin } from './property-resolver';

/**
 * "Already sold" from the Add listing form (ADR 0138, amended 2026-12-27): one past sale, typed in, recorded the way
 * an owner's CSV import records a sold row — a draft written and turned `sold` in ONE transaction, so it never exists
 * as a priceless draft that could be published as an ad.
 *
 * - Buy or land only (channel `sale`). A lease is not a sale: there is no "leased" flow, and a sold price on a rental
 *   would put a purchase on the public timeline of a house nobody bought.
 * - The person recording it is its agent (agent ids from the browser are ignored), and `setListingStatus` asks
 *   `can(actor, 'listing:sell')` like Mark as sold does.
 * - The same sale twice is refused: same agency, same address, sold within a day — the import's rule (`sameSaleDay`).
 *   Another sale of the same home on another day is a new line in its history, never a duplicate.
 */
export async function recordPastSale(db: Db, actor: Actor, input: unknown, sold: unknown): Promise<CreateListingResult> {
  if (!actor.agencyId) throw new ListingError('forbidden', 'You do not have permission to record a sale');

  const details = soldDetailsSchema.safeParse(sold);
  if (!details.success) {
    const first = details.error.issues[0];
    throw new ListingError('invalid_draft', first?.message ?? 'A sale needs a price and a date', typeof first?.path[0] === 'string' ? first.path[0] : undefined);
  }
  const draft = createPastSaleInputSchema.safeParse({ ...(input as object), agentUserIds: [] });
  if (!draft.success) throw toListingError(draft.error);
  if (draft.data.listing.channel !== 'sale') {
    throw new ListingError('invalid_draft', 'Only a sale can be recorded as sold. A lease is not a sale.', 'channel');
  }

  // The geocoder, before the transaction (non-negotiable: no network call holds a connection).
  const pin = await resolvePin(db, draft.data.property);

  return db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    const created = await createListing(t, actor, draft.data, { pin, pastSale: true });
    const soldAt = details.data.soldDate;
    const [same] = await tx
      .select({ id: listing.id })
      .from(listing)
      .where(
        and(
          eq(listing.agencyId, actor.agencyId as string),
          eq(listing.propertyId, created.propertyId),
          eq(listing.status, 'sold'),
          ne(listing.id, created.listingId),
          sql`abs(extract(epoch from (${listing.soldDate} - ${soldAt.toISOString()}::timestamptz))) < 86400`,
        ),
      )
      .limit(1);
    if (same) throw new ListingError('conflict', 'This sale (same address and sold date) is already recorded');
    // createListing made this actor the listing's agent, in this transaction; the session's actor predates it.
    const asAgent: Actor = { ...actor, listingAgentOf: [...(actor.listingAgentOf ?? []), created.listingId] };
    await setListingStatus(tx, asAgent, created.listingId, 'sold', details.data);
    return created;
  });
}
