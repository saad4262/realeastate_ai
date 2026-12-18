import { and, eq, isNull, ne, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { agency, listing, listingAgent, membership, property, type Db } from '@repo/db';
import type { Near } from '../geo/place-schema';
import type { ListingChannel } from './listing-schema';
import { PROPERTY_GEOM, publicListing } from './search-listings';

/**
 * The two panels beside a results page, and nothing else.
 *
 * A portal's sidebar is mostly market data — medians, days on market, rental
 * yield, twelve-month trends. This platform has no market data source, and a
 * plausible-looking median is exactly the invented number non-negotiable #4
 * exists to forbid. So the sidebar is built from the only two things this
 * database can actually answer: who is selling in this suburb, and where else
 * has something for sale nearby.
 *
 * Both are aggregates over live listings. Each is ONE query — a per-suburb or
 * per-agent follow-up would be an N+1 on a page that already runs a search,
 * and query-count.test.ts holds both to one.
 */

/** Both panels are small on purpose: a sidebar, not a second results list. */
const DEFAULT_LIMIT = 4;

/**
 * count(*) comes back as a string.
 *
 * Postgres counts in bigint, which node-postgres hands over as text because a
 * bigint does not fit a JS number safely. The type says `number` and the value
 * is `"3"`, so `total + 1` is `"31"` — the first shape of the boundary bug
 * ARCHITECTURE.md § 6 names. Converted here, where the lie is created.
 */
const int = (v: string | number): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** numeric comes back as a string too, and a null distance must stay null. */
const dec = (v: string | number | null): number | null => {
  if (v === null) return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

export type PublicSuburbAgent = {
  userId: string;
  name: string;
  agencyName: string;
  /** Live listings this agent is on, in this suburb. A real count, not a rank. */
  listingCount: number;
};

export type PublicNearbySuburb = {
  suburb: string;
  state: string;
  postcode: string;
  listingCount: number;
  /**
   * Kilometres from the searched centre to the closest listing in that suburb.
   * Null when the search had no centre, or when nothing there is geocoded.
   */
  distanceKm: number | null;
};

type Scope = {
  suburb?: string;
  state?: string;
  channel?: ListingChannel;
  limit?: number;
};

/** Live only, and the same channel the visitor is browsing. */
function scopeFilters(scope: Scope): SQL[] {
  const filters: SQL[] = [publicListing()];
  if (scope.channel) filters.push(eq(listing.channel, scope.channel));
  if (scope.state) filters.push(sql`lower(${property.state}) = lower(${scope.state})`);
  return filters;
}

/**
 * The agents with the most live listings in a suburb.
 *
 * Grouped by `user_id` rather than by the snapshot name. listing_agent
 * snapshots a name per listing on purpose — the ad keeps showing who to call
 * after that person changes their number or leaves — so an agent who was
 * "Dan Vance" on one listing and "Daniel Vance" on the next would otherwise
 * appear twice with half their count each. `max()` picks one spelling; the
 * count is over distinct listings either way.
 */
export async function topSuburbAgents(
  db: Db,
  scope: Scope & { suburb: string },
): Promise<PublicSuburbAgent[]> {
  const listings = sql<string>`count(distinct ${listing.id})`;

  const rows = await db
    .select({
      userId: listingAgent.userId,
      name: sql<string>`max(${listingAgent.snapshotName})`,
      agencyName: sql<string>`max(${agency.name})`,
      listingCount: listings,
    })
    .from(listingAgent)
    .innerJoin(listing, eq(listing.id, listingAgent.listingId))
    .innerJoin(property, eq(property.id, listing.propertyId))
    .innerJoin(agency, eq(agency.id, listing.agencyId))
    .where(
      and(
        ...scopeFilters(scope),
        sql`lower(${property.suburb}) = lower(${scope.suburb})`,
      ),
    )
    .groupBy(listingAgent.userId)
    .orderBy(sql`${listings} desc, max(${listingAgent.snapshotName}) asc`)
    .limit(scope.limit ?? DEFAULT_LIMIT);

  return rows.map((r) => ({
    userId: r.userId,
    name: r.name,
    agencyName: r.agencyName,
    listingCount: int(r.listingCount),
  }));
}

/**
 * Other suburbs worth a look, ordered by how close they actually are.
 *
 * With a centre, distance is `min(ST_Distance(...))` over that suburb's
 * geocoded listings — the closest one, because "Officer is 5 km away" should
 * mean its nearest property, not the average of a suburb's spread. geom is
 * GiST-indexed (migration 0006), and this is an aggregate over rows the search
 * scope has already narrowed.
 *
 * Without a centre there is nothing to measure from, so the order falls back to
 * how much is listed — which is the useful answer to "where else should I
 * look" when the visitor has not named a place.
 *
 * A suburb that spans two postcodes appears once per postcode. That is what the
 * data says, and collapsing it would mean picking a postcode to show.
 */
export async function nearbySuburbs(
  db: Db,
  scope: Scope & {
    near?: Near;
    /** ADR 0099: the suburbs already in the search; a suggestion is somewhere else. */
    exclude?: string[];
  } = {},
): Promise<PublicNearbySuburb[]> {
  const listings = sql<string>`count(distinct ${listing.id})`;

  const distance = scope.near
    ? sql<string | null>`round((min(ST_Distance(
        ${PROPERTY_GEOM},
        ST_SetSRID(ST_MakePoint(${scope.near.lng}, ${scope.near.lat}), 4326)::geography
      )) / 1000)::numeric, 1)`
    : sql<string | null>`null::numeric`;

  const filters = scopeFilters(scope);
  // The suburb the visitor is already looking at is not a suggestion.
  if (scope.suburb) {
    filters.push(sql`lower(${property.suburb}) <> lower(${scope.suburb})`);
  }
  const exclude = (scope.exclude ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (exclude.length) filters.push(notInArray(sql`lower(${property.suburb})`, exclude));

  const rows = await db
    .select({
      suburb: property.suburb,
      state: property.state,
      postcode: property.postcode,
      listingCount: listings,
      distanceKm: distance,
    })
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .where(and(...filters))
    .groupBy(property.suburb, property.state, property.postcode)
    .orderBy(
      // `nulls last` matters: a suburb whose listings have never been geocoded
      // has no distance, and Postgres sorts nulls first ascending by default —
      // which would put the one suburb we cannot place at the top of a list
      // whose whole claim is that it is sorted by distance.
      scope.near
        ? sql`min(ST_Distance(${PROPERTY_GEOM}, ST_SetSRID(ST_MakePoint(${scope.near.lng}, ${scope.near.lat}), 4326)::geography)) asc nulls last`
        : sql`${listings} desc, ${property.suburb} asc`,
    )
    .limit(scope.limit ?? DEFAULT_LIMIT + 2);

  return rows.map((r) => ({
    suburb: r.suburb,
    state: r.state,
    postcode: r.postcode,
    listingCount: int(r.listingCount),
    distanceKm: dec(r.distanceKm),
  }));
}

/** A row of the public Find agents page (ADR 0099). Counts only, never a score. */
export type PublicLocalAgent = {
  userId: string;
  name: string;
  agencyName: string;
  forSale: number;
  soldLastYear: number;
  /** Median days from published to sold, over the last 12 months' sales; null with none. */
  medianDaysOnMarket: number | null;
  /** ADR 0123: median recorded sale price of those sales, from SQL; null with none priced. */
  medianSoldPrice: number | null;
  /** ADR 0123: sales in the last 12 months in every suburb, not only the searched ones. */
  soldEverywhere: number;
  /** ADR 0123: the agency's strip colour, as typed. */
  agencyColor: string | null;
  /** ADR 0123: cover photo keys of the latest sales here, newest first, at most 5; null where a sale has no photo. */
  recentSoldPhotos: (string | null)[];
};

/** A row of the Agency tab of `/agents` (ADR 0123). Counts and medians from SQL, never a score. */
export type PublicLocalAgency = {
  agencyId: string;
  name: string;
  color: string | null;
  logoUrl: string | null;
  forSale: number;
  soldLastYear: number;
  soldMedianDays: number | null;
  forRent: number;
  /** A rental marked sold is a lease (the listing lifecycle has one end state). */
  leasedLastYear: number;
  leasedMedianDays: number | null;
  recentSoldPhotos: (string | null)[];
};

/** Sales and leases count from the last 12 months; on the market counts what the public can see now. */
const ON_MARKET = sql`${listing.status} in ('live', 'under_offer')`;
const SOLD_RECENTLY = sql`${listing.status} = 'sold' and ${listing.soldDate} > now() - interval '12 months'`;
const IS_RENTAL = sql`${listing.channel} in ('rent', 'leased')`;

/** The same cover photo the search shows, per row, inside an aggregate: still one statement. */
const COVER = sql`(select m.storage_key from media m where m.listing_id = ${listing.id} and m.kind = 'photo'
  order by m.is_main desc, m.sort_order asc, m.created_at asc limit 1)`;
// '' for no photo: the driver hands a NULL array element back as the string "NULL" (seen on DEV), so none is sent.
const recentSoldPhotos = (sold: SQL) =>
  sql<string[] | null>`(array_agg(coalesce(${COVER}, '') order by ${listing.soldDate} desc) filter (where ${sold}))[1:5]`;
const photosOf = (keys: string[] | null) => (keys ?? []).map((k) => k || null);
const medianDays = (where: SQL) =>
  sql<string | null>`round((percentile_cont(0.5) within group (
    order by extract(epoch from ${listing.soldDate} - ${listing.publishedAt}) / 86400
  ) filter (where ${where} and ${listing.publishedAt} is not null))::numeric)`;

/** These suburbs, matched by name (and state/postcode when given). */
function placesMatch(places: { suburb: string; state?: string; postcode?: string }[]): SQL {
  return or(
    ...places.map((p) =>
      and(
        sql`lower(${property.suburb}) = ${p.suburb.trim().toLowerCase()}`,
        p.state ? sql`upper(${property.state}) = ${p.state.trim().toUpperCase()}` : undefined,
        p.postcode ? eq(property.postcode, p.postcode.trim()) : undefined,
      ),
    ),
  )!;
}

/** A typed % or _ is a character, not a wildcard. */
const likeOf = (name: string) => `%${name.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Agents to list per search. A directory page, not an export. */
const AGENTS_PAGE = 30;

/**
 * Agents selling in these suburbs, or matching a name, for `/agents`.
 *
 * Who appears: the agent named on a listing the public can see there now
 * (live, under offer) or that sold there in the last 12 months — and only
 * while they are still an active, not-removed member of that listing's agency,
 * and the agency is not suspended. Someone who left, or was removed, is not
 * advertised on their old sales. Names come from `listing_agent`'s snapshot,
 * the name already printed on those public listings. One statement.
 */
export async function findLocalAgents(
  db: Db,
  scope: { places?: { suburb: string; state?: string; postcode?: string }[]; name?: string },
): Promise<PublicLocalAgent[]> {
  const places = (scope.places ?? []).slice(0, 10);
  const name = scope.name?.trim().slice(0, 80);
  if (!places.length && !name) return [];

  const where: SQL[] = [
    eq(membership.status, 'active'),
    isNull(membership.removedAt),
    ne(agency.status, 'suspended'),
    or(
      sql`${listing.status} in ('live', 'under_offer')`,
      sql`${listing.status} = 'sold' and ${listing.soldDate} > now() - interval '12 months'`,
    )!,
  ];
  if (places.length) where.push(placesMatch(places));
  if (name) {
    const like = likeOf(name);
    where.push(
      or(
        sql`lower(${listingAgent.snapshotName}) like ${like}`,
        sql`lower(${agency.name}) like ${like}`,
      )!,
    );
  }

  const forSale = sql<string>`count(distinct ${listing.id}) filter (where ${listing.status} in ('live', 'under_offer'))`;
  const sold = sql<string>`count(distinct ${listing.id}) filter (where ${listing.status} = 'sold')`;

  const rows = await db
    .select({
      userId: listingAgent.userId,
      name: sql<string>`max(${listingAgent.snapshotName})`,
      agencyName: sql<string>`max(${agency.name})`,
      forSale,
      sold,
      medianDays: medianDays(sql`${listing.status} = 'sold'`),
      medianPrice: sql<string | null>`round((percentile_cont(0.5) within group (order by ${listing.soldPrice})
        filter (where ${listing.status} = 'sold' and ${listing.soldPrice} is not null))::numeric)`,
      // Correlated on the grouped agent: their sales anywhere, still this one statement.
      soldEverywhere: sql<string>`(select count(distinct l2.id) from listing_agent la2
        join listing l2 on l2.id = la2.listing_id
        where la2.user_id = ${listingAgent.userId} and l2.status = 'sold' and l2.sold_date > now() - interval '12 months')`,
      agencyColor: sql<string | null>`max(${agency.brandColor})`,
      photos: recentSoldPhotos(sql`${listing.status} = 'sold'`),
    })
    .from(listingAgent)
    .innerJoin(listing, eq(listing.id, listingAgent.listingId))
    .innerJoin(property, eq(property.id, listing.propertyId))
    .innerJoin(agency, eq(agency.id, listing.agencyId))
    .innerJoin(
      membership,
      and(eq(membership.userId, listingAgent.userId), eq(membership.agencyId, listing.agencyId)),
    )
    .where(and(...where))
    .groupBy(listingAgent.userId)
    .orderBy(sql`${sold} desc, ${forSale} desc, max(${listingAgent.snapshotName}) asc`)
    .limit(AGENTS_PAGE);

  return rows.map((r) => ({
    userId: r.userId,
    name: r.name,
    agencyName: r.agencyName,
    forSale: int(r.forSale),
    soldLastYear: int(r.sold),
    medianDaysOnMarket: r.medianDays === null ? null : int(r.medianDays),
    medianSoldPrice: r.medianPrice === null ? null : int(r.medianPrice),
    soldEverywhere: int(r.soldEverywhere),
    agencyColor: r.agencyColor ?? null,
    recentSoldPhotos: photosOf(r.photos),
  }));
}

/**
 * Agencies selling in these suburbs, or matching a name, for the Agency tab of `/agents` (ADR 0123).
 *
 * Same rows as findLocalAgents (public now, or sold or leased in the last 12 months), grouped by agency, minus the
 * membership join: an agency is answerable for its own listings whoever listed them. One statement.
 */
export async function findLocalAgencies(
  db: Db,
  scope: { places?: { suburb: string; state?: string; postcode?: string }[]; name?: string },
): Promise<PublicLocalAgency[]> {
  const places = (scope.places ?? []).slice(0, 10);
  const name = scope.name?.trim().slice(0, 80);
  if (!places.length && !name) return [];

  const where: SQL[] = [ne(agency.status, 'suspended'), or(ON_MARKET, SOLD_RECENTLY)!];
  if (places.length) where.push(placesMatch(places));
  if (name) where.push(sql`lower(${agency.name}) like ${likeOf(name)}`);

  const sale = sql`not (${IS_RENTAL})`;
  const soldHere = sql`${listing.status} = 'sold' and ${sale}`;
  const leasedHere = sql`${listing.status} = 'sold' and ${IS_RENTAL}`;
  const count = (w: SQL) => sql<string>`count(*) filter (where ${w})`;
  const sold = count(soldHere);

  const rows = await db
    .select({
      agencyId: agency.id,
      name: agency.name,
      color: agency.brandColor,
      logoUrl: agency.logoUrl,
      forSale: count(sql`${ON_MARKET} and ${sale}`),
      sold,
      soldDays: medianDays(soldHere),
      forRent: count(sql`${ON_MARKET} and ${IS_RENTAL}`),
      leased: count(leasedHere),
      leasedDays: medianDays(leasedHere),
      photos: recentSoldPhotos(soldHere),
    })
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .innerJoin(agency, eq(agency.id, listing.agencyId))
    .where(and(...where))
    .groupBy(agency.id)
    .orderBy(sql`${sold} desc, count(*) desc, ${agency.name} asc, ${agency.id} asc`)
    .limit(AGENTS_PAGE);

  return rows.map((r) => ({
    agencyId: r.agencyId,
    name: r.name,
    color: r.color,
    logoUrl: r.logoUrl,
    forSale: int(r.forSale),
    soldLastYear: int(r.sold),
    soldMedianDays: r.soldDays === null ? null : int(r.soldDays),
    forRent: int(r.forRent),
    leasedLastYear: int(r.leased),
    leasedMedianDays: r.leasedDays === null ? null : int(r.leasedDays),
    recentSoldPhotos: photosOf(r.photos),
  }));
}
