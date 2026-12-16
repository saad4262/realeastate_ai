import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { siteActivity, type DbOrTx } from '@repo/db';
import { PUBLIC_STATUS } from '../listings/search-listings';
import { SUSPENDED_AGENCY_IDS } from '../platform/access';
import { firstTouchSchema } from './first-touch';

/**
 * Recording what visitors to the public site search for and open (ADR 0051).
 *
 * The browser says WHAT (a search's filters, or a listing id); the server
 * decides WHO (the verified session, or nobody) and, for a listing, which
 * suburb and agency — from the listing itself, never from the request.
 *
 * Signed in: the row names them. Signed out: the visitor's cookie id (ADR 0111).
 * Either way a search keeps its filters (ADR 0112).
 */

const text = (max: number) => z.string().trim().min(1).max(max);

/** ADR 0114: any beacon may carry how this browser first arrived (utm words); kept once, on the visitor. */
const touch = { touch: firstTouchSchema.optional() };

export const siteActivityInputSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('search'),
    query: z
      .object({
        text: text(200).optional(),
        suburb: text(80).optional(),
        state: text(8).optional(),
        postcode: text(8).optional(),
        channel: z.enum(['sale', 'rent', 'sold', 'leased']).optional(),
        priceFrom: z.number().nonnegative().max(1e9).optional(),
        priceTo: z.number().nonnegative().max(1e9).optional(),
        bedrooms: z.number().int().min(0).max(20).optional(),
        bathrooms: z.number().int().min(0).max(20).optional(),
        carSpaces: z.number().int().min(0).max(20).optional(),
        propertyType: text(40).optional(),
        radiusKm: z.number().positive().max(200).optional(),
        place: text(120).optional(),
      })
      .strip(),
    ...touch,
  }),
  z.object({ kind: z.literal('listing_view'), listingId: z.string().uuid(), ...touch }),
  // ADR 0114: how long a listing was on screen, sent once as the page is left (visible time only, capped).
  z.object({ kind: z.literal('listing_dwell'), listingId: z.string().uuid(), seconds: z.number().int().min(1).max(1800), ...touch }),
  // ADR 0114: an address page (/property/[id]) — the seller's look at a home, not an ad's.
  z.object({ kind: z.literal('property_view'), propertyId: z.string().uuid(), ...touch }),
  // ADR 0114: a suburb's market page.
  z.object({ kind: z.literal('suburb_view'), suburb: text(80), state: text(8).optional(), ...touch }),
]);

export type SiteActivityInput = z.infer<typeof siteActivityInputSchema>;

/** Record one search or listing view. One statement; a listing that is not public records nothing. */
export async function recordSiteActivity(db: DbOrTx, who: { userId: string | null; visitorId?: string | null }, raw: unknown): Promise<boolean> {
  const parsed = siteActivityInputSchema.safeParse(raw);
  if (!parsed.success) return false;
  const input = parsed.data;
  const userId = who.userId;
  const visitorId = userId ? null : (who.visitorId ?? null);

  // ADR 0114: the first touch, once per browser (a later ad never rewrites how they first came).
  if (visitorId && input.touch) {
    await db.execute(sql`update site_visitor set first_touch = ${JSON.stringify(input.touch)}::jsonb where id = ${visitorId} and first_touch is null`);
  }

  if (input.kind === 'property_view') {
    // An address: its suburb from the property, and no agency — an address is nobody's (ADR 0013).
    const rows = await db.execute<{ id: string }>(sql`
      insert into site_activity (user_id, visitor_id, kind, suburb, state, property_id)
      select ${userId}::uuid, ${visitorId}::uuid, 'property_view', p.suburb, p.state, p.id from property p where p.id = ${input.propertyId}
      returning id`);
    return rows.length > 0;
  }
  if (input.kind === 'suburb_view') {
    await db.insert(siteActivity).values({ userId, visitorId, kind: 'suburb_view', suburb: input.suburb, state: input.state ?? null });
    return true;
  }

  if (input.kind === 'search') {
    const q = input.query;
    // A search with no place is still a search; it just counts under "anywhere".
    const suburb = q.suburb ?? q.place ?? null;
    await db.insert(siteActivity).values({
      userId,
      visitorId,
      kind: 'search',
      suburb,
      state: q.state ?? null,
      channel: q.channel ?? null,
      // The filters, for an account or a cookie visitor (ADR 0112); a visit with neither is a count only.
      query: userId || visitorId ? q : null,
    });
    return true;
  }

  // The suburb and the agency come from the listing — live and its agency not suspended, or nothing.
  const dwell = input.kind === 'listing_dwell' ? input.seconds : null;
  const rows = await db.execute<{ id: string }>(sql`
    insert into site_activity (user_id, visitor_id, kind, suburb, state, channel, listing_id, agency_id, dwell_seconds)
    select ${userId}::uuid, ${visitorId}::uuid, ${input.kind}, p.suburb, p.state, l.channel::text, l.id, l.agency_id, ${dwell}::int
    from listing l join property p on p.id = l.property_id
    where l.id = ${input.listingId} and l.status = ${PUBLIC_STATUS} and l.agency_id not in ${SUSPENDED_AGENCY_IDS}
    returning id`);
  return rows.length > 0;
}
