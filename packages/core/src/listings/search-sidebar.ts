import { and, eq, isNull, ne, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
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
  /** ADR 0123: the latest sales here, newest first, at most 5: the listing and its cover photo (null without one). */
  recentSold: SoldThumb[];
  /** The role the agency gave them in the console, as a job title (agentJobTitle); null when unset. */
  jobTitle: string | null;
  /** DETAIL-PAGES-PLAN step 5: the portrait, only when the agent's profile is public (uploaded key beats a pasted link). */
  photoKey: string | null;
  photoUrl: string | null;
  /** The agent page's address part: the profile's slug, or their user id when they have no profile. */
  profileSlug: string;
  agencyId: string;
  /** How many agents match in all, on every row (a window count in the same statement), for "1 – 30 of N". */
  total: number;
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
  recentSold: SoldThumb[];
  /** DETAIL-PAGES-PLAN step 5: the agency page's address part, and its first office's address when it has one. */
  slug: string;
  address: string | null;
  /** How many agencies match in all, on every row, as on PublicLocalAgent. */
  total: number;
};

/** Sales and leases count from the last 12 months; on the market counts what the public can see now. */
const ON_MARKET = sql`${listing.status} in ('live', 'under_offer')`;
const SOLD_RECENTLY = sql`${listing.status} = 'sold' and ${listing.soldDate} > now() - interval '12 months'`;
const IS_RENTAL = sql`${listing.channel} in ('rent', 'leased')`;

/** The same cover photo the search shows, per row, inside an aggregate: still one statement. */
const COVER = sql`(select m.storage_key from media m where m.listing_id = ${listing.id} and m.kind = 'photo'
  order by m.is_main desc, m.sort_order asc, m.created_at asc limit 1)`;
// '' for no photo: the driver hands a NULL array element back as the string "NULL" (seen on DEV), so none is sent.
export type SoldThumb = { id: string; photoKey: string | null };
/** "listing id|cover key" for the latest five sales: one aggregate, still this statement. */
const recentSold = (sold: SQL) =>
  sql<string[] | null>`(array_agg(${listing.id}::text || '|' || coalesce(${COVER}, '') order by ${listing.soldDate} desc) filter (where ${sold}))[1:5]`;
const salesOf = (pairs: string[] | null): SoldThumb[] =>
  (pairs ?? []).map((p) => {
    const at = p.indexOf('|');
    return { id: p.slice(0, at), photoKey: p.slice(at + 1) || null };
  });

/**
 * The console's Role (agent_profile.operational_role) as a public job title. There is no free-text job title field;
 * "custom" is an access template, not a title. shortcut: fixed labels; a job title field replaces this when it exists.
 */
const JOB_TITLES: Record<string, string> = { senior: 'Senior Sales Partner', principal: 'Licensed Principal', pm: 'Property Manager', cadet: 'Cadet / Associate' };
export const agentJobTitle = (role: string | null | undefined): string | null => (role ? (JOB_TITLES[role] ?? null) : null);
// A sale dated before its ad went up is left out, not counted as negative days (seen live: "-4").
const medianDays = (where: SQL) =>
  sql<string | null>`round((percentile_cont(0.5) within group (
    order by extract(epoch from ${listing.soldDate} - ${listing.publishedAt}) / 86400
  ) filter (where ${where} and ${listing.soldDate} >= ${listing.publishedAt}))::numeric)`;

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

/** Agents to list per page of a search. A directory page, not an export. */
export const AGENTS_PAGE = 30;
/** Pages a search may go to: deep offsets are a scraper, not a buyer. */
const MAX_PAGE = 20;
const offsetOf = (page: number | undefined) => Math.min(Math.max(Math.trunc(page ?? 0), 0), MAX_PAGE) * AGENTS_PAGE;

/**
 * The Filters of `/agents` (2026-12-25), straight from the URL: anything malformed is dropped, not an error.
 * Language and specialty are free text on the profile, so they match as a contained word; the rating is the card's
 * own figure (site-reviews `ratings`: visible reviews, averaged, one decimal).
 */
