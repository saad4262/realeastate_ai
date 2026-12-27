import { and, eq, sql } from 'drizzle-orm';
import { workspaceColumns } from './workspace-fields';
import { listing, type Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { attachListingAgents } from './listing-agents';
import {
  ListingError,
  toListingError,
  updateListingInputSchema,
  updateSoldListingInputSchema,
  type UpdateListingInput,
} from './listing-schema';
import { money, physicalFields, resolvePin, upsertProperty, type ResolvedPin } from './property-resolver';

export type UpdateListingResult = {
  listingId: string;
  propertyId: string;
  /** Unchanged by an edit. Returned so the caller does not have to re-read. */
  status: string;
  /** True when the edit moved the listing to a different property row. */
  addressChanged: boolean;
};

/**
 * Edit an existing listing.
 *
 * Status is not a parameter. Publishing stays in setListingStatus behind its
 * own permission (non-negotiable #7), so correcting a typo on a live ad can
 * never be the thing that takes it off the public site — and fixing a draft
 * can never be the thing that puts it up.
 *
 * An edit may move the listing to a different address. The old property row is
 * left alone rather than rewritten: other listings and the sale history hang
 * off it, and a corrected street number on this campaign is not evidence that
 * the previous one was about a different house.
 */
export async function updateListing(
  db: Db,
  actor: Actor,
  listingId: string,
  input: unknown,
  /** A pin worked out before this call, as createListing's — `null` means "no pin". */
  opts: { pin?: ResolvedPin } = {},
): Promise<UpdateListingResult> {
  if (!actor.agencyId) {
    throw new ListingError('forbidden', 'You do not have permission to edit this listing');
  }

  // Read the listing first so can() is asked about the agency that actually
  // owns it. Passing actor.agencyId as the resource would make sameAgency()
  // compare the actor against itself, which always passes, and a refusal would
  // then surface as "not found".
  const [target] = await db
    .select({
      id: listing.id,
      agencyId: listing.agencyId,
      propertyId: listing.propertyId,
      status: listing.status,
    })
    .from(listing)
    .where(eq(listing.id, listingId))
    .limit(1);

  if (!target) throw new ListingError('not_found', 'That listing no longer exists');

  // listing:edit consults listing_agent for anyone who is not an agency admin,
  // so the actor must have been loaded with its links (loadListingActor).
  if (
    !can(actor, 'listing:edit', {
      type: 'listing',
      id: listingId,
      agencyId: target.agencyId,
    })
  ) {
    throw new ListingError('forbidden', 'You do not have permission to edit this listing');
  }

  // A recorded sale is edited without an asking price: what it sold for is its price (soldListingDraftSchema).
  const parsed = (target.status === 'sold' ? updateSoldListingInputSchema : updateListingInputSchema).safeParse(input);
  if (!parsed.success) throw toListingError(parsed.error);
  const draft: UpdateListingInput = parsed.data;

  // A sale that is sold or under offer stays a sale: a rental cannot be sold or under offer (Mark sold's own rule),
  // so turning one into a lease would put a sale price, or a standing offer, on a house that is only for rent.
  if ((target.status === 'sold' || target.status === 'under_offer') && (draft.listing.channel === 'rent' || draft.listing.channel === 'leased')) {
    throw new ListingError(
      'invalid_draft',
      target.status === 'sold' ? 'A sold listing stays a sale. Add the lease as a new listing.' : 'A listing under offer stays a sale. Withdraw it first to list it for rent.',
      'listing.channel',
    );
  }

  // Outside the transaction: this is a network call, and a transaction holding
  // a connection open while Google thinks is a transaction nobody wants.
  const pin = opts.pin !== undefined ? opts.pin : await resolvePin(db, draft.property);
  const l = draft.listing;

  /**
   * The address, the ad and the agents move together or not at all.
   *
   * An edit can move the listing to a different property row and replace who
   * is named on it. Done one statement at a time, a refused agent list left the
   * listing pointing at the new address with the old agents — or with none.
   */
  return db.transaction(async (tx) => {
    // ADR 0075: the address is shared and never rewritten by an ad; the ad's facts go on the listing below.
    const propertyId = await upsertProperty(tx, draft.property, pin, { agencyId: target.agencyId });

    const [row] = await tx
      .update(listing)
      .set({
        propertyId,
        channel: l.channel,
        headline: l.headline,
        description: l.description || null,
        // Both forms are stored; the display string is never parsed back.
        priceDisplay: l.priceDisplay || null,
        priceFrom: money(l.priceFrom),
        priceTo: money(l.priceTo),
        rentPw: money(l.rentPw),
        availableFrom: l.availableFrom ?? null,
        // ADR 0081: only when given. The Details form has no such field, so null here wiped the date on every save.
        ...(l.auctionDate !== undefined ? { auctionDate: l.auctionDate } : {}),
        // Only the form sends it; an import or the assistant leaves the tick alone.
        ...(l.isNewBuild !== undefined ? { isNewBuild: l.isNewBuild } : {}),
        // ADR 0124: the same rule; the form sends null to clear it.
        ...(l.auctionEstimate !== undefined ? { auctionEstimate: money(l.auctionEstimate ?? undefined) } : {}),
        // ADR 0129: the same rule; an empty list is stored as none.
        ...(l.highlights !== undefined ? { highlights: l.highlights?.length ? l.highlights : null } : {}),
        // ADR 0139: the console-only facts, the same rule.
        ...workspaceColumns(l),
        // ADR 0075: the facts as this ad states them — blanks clear them (the agent correcting their own ad).
        ...physicalFields(draft.property),
        updatedAt: sql`now()`,
      })
      // Scoped by agency as well as id: a stale listing id from another agency
      // must not be editable even if the can() above were ever loosened.
      .where(and(eq(listing.id, listingId), eq(listing.agencyId, target.agencyId)))
      .returning({ id: listing.id, status: listing.status, propertyId: listing.propertyId });

    if (!row) throw new ListingError('not_found', 'That listing no longer exists');

    // Omitted means "leave the agents alone". An empty array is rejected by
    // attachListingAgents rather than silently unassigning the listing.
    if (draft.agentUserIds) {
      await attachListingAgents(tx, target.agencyId, listingId, draft.agentUserIds, {
        replace: true,
        self: actor.userId,
      });
    }

    return {
      listingId: row.id,
      propertyId: row.propertyId,
      status: row.status,
      addressChanged: target.propertyId !== row.propertyId,
    };
  });
}
