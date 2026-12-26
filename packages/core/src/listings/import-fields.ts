import { and, eq, sql } from 'drizzle-orm';
import { listing, listingAgent, type DbOrTx } from '@repo/db';

/**
 * What an import knows that the listing form does not ask (ADR 0029): the
 * agency's own id for the listing (re-import updates instead of duplicating),
 * and when it was first listed (so days on market stays honest). Called by the
 * import right after `createListing`, inside the same row savepoint, for a
 * listing of the importer's own agency.
 */
/**
 * ADR 0138: a past sale whose agent has no account here. Their name is kept, and the uploader createListing put on
 * it is taken off, so no one present is credited with the sale and an offer on it goes to the agency's admins.
 */
export async function recordPastSaleAgent(tx: DbOrTx, agencyId: string, listingId: string, name: string): Promise<void> {
  const [row] = await tx
    .update(listing)
    .set({ soldByName: name, updatedAt: sql`now()` })
    .where(and(eq(listing.id, listingId), eq(listing.agencyId, agencyId), eq(listing.status, 'sold')))
    .returning({ id: listing.id });
  if (row) await tx.delete(listingAgent).where(eq(listingAgent.listingId, listingId));
}

export async function setImportedListingFields(
  tx: DbOrTx,
  agencyId: string,
  listingId: string,
  fields: { externalId: string | null; listedOn: string | null },
): Promise<void> {
  await tx
    .update(listing)
    .set({
      ...(fields.externalId ? { externalId: fields.externalId } : {}),
      ...(fields.listedOn ? { publishedAt: new Date(`${fields.listedOn}T00:00:00Z`) } : {}),
      updatedAt: sql`now()`,
    })
    .where(and(eq(listing.id, listingId), eq(listing.agencyId, agencyId)));
}