const filterText = z.string().trim().max(40).transform((s) => s || undefined).optional().catch(undefined);
export const agentFiltersSchema = z.object({
  language: filterText,
  specialty: filterText,
  minRating: z.coerce.number().min(1).max(5).optional().catch(undefined),
});
export type AgentFilters = z.infer<typeof agentFiltersSchema>;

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
  scope: {
    places?: { suburb: string; state?: string; postcode?: string }[];
    name?: string;
    /** 0-based. */
    page?: number;
    filters?: AgentFilters;
  },
): Promise<PublicLocalAgent[]> {
  const places = (scope.places ?? []).slice(0, 10);
  const name = scope.name?.trim().slice(0, 80);
  if (!places.length && !name) return [];
  const filters = agentFiltersSchema.parse(scope.filters ?? {});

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
  // Only a public profile is searched: the agent page shows languages and specialties only then, so a filter on a
  // private one would let anyone find out what it says.
  if (filters.language) {
    where.push(sql`exists (select 1 from agent_profile ap, unnest(ap.languages) as l(v)
      where ap.user_id = ${listingAgent.userId} and ap.public and lower(l.v) like ${likeOf(filters.language)})`);
  }
  if (filters.specialty) {
    where.push(sql`exists (select 1 from agent_profile ap, unnest(ap.specialties) as s(v)
      where ap.user_id = ${listingAgent.userId} and ap.public and lower(s.v) like ${likeOf(filters.specialty)})`);
  }
  if (filters.minRating) {
    where.push(sql`(select round(avg(r.stars)::numeric, 1) from review r
      where r.agent_user_id = ${listingAgent.userId} and r.hidden_at is null) >= ${filters.minRating}`);
  }

  const forSale = sql<string>`count(distinct ${listing.id}) filter (where ${listing.status} in ('live', 'under_offer'))`;
  // The card says "as lead agent" (2026-12-25): the searched suburbs' sales and their medians count only the sales
  // this agent led, not ones they co-listed. "All suburbs" and the sold tiles still take every sale they were on.
  const soldAsLead = sql`${listing.status} = 'sold' and ${listingAgent.role} = 'lead'`;
  const sold = sql<string>`count(distinct ${listing.id}) filter (where ${soldAsLead})`;

  const rows = await db
    .select({
      userId: listingAgent.userId,
      name: sql<string>`max(${listingAgent.snapshotName})`,
      agencyName: sql<string>`max(${agency.name})`,
      forSale,
      sold,
      medianDays: medianDays(soldAsLead),
      medianPrice: sql<string | null>`round((percentile_cont(0.5) within group (order by ${listing.soldPrice})
        filter (where ${soldAsLead} and ${listing.soldPrice} is not null))::numeric)`,
      // Correlated on the grouped agent: their sales anywhere, still this one statement.
      soldEverywhere: sql<string>`(select count(distinct l2.id) from listing_agent la2
        join listing l2 on l2.id = la2.listing_id
        where la2.user_id = ${listingAgent.userId} and l2.status = 'sold' and l2.sold_date > now() - interval '12 months')`,
      agencyColor: sql<string | null>`max(${agency.brandColor})`,
      photos: recentSold(sql`${listing.status} = 'sold'`),
      agencyId: sql<string>`(array_agg(${agency.id}::text))[1]`,
      // The profile, still this statement: one row per agent at most (agent_profile.user_id is unique).
      photoKey: sql<string | null>`(select ap.photo_key from agent_profile ap where ap.user_id = ${listingAgent.userId} and ap.public)`,
      photoUrl: sql<string | null>`(select ap.photo_url from agent_profile ap where ap.user_id = ${listingAgent.userId} and ap.public)`,
      // Every agent here has a page: their profile's slug, or their id without one (agentPage takes both). `public`
      // only gates the photo and bio there, as on the agency's team list.
      profileSlug: sql<string>`coalesce((select ap.slug from agent_profile ap where ap.user_id = ${listingAgent.userId}), ${listingAgent.userId}::text)`,
      role: sql<string | null>`(select ap.operational_role from agent_profile ap where ap.user_id = ${listingAgent.userId})`,
      total: sql<string>`count(*) over ()`,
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
    .orderBy(sql`${sold} desc, ${forSale} desc, max(${listingAgent.snapshotName}) asc, ${listingAgent.userId} asc`)
    .limit(AGENTS_PAGE)
    .offset(offsetOf(scope.page));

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
    recentSold: salesOf(r.photos),
    jobTitle: agentJobTitle(r.role),
    photoKey: r.photoKey ?? null,
    photoUrl: r.photoKey ? null : (r.photoUrl ?? null),
    profileSlug: r.profileSlug,
    agencyId: r.agencyId,
    total: int(r.total),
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
  scope: { places?: { suburb: string; state?: string; postcode?: string }[]; name?: string; /** 0-based. */ page?: number },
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
      photos: recentSold(soldHere),
      slug: agency.slug,
      address: sql<string | null>`(select o.address from office o where o.agency_id = ${agency.id} and o.address is not null order by o.created_at, o.id limit 1)`,
      total: sql<string>`count(*) over ()`,
    })
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .innerJoin(agency, eq(agency.id, listing.agencyId))
    .where(and(...where))
    .groupBy(agency.id)
    .orderBy(sql`${sold} desc, count(*) desc, ${agency.name} asc, ${agency.id} asc`)
    .limit(AGENTS_PAGE)
    .offset(offsetOf(scope.page));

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
    recentSold: salesOf(r.photos),
    slug: r.slug,
    address: r.address ?? null,
    total: int(r.total),
  }));
}
