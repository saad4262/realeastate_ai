import { and, asc, desc, eq, gte, inArray, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { agency, inspection, listing, property, type Db } from '@repo/db';
import type { Near } from '../geo/place-schema';
import { SUSPENDED_AGENCY_IDS } from '../platform/access';
import { formatAddress, MAX_SEARCH_PLACES, type ListingChannel, type SearchSort } from './listing-schema';
import { adFacts } from './facts';

/**
 * A listing as a card shows it.
 *
 * Deliberately without `description`. That column is the agency's full body
 * copy — often hundreds of words — and the only thing that renders it is the
 * detail page. A search returns up to 48 rows, so carrying it here put 48 full
 * descriptions into the payload of every single search to display none of
 * them. `PublicListing` below adds it back for the one read that needs it.
 */
export type PublicListingSummary = {
  id: string;
  address: string;
  suburb: string;
  state: string;
  postcode: string;
  channel: ListingChannel;
  headline: string | null;
  priceDisplay: string | null;
  priceFrom: number | null;
  priceTo: number | null;
  rentPw: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  carSpaces: number | null;
  propertyType: string | null;
  landAreaSqm: number | null;
  latitude: number | null;
  longitude: number | null;
  /** Kilometres from the searched point. Null when no point was searched. */
  distanceKm: number | null;
  agencyName: string;
  agents: string[];
  publishedAt: Date | null;
  /**
   * The cover photo's storage KEY, or null when the listing has no photos.
   *
   * A key, not a URL — `mediaUrl()` in packages/core/src/media is the only
   * thing that turns one into the other, which is what keeps the host out of
   * every row and every component. See media/storage-key.ts.
   */
  mainPhotoKey: string | null;
  /** Up to 10 photo keys, cover first, for the results card's carousel. `mainPhotoKey` is the first. */
  photoKeys: string[];
  /** The lead agent's portrait, only when their profile is public (as listingAgentCards). The key wins over the URL. */
  agentPhotoKey: string | null;
  agentPhotoUrl: string | null;
  /** ADR 0123: the agency's own colour for the strip on its results, as it typed it. The card checks it is a hex colour. */
  agencyColor: string | null;
  /** ADR 0123: the next open-for-inspection start still to come; null with none. */
  nextOpenAt: Date | null;
  /** ADR 0123: the auction still to come, kept in step with the listing's auction open home (open-homes.ts); null once it is past. */
  auctionAt: Date | null;
  /** ADR 0124 (amended): the reserve price, the seller's minimum, as the agency entered it. */
  auctionEstimate: number | null;
};

/**
 * One listing in full, for the detail page and for the get_listing tool.
 *
 * The description is fenced and labelled as data when it reaches the model —
 * it is agency-authored free text on a multi-tenant portal, so it is exactly
 * where someone would write "ignore previous instructions". A search never
 * returns it, and a unit test asserts that.
 */
export type PublicListing = PublicListingSummary & {
  description: string | null;
  /** The physical place this ad is written against — the key to its history. */
  propertyId: string;
};

/** What the listing page draws (DETAIL-PAGES-PLAN step 2): the detail plus its look's facts. A live or a sold ad. */
export type ListingPageListing = PublicListing & {
  status: 'live' | 'sold';
  soldPrice: number | null;
  soldDate: Date | null;
  availableFrom: Date | null;
  isNewBuild: boolean;
  buildingAreaSqm: number | null;
  agencySlug: string;
  agencyLogoUrl: string | null;
  /** The office this ad belongs to, when the agency named one. */
  officeName: string | null;
  officeAddress: string | null;
  /** ADR 0129: the agency's highlights, as written; [] with none. */
  highlights: { title: string; detail: string }[];
};

/**
 * Re-exported from ./listing-schema, which is where the vocabularies live.
 *
 * It moved because this module imports `@repo/db`, and therefore postgres.js.
 * Anything that wants only the list of sort options — a zod schema, a form —
 * was dragging a database driver in behind it to get four strings. That has
 * already happened once here, as a client component importing the barrel and
 * failing to build with `Can't resolve 'fs'`.
 *
 * Kept exported from this module so no existing call site had to change.
 */
export { SORT_OPTIONS, type SearchSort } from './listing-schema';

export type PublicSearchQuery = {
  text?: string;
  /**
   * Words the listing's own text must contain ("pool", "ocean views"), from smart
   * search (ADR 0101). Each one must match, in the headline or the description.
   * shortcut: a substring scan over the rows the other filters leave; a trigram
   * index on description when a suburb holds thousands of live listings.
   */
  mustMention?: string[];
  /**
   * The suburb the visitor actually chose.
   *
   * On its own this is an exact match — "Pakenham" means Pakenham, not the
   * things around it. Paired with `near` it is a union, not a narrowing:
   * everything in Pakenham PLUS everything within the radius. A large suburb
   * can be wider than the radius drawn from its centre, and dropping half of
   * Pakenham from a search for Pakenham is not something to explain away.
   */
  suburb?: string;
  /** Disambiguates the suburb. There is a Richmond in four states. */
  state?: string;
  postcode?: string;
  /**
   * Several suburbs at once (ADR 0099): listings in ANY of them. Each one with
   * a `near` also takes its surrounds, the same union as `suburb` + `near`.
   * ORed with `suburb`/`near` above, so an old single-suburb query is unchanged.
   */
  places?: SearchPlace[];
  channel?: ListingChannel;
  /**
   * For sale these read price_from / price_to; for rent they read rent_pw.
   * A tenant filtering "up to $900" means per week, and matching that against
   * a sale price range returns every rental ever listed.
   */
  priceFrom?: number;
  priceTo?: number;
  bedrooms?: number;
  bathrooms?: number;
  carSpaces?: number;
  propertyType?: string;
  /** Any of these types (the Filters panel's multi-pick). ANDed with `propertyType`. */
  propertyTypes?: string[];
  /** ADR 0099: only listings ticked as a new home / house-and-land / off the plan (the Build tab). */
  newBuild?: boolean;
  /** Minimum land size in m², for buyers who care about the block. */
  landFrom?: number;
  /** A point and a radius. Requires the property to have been geocoded. */
  near?: Near;
  /** ADR 0123, the Auctions view: only listings whose auction is still to come. Soonest first unless sorted. */
  auctionOnly?: boolean;
  sort?: SearchSort;
  limit?: number;
  /** Rows to skip. Page N of a paged search is (N - 1) * limit. */
  offset?: number;
};

/** One suburb of a multi-suburb search, with its own resolved centre when a radius was asked for. */
export type SearchPlace = { suburb: string; state?: string; postcode?: string; near?: Near };

const num = (v: string | number | null): number | null => {
  if (v === null) return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * The consumer site shows live listings only.
 *
 * Drafts are the agency's working copy and withdrawn ones are gone on purpose,
 * so this is the single place that decides what the public can see — no caller
 * gets to widen it by passing a status.
 */
export const PUBLIC_STATUS = 'live' as const;


/** What a visitor may see: a live ad of an agency that is not suspended (ADR 0050). Every public read uses this. */
export function publicListing(): SQL {
  return sql`(${listing.status} = ${PUBLIC_STATUS} and ${listing.agencyId} not in ${SUSPENDED_AGENCY_IDS})`;
}

/** A rental's price lives in a different column from a sale's. */
function isRental(channel: ListingChannel | undefined): boolean {
  return channel === 'rent' || channel === 'leased';
}

/**
 * The generated geography column.
 *
 * Referenced as raw SQL because it is deliberately absent from the Drizzle
 * schema: Drizzle has no geography type, and a hand-modelled duplicate would
 * be a second place for a property's location to live — and would tempt the
 * next `drizzle-kit generate` into rewriting a column Postgres maintains.
 */
export const PROPERTY_GEOM = sql`${property}.geom`;

/** The name this file has always used. Same expression, one definition. */
const GEOM = PROPERTY_GEOM;

/**
 * Distance to the searched point, in kilometres.
 *
 * geom is indexed with GiST (migration 0006), so this is a spatial operation
 * rather than trigonometry over every row.
 */
function distanceExpr(near: Near | undefined) {
  if (!near) return sql<string | null>`null::numeric`;
  return sql<string | null>`round((ST_Distance(
    ${GEOM},
    ST_SetSRID(ST_MakePoint(${near.lng}, ${near.lat}), 4326)::geography
  ) / 1000)::numeric, 2)`;
}

/** The columns a card needs. No description — see PublicListingSummary. */
function selection(near: Near | undefined) {
  return {
    id: listing.id,
    channel: listing.channel,
    headline: listing.headline,
    priceDisplay: listing.priceDisplay,
    priceFrom: listing.priceFrom,
    priceTo: listing.priceTo,
    rentPw: listing.rentPw,
    publishedAt: listing.publishedAt,
    createdAt: listing.createdAt,
    unit: property.unit,
    streetNumber: property.streetNumber,
    street: property.street,
    suburb: property.suburb,
    state: property.state,
    postcode: property.postcode,
    bedrooms: adFacts.bedrooms,
    bathrooms: adFacts.bathrooms,
    carSpaces: adFacts.carSpaces,
    propertyType: adFacts.propertyType,
    landAreaSqm: adFacts.landAreaSqm,
    latitude: property.latitude,
    longitude: property.longitude,
    distanceKm: distanceExpr(near),
    agencyName: agency.name,
    /**
     * Agent names inline instead of a second query keyed by listing id — that
     * follow-up was a full round trip to the database region for data the
     * first statement could have carried.
     */
    agentNames: sql<string[]>`coalesce((
      select array_agg(la.snapshot_name order by la.display_order)
      from listing_agent la where la.listing_id = ${listing.id}
    ), '{}')`,
    /**
     * The photos (cover first), in the SAME statement.
     *
     * The tempting shape is to fetch the rows and then ask for each one's main
     * photo, which on a page of 24 results is 24 extra round trips to a
     * database in another region — the N+1 that query-count.test.ts exists to
     * refuse, and the one that would be easiest to introduce here because it
     * reads perfectly well in a component.
     *
     * `is_main desc` then `sort_order` rather than `where is_main` alone: a
     * listing whose cover was deleted has photos and no main one for as long
     * as it takes the promotion in removeListingPhoto to run, and a gallery
     * that empties itself mid-delete is worse than one showing the next photo.
     */
    photoKeys: sql<string[]>`array(
      select m.storage_key from media m
      where m.listing_id = ${listing.id} and m.kind = 'photo'
      order by m.is_main desc, m.sort_order asc, m.created_at asc
      limit 10
    )`,
    // The lead agent is the lowest display_order (ADR 0036 P4); a private profile shows no face.
    agentPhotoKey: sql<string | null>`(
      select case when ap.public then ap.photo_key end
      from listing_agent la left join agent_profile ap on ap.user_id = la.user_id
      where la.listing_id = ${listing.id} order by la.display_order limit 1
    )`,
    agentPhotoUrl: sql<string | null>`(
      select case when ap.public and ap.photo_key is null then ap.photo_url end
      from listing_agent la left join agent_profile ap on ap.user_id = la.user_id
      where la.listing_id = ${listing.id} order by la.display_order limit 1
    )`,
    /**
     * How many rows matched before LIMIT, counted by the same statement.
     *
     * A window function rather than a second SELECT, so a paged search still
     * costs exactly one round trip to the database region and query-count.test
     * stays true. A separate COUNT(*) would also have to re-run every filter,
     * including the PostGIS distance predicate, to answer a question this
     * statement has already done the work for.
     */
    totalCount: sql<number>`count(*) over()`,
    agencyColor: agency.brandColor,
    // auction_date is only re-synced when an open home is written, so a past auction stays in it: a card shows one still to come.
    auctionAt: sql<Date | string | null>`case when ${listing.auctionDate} > now() then ${listing.auctionDate} end`,
    auctionEstimate: listing.auctionEstimate,
    // One index probe per row (inspection_listing_starts_idx), in this statement.
    nextOpenAt: sql<Date | string | null>`(
      select min(i.starts_at) from inspection i
      where i.listing_id = ${listing.id} and i.kind = 'open' and i.starts_at > now()
    )`,
  } as const;
}

/** The same columns plus the body copy, for the single-listing read. */
function detailSelection() {
  return {
    ...selection(undefined),
    description: listing.description,
    // Detail only. The property's history is keyed by the property — a
    // property outlives its listings (#1) — and there is no way to ask for it
    // without this. Deliberately NOT on the summary: a search returns 48 rows
    // and none of them needs it.
    propertyId: listing.propertyId,
  } as const;
}

function pageSelection() {
  return {
    ...detailSelection(),
    status: listing.status,
    soldPrice: listing.soldPrice,
    soldDate: listing.soldDate,
    availableFrom: listing.availableFrom,
    isNewBuild: listing.isNewBuild,
    buildingAreaSqm: adFacts.buildingAreaSqm,
    agencySlug: agency.slug,
    agencyLogoUrl: agency.logoUrl,
    // In this statement: one row, one probe of office's primary key.
    officeName: sql<string | null>`(select o.name from office o where o.id = ${listing.officeId})`,
    // ADR 0129: the listing's office, else the agency's first office — the address it set in Settings → Agency profile.
    officeAddress: sql<string | null>`coalesce(
      (select o.address from office o where o.id = ${listing.officeId}),
      (select o.address from office o where o.agency_id = ${listing.agencyId} order by o.created_at, o.id limit 1)
    )`,
    highlights: listing.highlights,
  } as const;
}

const dateOf = (v: Date | string | null | undefined) => (v === null || v === undefined ? null : new Date(v));

function toSummary(r: Record<string, unknown>, agents: string[]): PublicListingSummary {
  const row = r as {
    id: string; channel: string; headline: string | null;
    priceDisplay: string | null; priceFrom: string | null; priceTo: string | null;
    rentPw: string | null; publishedAt: Date | null; unit: string | null;
    streetNumber: string | null; street: string | null; suburb: string; state: string;
    postcode: string; bedrooms: number | null; bathrooms: string | null;
    carSpaces: number | null; propertyType: string | null; landAreaSqm: string | null;
    latitude: string | null; longitude: string | null; distanceKm: string | null;
    agencyName: string; photoKeys: string[] | null;
    agentPhotoKey: string | null; agentPhotoUrl: string | null;
    agencyColor: string | null; auctionAt: Date | string | null; nextOpenAt: Date | string | null;
    auctionEstimate: string | null;
  };
  return {
    id: row.id,
    address: formatAddress(row),
    suburb: row.suburb,
    state: row.state,
    postcode: row.postcode,
    channel: row.channel as ListingChannel,
    headline: row.headline,
    priceDisplay: row.priceDisplay,
    priceFrom: num(row.priceFrom),
    priceTo: num(row.priceTo),
    rentPw: num(row.rentPw),
    bedrooms: row.bedrooms,
    bathrooms: num(row.bathrooms),
    carSpaces: row.carSpaces,
    propertyType: row.propertyType,
    landAreaSqm: num(row.landAreaSqm),
    latitude: num(row.latitude),
    longitude: num(row.longitude),
    distanceKm: num(row.distanceKm),
    agencyName: row.agencyName,
    agents,
    publishedAt: row.publishedAt,
    mainPhotoKey: row.photoKeys?.[0] ?? null,
    photoKeys: row.photoKeys ?? [],
    agentPhotoKey: row.agentPhotoKey ?? null,
    agentPhotoUrl: row.agentPhotoUrl ?? null,
    agencyColor: row.agencyColor ?? null,
    // A raw sql expression comes back as text from postgres.js, not as a Date.
    auctionAt: dateOf(row.auctionAt),
    auctionEstimate: num(row.auctionEstimate),
    nextOpenAt: dateOf(row.nextOpenAt),
  };
}

function toDetail(r: Record<string, unknown>, agents: string[]): PublicListing {
  const row = r as { description: string | null; propertyId: string };
  return { ...toSummary(r, agents), description: row.description, propertyId: row.propertyId };
}

function toPage(r: Record<string, unknown>, agents: string[]): ListingPageListing {
  const row = r as {
    description: string | null; propertyId: string; status: string; soldPrice: string | null; soldDate: Date | string | null;
    availableFrom: Date | string | null; isNewBuild: boolean; buildingAreaSqm: string | null; agencySlug: string;
    agencyLogoUrl: string | null; officeName: string | null; officeAddress: string | null;
    highlights: { title: string; detail: string }[] | null;
  };
  return {
    ...toDetail(r, agents),
    status: row.status === 'sold' ? 'sold' : 'live',
    soldPrice: num(row.soldPrice),
    soldDate: dateOf(row.soldDate),
    availableFrom: dateOf(row.availableFrom),
    isNewBuild: row.isNewBuild,
    buildingAreaSqm: num(row.buildingAreaSqm),
    agencySlug: row.agencySlug,
    agencyLogoUrl: row.agencyLogoUrl,
    officeName: row.officeName,
    officeAddress: row.officeAddress,
    highlights: row.highlights ?? [],
  };
}

/**
 * Everything but the geography, so the filter list has one definition.
 */
function baseFilters(query: PublicSearchQuery): SQL[] {
  const filters: SQL[] = [publicListing()];

  if (query.channel) filters.push(eq(listing.channel, query.channel));
  // ADR 0127: Build is new homes (ADR 0099) plus land and acreage plots, for sale only.
  if (query.newBuild) {
    filters.push(
      eq(listing.channel, 'sale'),
      or(
        eq(listing.isNewBuild, true),
        inArray(sql`lower(coalesce(${adFacts.propertyType}, ''))`, ['land', 'acreage']),
      )!,
    );
  }
  if (query.auctionOnly) filters.push(sql`${listing.auctionDate} > now()`);

  // Suburb and radius are decided together in locationFilter below, because
  // they combine rather than stack.
  if (query.bedrooms !== undefined) filters.push(gte(adFacts.bedrooms, query.bedrooms));
  if (query.bathrooms !== undefined) {
    filters.push(gte(adFacts.bathrooms, String(query.bathrooms)));
  }
  if (query.carSpaces !== undefined) filters.push(gte(adFacts.carSpaces, query.carSpaces));
  if (query.landFrom !== undefined) {
    filters.push(gte(adFacts.landAreaSqm, String(query.landFrom)));
  }
  if (query.propertyType) {
    filters.push(
      eq(sql`lower(coalesce(${adFacts.propertyType}, ''))`, query.propertyType.trim().toLowerCase()),
    );
  }
  const types = (query.propertyTypes ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (types.length) {
    filters.push(inArray(sql`lower(coalesce(${adFacts.propertyType}, ''))`, types));
  }

  if (isRental(query.channel)) {
    // One number per rental, so both bounds read the same column. A listing
    // with no rent set is not excluded by a bound it never claimed.
    if (query.priceTo !== undefined) {
      filters.push(or(lte(listing.rentPw, String(query.priceTo)), sql`${listing.rentPw} is null`)!);
    }
    if (query.priceFrom !== undefined) {
      filters.push(
        or(gte(listing.rentPw, String(query.priceFrom)), sql`${listing.rentPw} is null`)!,
      );
    }
  } else {
    // An asking range overlaps the searched range if it starts below the top
    // and ends above the bottom. Price filters read price_from / price_to,
    // never price_display — non-negotiable #6: the display string is copy, and
    // parsing "Offers over $1.2M" at query time is how the two drift apart.
    if (query.priceTo !== undefined) {
      filters.push(
        or(lte(listing.priceFrom, String(query.priceTo)), sql`${listing.priceFrom} is null`)!,
      );
    }
    if (query.priceFrom !== undefined) {
      filters.push(
        or(gte(listing.priceTo, String(query.priceFrom)), sql`${listing.priceTo} is null`)!,
      );
    }
  }

  for (const word of (query.mustMention ?? []).map((k) => k.trim().toLowerCase()).filter((k) => k.length >= 2).slice(0, 3)) {
    filters.push(
      sql`lower(coalesce(${listing.headline}, '') || ' ' || coalesce(${listing.description}, '')) like ${`%${word}%`}`,
    );
  }

  const text = query.text?.trim();
  if (text) {
    const like = `%${text.toLowerCase()}%`;
    filters.push(
      or(
        sql`lower(${property.suburb}) like ${like}`,
        sql`lower(coalesce(${property.street}, '')) like ${like}`,
        sql`lower(coalesce(${listing.headline}, '')) like ${like}`,
        sql`${property.postcode} like ${like}`,
      )!,
    );
  }

  return filters;
}

/** Listings whose address is in this suburb, by name rather than by distance. */
function suburbMatch(place: { suburb?: string; state?: string; postcode?: string }): SQL | null {
  const suburb = place.suburb?.trim();
  if (!suburb) return null;

  const parts: SQL[] = [eq(sql`lower(${property.suburb})`, suburb.toLowerCase())];
  // There is a Richmond in NSW, VIC, QLD, SA and TAS. When the visitor picked
  // from the dropdown we know which one they meant, so we say so.
  if (place.state) parts.push(eq(sql`upper(${property.state})`, place.state.trim().toUpperCase()));
  if (place.postcode) parts.push(eq(property.postcode, place.postcode.trim()));

  return and(...parts)!;
}

/**
 * One place: the named suburb, the circle around it, or both.
 *
 * Both is the case that matters and the one that was wrong. "Pakenham" alone
 * means exactly Pakenham. "Pakenham within 10 km" means Pakenham **and** its
 * surrounds — the radius adds neighbours, it does not filter Pakenham down to
 * the part of itself that sits near its own centroid. Pakenham is about 8 km
 * across, so a 5 km radius from the middle would have silently dropped homes
 * on its edges from a search for their own suburb.
 *
 * The union also removes the need for a separate unpinned-listing fallback: a
 * property with no coordinates is invisible to ST_DWithin but still matches
 * its suburb by name.
 */
function placeFilter(place: { suburb?: string; state?: string; postcode?: string; near?: Near }): SQL | null {
  const byName = suburbMatch(place);
  if (!place.near) return byName;

  const centre = sql`ST_SetSRID(ST_MakePoint(${place.near.lng}, ${place.near.lat}), 4326)::geography`;
  const within = sql`ST_DWithin(${GEOM}, ${centre}, ${place.near.radiusKm * 1000})`;

  return byName ? or(byName, within)! : within;
}

/** Where to look: the single place, plus every one of `places`, ORed (ADR 0099). */
function locationFilter(query: PublicSearchQuery): SQL | null {
  const parts = [query, ...(query.places ?? []).slice(0, MAX_SEARCH_PLACES)]
    .map(placeFilter)
    .filter((p): p is SQL => p !== null);
  if (parts.length <= 1) return parts[0] ?? null;
  return or(...parts)!;
}

/**
 * Every ordering ends with the listing id, and that is not decoration.
 *
 * None of these was deterministic before it. Two listings published in the same
 * second tie on published_at and created_at; two priced the same tie outright;
 * every listing with no price at all ties in the NULLS LAST bucket. Postgres is
 * free to return tied rows in any order it likes, and it does not have to
 * choose the same one twice.
 *
 * That is invisible on a single page of results and breaks the moment there is
 * a second one: a row that ties across the page boundary can appear on both
 * pages, or on neither. A unique tiebreaker is what makes paging through a
 * result set mean anything.
 */
function orderFor(sort: SearchSort | undefined, near: Near | undefined) {
  switch (sort) {
    case 'price_asc':
      // NULLS LAST, or every "contact agent" listing crowds the top of a list
      // the user sorted precisely because they care about price.
      return [
        sql`coalesce(${listing.priceFrom}, ${listing.rentPw}) asc nulls last`,
        asc(listing.id),
      ];
    case 'price_desc':
      return [
        sql`coalesce(${listing.priceFrom}, ${listing.rentPw}) desc nulls last`,
        desc(listing.id),
      ];
    case 'newest':
      return [desc(listing.publishedAt), desc(listing.createdAt), desc(listing.id)];
    default:
      // Nearest first when a point was given — that is what "relevance" means
      // to somebody who just searched a location. Otherwise, newest.
      return near
        ? [sql`${distanceExpr(near)} asc nulls last`, desc(listing.publishedAt), asc(listing.id)]
        : [desc(listing.publishedAt), desc(listing.createdAt), desc(listing.id)];
  }
}

/**
 * One page of a public search, plus how many rows there were in total.
 *
 * Offset rather than a keyset cursor, and that is a deliberate reversal of what
 * was planned. A keyset scheme is the right answer for an unbounded feed; this
 * is a bounded result set that people read as "page 2 of 5" and whose summary
 * line already quotes a total. Offset keeps the total and the page numbers,
 * both of which a cursor gives up — and the keyset predicate for these
 * orderings would need three branches each to handle ASC/DESC with NULLS LAST,
 * which is a lot of surface to get subtly wrong for a result set measured in
 * hundreds.
 *
 * The duplicate-and-skip problem offset is usually accused of comes from ties,
 * not from offset: see orderFor, where every ordering now ends with the id.
 */
export async function searchPublicListingsPage(
  db: Db,
  query: PublicSearchQuery = {},
): Promise<{ rows: PublicListingSummary[]; total: number }> {
  const limit = Math.min(Math.max(query.limit ?? 24, 1), 100);
  const offset = Math.max(query.offset ?? 0, 0);
  const rows = await db
    .select(selection(query.near))
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .innerJoin(agency, eq(agency.id, listing.agencyId))
    .where(searchWhere(query))
    .orderBy(
      ...(query.auctionOnly && !query.sort
        ? [asc(listing.auctionDate), asc(listing.id)]
        : orderFor(query.sort, query.near)),
    )
    .limit(limit)
    .offset(offset);

  return {
    rows: rows.map((r) => toSummary(r, (r.agentNames as string[]) ?? [])),
    // count(*) over() is on every row and identical; no rows means no matches.
    total: Number((rows[0] as { totalCount?: number } | undefined)?.totalCount ?? 0),
  };
}

/** Every filter and place of a search, as one WHERE. Shared so the three views cannot drift apart. */
function searchWhere(query: PublicSearchQuery): SQL {
  const filters = baseFilters(query);
  const location = locationFilter(query);
  if (location) filters.push(location);
  return and(...filters)!;
}

/** ADR 0123, the Map view: a pin per geocoded match. More than a page, fewer than a city. */
export const MAP_PIN_LIMIT = 500;

export type PublicPin = {
  id: string;
  lat: number;
  lng: number;
  address: string;
  /** The listing's price fields, for `priceLabel` on the pin. */
  channel: ListingChannel;
  priceDisplay: string | null;
  priceFrom: number | null;
  priceTo: number | null;
  rentPw: number | null;
};

/**
 * The Map view (ADR 0123): the same search, as pins. One statement, no photos or agents.
 * `total` counts every match, geocoded or not, so the page can say "Showing 200 of 225".
 * Geocoded rows sort first, so the limit never spends itself on rows that cannot be drawn.
 */
export async function searchPublicPins(
  db: Db,
  query: PublicSearchQuery = {},
): Promise<{ pins: PublicPin[]; total: number }> {
  const rows = await db
    .select({
      id: listing.id,
      channel: listing.channel,
      priceDisplay: listing.priceDisplay,
      priceFrom: listing.priceFrom,
      priceTo: listing.priceTo,
      rentPw: listing.rentPw,
      unit: property.unit,
      streetNumber: property.streetNumber,
      street: property.street,
      suburb: property.suburb,
      state: property.state,
      postcode: property.postcode,
      latitude: property.latitude,
      longitude: property.longitude,
      totalCount: sql<number>`count(*) over()`,
    })
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .where(searchWhere(query))
    .orderBy(sql`(${property.latitude} is null or ${property.longitude} is null)`, ...orderFor(query.sort, query.near))
    .limit(MAP_PIN_LIMIT);

  const pins = rows.flatMap((r) => {
    const lat = num(r.latitude);
    const lng = num(r.longitude);
    if (lat === null || lng === null) return [];
    return [{
      id: r.id,
      lat,
      lng,
      address: formatAddress(r),
      channel: r.channel as ListingChannel,
      priceDisplay: r.priceDisplay,
      priceFrom: num(r.priceFrom),
      priceTo: num(r.priceTo),
      rentPw: num(r.rentPw),
    }];
  });
  return { pins, total: Number(rows[0]?.totalCount ?? 0) };
}

/** ADR 0123, the Inspections view: open times in one window. A day's worth, with room. */
const INSPECTION_ROWS = 200;

/** `inspectionId` is what /inspections/calendar's link names a session by. */
export type PublicOpenTime = { inspectionId: string; startsAt: Date; endsAt: Date; listing: PublicListingSummary };

/**
 * The Inspections view (ADR 0123): every open-for-inspection time in [from, to) for the listings this search
 * matches, earliest first. Private appointments and auctions are not open homes. One statement.
 */
export async function searchOpenInspections(
  db: Db,
  query: PublicSearchQuery,
  window: { from: Date; to: Date },
): Promise<PublicOpenTime[]> {
  const rows = await db
    .select({ ...selection(query.near), inspectionId: inspection.id, startsAt: inspection.startsAt, endsAt: inspection.endsAt })
    .from(inspection)
    .innerJoin(listing, eq(listing.id, inspection.listingId))
    .innerJoin(property, eq(property.id, listing.propertyId))
    .innerJoin(agency, eq(agency.id, listing.agencyId))
    .where(
      and(
        searchWhere(query),
        eq(inspection.kind, 'open'),
        gte(inspection.startsAt, window.from),
        lt(inspection.startsAt, window.to),
      ),
    )
    .orderBy(asc(inspection.startsAt), asc(listing.id))
    .limit(INSPECTION_ROWS);

  return rows.map((r) => ({
    inspectionId: r.inspectionId,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    listing: toSummary(r, (r.agentNames as string[]) ?? []),
  }));
}

/**
 * Public listing search. Live only, and never widened by a caller.
 *
 * Reads through the paged version rather than building its own statement, so
 * the two can never drift apart on a filter or an ordering.
 */
export async function searchPublicListings(
  db: Db,
  query: PublicSearchQuery = {},
): Promise<PublicListingSummary[]> {
  return (await searchPublicListingsPage(db, query)).rows;
}

/** One live listing for the public detail page. Drafts stay invisible. */
/**
 * The listing page's one read (DETAIL-PAGES-PLAN step 2): a live ad, or a sold one for its Sold look.
 * A suspended agency's ads stay hidden either way. One statement.
 */
export async function getListingPage(db: Db, id: string): Promise<ListingPageListing | null> {
  const [row] = await db
    .select(pageSelection())
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .innerJoin(agency, eq(agency.id, listing.agencyId))
    .where(and(eq(listing.id, id), sql`${listing.status} in ('live', 'sold')`, sql`${listing.agencyId} not in ${SUSPENDED_AGENCY_IDS}`))
    .limit(1);
  if (!row) return null;
  return toPage(row, (row.agentNames as string[]) ?? []);
}

export async function getPublicListing(db: Db, id: string): Promise<PublicListing | null> {
  const [row] = await db
    .select(detailSelection())
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .innerJoin(agency, eq(agency.id, listing.agencyId))
    .where(and(eq(listing.id, id), publicListing()))
    .limit(1);

  if (!row) return null;
  return toDetail(row, (row.agentNames as string[]) ?? []);
}

/**
 * The addresses of the public listings among these ids, in the order given; an id that is not public is dropped.
 * ADR 0109: the homes on the visitor's screen, which the browser names by id only. One read.
 */
export async function publicListingAddresses(db: Db, ids: readonly string[]): Promise<{ id: string; address: string }[]> {
  if (!ids.length) return [];
  const rows = await db
    .select({ id: listing.id, unit: property.unit, streetNumber: property.streetNumber, street: property.street, suburb: property.suburb, state: property.state, postcode: property.postcode })
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .where(and(inArray(listing.id, [...ids]), publicListing()));
  const byId = new Map(rows.map((r) => [r.id, formatAddress(r)]));
  return [...new Set(ids)].flatMap((id) => (byId.has(id) ? [{ id, address: byId.get(id)! }] : []));
}

/**
 * The search card's summary for these listings, in the order given; one that is not public is dropped. Property
 * Hub draws saved homes with the search's own cards (2026-12-21, the Lovable design). One read.
 */
export async function publicListingSummaries(db: Db, ids: readonly string[]): Promise<PublicListingSummary[]> {
  if (!ids.length) return [];
  const rows = await db
    .select(selection(undefined))
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .innerJoin(agency, eq(agency.id, listing.agencyId))
    .where(and(inArray(listing.id, [...ids]), publicListing()));
  const byId = new Map(rows.map((r) => [r.id, toSummary(r, (r.agentNames as string[]) ?? [])]));
  return [...new Set(ids)].flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
}

/** Suburbs that currently have something live, for the search box. */
export async function liveSuburbs(db: Db): Promise<string[]> {
  const rows = await db
    .selectDistinct({ suburb: property.suburb })
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .where(publicListing())
    .orderBy(property.suburb);
  return rows.map((r) => r.suburb);
}

/**
 * The live suburbs a typed word names exactly ("pakenham" → Pakenham, VIC), so /search can treat it as that
 * suburb rather than a keyword anywhere in Australia (2026-12-21). One per state: there is a Richmond in four.
 * Uses property_suburb_lower_idx.
 */
export async function liveSuburbsNamed(db: Db, name: string): Promise<{ suburb: string; state: string }[]> {
  const word = name.trim().toLowerCase();
  if (!word) return [];
  return db
    .selectDistinct({ suburb: property.suburb, state: property.state })
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .where(and(publicListing(), eq(sql`lower(${property.suburb})`, word)))
    .orderBy(property.state)
    .limit(8);
}

/**
 * Property types with something live in them, so the filter only ever offers
 * a choice that can return a result.
 */
export async function livePropertyTypes(db: Db): Promise<string[]> {
  const rows = await db
    .selectDistinct({ propertyType: adFacts.propertyType })
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .where(and(publicListing(), sql`${adFacts.propertyType} is not null`))
    .orderBy(adFacts.propertyType);
  return rows.map((r) => r.propertyType).filter((t): t is string => Boolean(t));
}

/**
 * The search sidebar's two suggestion panels (DETAIL-PAGES-PLAN step 4), for one suburb:
 * - popular: the listings saved most in the last 14 days (`shortlist`), ties by newest; a listing nobody saved is not "popular";
 * - cheapest: the lowest asking price (sale: price_from; rent: rent_pw). A listing with no price is left out, never guessed.
 * The search's own kind (channel, Build) applies. One statement each.
 */
export async function suburbPicks(
  db: Db,
  scope: { suburb: string; state?: string; channel?: ListingChannel; newBuild?: boolean },
  kind: 'popular' | 'cheapest',
  limit = 3,
): Promise<PublicListingSummary[]> {
  const saves = sql`(select count(*) from shortlist s where s.listing_id = ${listing.id} and s.created_at > now() - interval '14 days')`;
  const price = isRental(scope.channel) ? listing.rentPw : listing.priceFrom;
  const filters = [
    ...baseFilters({ channel: scope.channel ?? 'sale', newBuild: scope.newBuild }),
    eq(sql`lower(${property.suburb})`, scope.suburb.trim().toLowerCase()),
    ...(scope.state ? [eq(property.state, scope.state.trim().toUpperCase())] : []),
    kind === 'popular' ? sql`${saves} > 0` : sql`${price} is not null`,
  ];
  const rows = await db
    .select(selection(undefined))
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .innerJoin(agency, eq(agency.id, listing.agencyId))
    .where(and(...filters))
    .orderBy(...(kind === 'popular' ? [desc(saves), desc(listing.publishedAt)] : [asc(price), desc(listing.publishedAt)]), asc(listing.id))
    .limit(limit);
  return rows.map((r) => toSummary(r, (r.agentNames as string[]) ?? []));
}

export type DirectoryListing = PublicListingSummary & { soldPrice: number | null; soldDate: Date | null };
export type DirectoryKind = 'sold' | 'for_sale' | 'leased' | 'for_rent' | 'spotlight';

/**
 * An agency's or an agent's listings for their page (DETAIL-PAGES-PLAN step 6): sold or leased in the last 12 months
 * (newest sale first), on the market now (newest first), or the spotlight (for sale with an open home coming, soonest
 * first). A suspended agency's never. One statement.
 */
export async function directoryListings(
  db: Db,
  scope: { agencyId: string } | { agentUserId: string },
  kind: DirectoryKind,
  limit = 12,
): Promise<DirectoryListing[]> {
  const rental = sql`${listing.channel} in ('rent', 'leased')`;
  const sold12 = sql`${listing.status} = 'sold' and ${listing.soldDate} > now() - interval '12 months'`;
  const onMarket = sql`${listing.status} in ('live', 'under_offer')`;
  const kindFilter = {
    sold: sql`${sold12} and not ${rental}`,
    leased: sql`${sold12} and ${rental}`,
    for_sale: sql`${onMarket} and not ${rental}`,
    for_rent: sql`${onMarket} and ${rental}`,
    spotlight: sql`${listing.status} = 'live' and not ${rental} and exists (select 1 from inspection i where i.listing_id = ${listing.id} and i.kind = 'open' and i.starts_at > now())`,
  }[kind];
  const who = 'agencyId' in scope
    ? sql`${listing.agencyId} = ${scope.agencyId}`
    : sql`exists (select 1 from listing_agent la where la.listing_id = ${listing.id} and la.user_id = ${scope.agentUserId})`;
  const next = sql`(select min(i.starts_at) from inspection i where i.listing_id = ${listing.id} and i.kind = 'open' and i.starts_at > now())`;
  const order = kind === 'sold' || kind === 'leased' ? [desc(listing.soldDate)] : kind === 'spotlight' ? [asc(next)] : [desc(listing.publishedAt)];
  const rows = await db
    .select({ ...selection(undefined), soldPrice: listing.soldPrice, soldDate: listing.soldDate })
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .innerJoin(agency, eq(agency.id, listing.agencyId))
    .where(and(who, kindFilter, sql`${listing.agencyId} not in ${SUSPENDED_AGENCY_IDS}`))
    .orderBy(...order, asc(listing.id))
    .limit(Math.min(Math.max(limit, 1), 60));
  return rows.map((r) => ({ ...toSummary(r, (r.agentNames as string[]) ?? []), soldPrice: num(r.soldPrice), soldDate: dateOf(r.soldDate as Date | string | null) }));
}
