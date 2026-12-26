import { and, asc, desc, eq, gte, inArray, isNotNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { agency, listing, property, type Db } from '@repo/db';
import { formatAddress, MAX_SEARCH_PLACES } from './listing-schema';
import type { Near } from '../geo/place-schema';
import { adFacts } from './facts';

/**
 * What has recently SOLD in an area.
 *
 * Deliberately its own read rather than a flag on `searchPublicListings`. That
 * function is the single place that decides what the public may see of the
 * LIVE market, and `PUBLIC_STATUS` is the constant that decides it — widening
 * it with a parameter would put "show me sold ones" one argument away from
 * every caller, including the alerts scheduler and the email digests. The two
 * questions are different questions, so they are different statements.
 *
 * ## What it may return, and why that is not a leak
 *
 * `status = 'sold'` only. That status is in `HISTORIC_STATUSES` — the list that
 * decides what a member of the public was ever allowed to see — so every row
 * here is an ad that was public while it ran, with a price the agency entered
 * and published. Drafts, pending and withdrawn are all excluded by the same
 * rule that keeps them off the property timeline.
 *
 * `sold_price is not null` as well: a sold row with no figure tells a visitor
 * nothing and cannot be ranked. `pnpm smoke` refuses to find such a row, so in
 * practice this filter removes nothing — it is here so this read does not
 * depend on that check still existing.
 */
export type RecentSale = {
  listingId: string;
  /** The property, so a caller can link to its page when it has one. */
  propertyId: string;
  address: string;
  suburb: string;
  state: string;
  postcode: string;
  soldPrice: number;
  soldDate: Date;
  agencyName: string;
  /** The agency's own colour for the card's banner (free text; the card only uses a #rrggbb). */
  agencyColor: string | null;
  /** The lead agent (lowest display_order), and their face when the profile is public. */
  agentName: string | null;
  agentPhotoKey: string | null;
  agentPhotoUrl: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  carSpaces: number | null;
  propertyType: string | null;
  /** How many sales matched before LIMIT. Same on every row. */
  total: number;
  /** The lowest and highest price of all of those, not of this page. Same on every row. */
  lowest: number;
  highest: number;
  /** Straight-line kilometres from the searched point, when one was given. */
  distanceKm: number | null;
  /**
   * The pin, so a sale can go on the same map a live result does.
   *
   * Null when the address was never geocoded — it is simply not placeable, and
   * the map counts those rather than dropping them silently.
   */
  latitude: number | null;
  longitude: number | null;
  /** The cover photo's storage KEY. A key, not a URL — `mediaUrl` makes those. */
  mainPhotoKey: string | null;
  /** Up to ten photo keys, cover first, for /sold's carousel (same order as mainPhotoKey). */
  photoKeys: string[];
  /** What the ad said before it sold, when it said anything. */
  priceDisplay: string | null;
  /**
   * Whether this address is back on the market.
   *
   * A sale is history; the property it happened to may have been re-listed
   * since. A caller offering a link to /property/[id] has to know, because that
   * page refuses to exist while anything at the address is live or under offer
   * — and a link that 404s is worse than no link.
   */
  onMarketNow: boolean;
  /**
   * The live ad at this address now, when there is one.
   *
   * Narrower than `onMarketNow`: an `under_offer` listing is on the market but
   * has no public page. When this is set the sale's history lives on that
   * listing's page, which carries it — see `saleHistoryPath`.
   */
  liveListingId: string | null;
};

export { saleHistoryPath } from './format';

export type RecentSalesQuery = {
  suburb?: string;
  state?: string;
  near?: Near;
  /**
   * Several suburbs (ADR 0099), as on /search: sales in ANY of them, each with
   * a `near` also taking its circle. ORed with `suburb`/`near` above.
   */
  places?: { suburb: string; state?: string; postcode?: string; near?: Near }[];
  /** Only sales on or after this date. */
  since?: Date;
  /** At least this many, as on /search. */
  bedrooms?: number;
  bathrooms?: number;
  carSpaces?: number;
  propertyType?: string;
  /** Any of several types, from the Filters panel (ADR 0099). */
  propertyTypes?: string[];
  /** The recorded sale price, inclusive. Unlike an asking range it is one exact figure. */
  priceFrom?: number;
  priceTo?: number;
  /**
   * `newest` (the default) is by sale date. `nearest` needs `near` and falls
   * back to `newest` without one — a distance from nowhere orders nothing.
   */
  sort?: RecentSalesSort;
  limit?: number;
  offset?: number;
  /**
   * ADR 0138, for /sold: one card per address, its latest sale, and none while the address is on the market again.
   * The guide's comparables leave it off and see every sale.
   */
  latestPerAddress?: boolean;
};

export type RecentSalesSort = 'newest' | 'price_asc' | 'price_desc' | 'nearest';

/** A page of sales, with the total for the pager. */
export type RecentSalesPage = {
  rows: RecentSale[];
  total: number;
  /** Over every sale that matched, not only this page. Null with none; absent on a page cached before it existed. */
  prices?: { lowest: number; highest: number } | null;
};

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 48;

function orderFor(sort: RecentSalesSort | undefined, centre: SQL | null): SQL[] {
  switch (sort) {
    case 'price_asc':
      return [asc(listing.soldPrice), desc(listing.soldDate)];
    case 'price_desc':
      return [desc(listing.soldPrice), desc(listing.soldDate)];
    case 'nearest':
      if (centre) {
        return [
          sql`ST_Distance(${sql.raw('property.geom')}, ${centre}) asc nulls last`,
          desc(listing.soldDate),
        ];
      }
      return [desc(listing.soldDate)];
    default:
      return [desc(listing.soldDate)];
  }
}

/** numeric and decimal arrive from the driver as strings. Never NaN. */
const num = (v: string | number | null | undefined): number | null => {
  if (v === null || v === undefined) return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

export async function recentSales(db: Db, query: RecentSalesQuery): Promise<RecentSale[]> {
  const centre = query.near
    ? sql`ST_SetSRID(ST_MakePoint(${query.near.lng}, ${query.near.lat}), 4326)::geography`
    : null;

  const filters: SQL[] = [
    eq(listing.status, 'sold'),
    isNotNull(listing.soldPrice),
    isNotNull(listing.soldDate),
  ];

  /**
   * The suburb itself, OR the circle around it — the union /search draws.
   *
   * ANDing the two meant "within 30 km of Pakenham" could only ever return
   * Pakenham: the radius narrowed the suburb instead of widening it, and a
   * neighbour 5 km away never appeared. State belongs to the suburb half; the
   * circle is already exact.
   */
  const inSuburb = query.suburb
    ? and(
        sql`lower(${property.suburb}) = lower(${query.suburb})`,
        query.state ? sql`upper(${property.state}) = upper(${query.state})` : undefined,
      )
    : query.state
      ? sql`upper(${property.state}) = upper(${query.state})`
      : undefined;
  if (query.since) filters.push(gte(listing.soldDate, query.since));
  if (query.latestPerAddress) {
    // Newest by sold_date then id, the order HISTORY_ORDER gives a sale, so the card is the sale the page and the offer use.
    filters.push(sql`not exists (
      select 1 from listing later
      where later.property_id = ${listing.propertyId} and later.status = 'sold'
        and later.sold_price is not null and later.sold_date is not null
        and (later.sold_date, later.id) > (${listing.soldDate}, ${listing.id})
    )`);
    filters.push(sql`not exists (
      select 1 from listing relisted
      where relisted.property_id = ${listing.propertyId} and relisted.status in ('live', 'under_offer')
    )`);
  }
  if (query.bedrooms !== undefined) filters.push(sql`${adFacts.bedrooms} >= ${query.bedrooms}`);
  if (query.bathrooms !== undefined) filters.push(gte(adFacts.bathrooms, String(query.bathrooms)));
  if (query.carSpaces !== undefined) filters.push(gte(adFacts.carSpaces, query.carSpaces));
  if (query.propertyType) {
    filters.push(sql`lower(${adFacts.propertyType}) = lower(${query.propertyType})`);
  }
  const types = (query.propertyTypes ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (types.length) filters.push(inArray(sql`lower(coalesce(${adFacts.propertyType}, ''))`, types));
  if (query.priceFrom !== undefined) filters.push(gte(listing.soldPrice, String(query.priceFrom)));
  if (query.priceTo !== undefined) filters.push(lte(listing.soldPrice, String(query.priceTo)));
  // geom is the generated geography column, GiST-indexed (migration 0006).
  // A property with no pin cannot be placed and is near nothing, so it drops
  // out of the circle rather than appearing at distance zero.
  const circle = (near: Near) =>
    sql`ST_DWithin(${sql.raw('property.geom')}, ST_SetSRID(ST_MakePoint(${near.lng}, ${near.lat}), 4326)::geography, ${near.radiusKm * 1000})`;
  const here: SQL | undefined = centre
    ? inSuburb
      ? (or(inSuburb, circle(query.near!)) as SQL)
      : circle(query.near!)
    : inSuburb;
  const there = (query.places ?? []).slice(0, MAX_SEARCH_PLACES).map((p) => {
    const byName = and(
      sql`lower(${property.suburb}) = lower(${p.suburb})`,
      p.state ? sql`upper(${property.state}) = upper(${p.state})` : undefined,
      p.postcode ? sql`${property.postcode} = ${p.postcode}` : undefined,
    ) as SQL;
    return p.near ? (or(byName, circle(p.near)) as SQL) : byName;
  });
  const where = [here, ...there].filter((w): w is SQL => w !== undefined);
  if (where.length) filters.push(where.length === 1 ? where[0]! : (or(...where) as SQL));

  const limit = Math.min(Math.max(query.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);

  const rows = await db
    .select({
      listingId: listing.id,
      propertyId: listing.propertyId,
      unit: property.unit,
      streetNumber: property.streetNumber,
      street: property.street,
      suburb: property.suburb,
      state: property.state,
      postcode: property.postcode,
      soldPrice: listing.soldPrice,
      soldDate: listing.soldDate,
      agencyName: agency.name,
      agencyColor: agency.brandColor,
      // The lead agent and their face, inline as on the search card: still one statement (query-count.test.ts).
      // ADR 0138: a past sale's agent by name when they have no account here (no listing_agent row, so no face).
      agentName: sql<string | null>`coalesce(${listing.soldByName}, (
        select la.snapshot_name from listing_agent la
        where la.listing_id = ${listing.id} order by la.display_order limit 1
      ))`,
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
      bedrooms: adFacts.bedrooms,
      bathrooms: adFacts.bathrooms,
      carSpaces: adFacts.carSpaces,
      propertyType: adFacts.propertyType,
      latitude: property.latitude,
      longitude: property.longitude,
      priceDisplay: listing.priceDisplay,
      mainPhotoKey: sql<string | null>`(
        select m.storage_key from media m
        where m.listing_id = ${listing.id} and m.kind = 'photo'
        order by m.is_main desc, m.sort_order asc, m.created_at asc
        limit 1
      )`,
      photoKeys: sql<string[]>`array(
        select m.storage_key from media m
        where m.listing_id = ${listing.id} and m.kind = 'photo'
        order by m.is_main desc, m.sort_order asc, m.created_at asc
        limit 10
      )`,
      /** Counted by the same statement, so a paged browse still costs one query. */
      totalCount: sql<number>`count(*) over()`,
      lowest: sql<string>`min(${listing.soldPrice}) over()`,
      highest: sql<string>`max(${listing.soldPrice}) over()`,
      distanceKm: centre
        ? sql<string | null>`ST_Distance(${sql.raw('property.geom')}, ${centre}) / 1000`
        : sql<string | null>`null`,
      /**
       * Is this address live again right now?
       *
       * An inline EXISTS rather than a second query per row — that would be an
       * N+1 that grows with the number of sales shown, and query-count.test.ts
       * holds this read to one statement.
       */
      onMarketNow: sql<boolean>`exists (
        select 1 from listing relisted
        where relisted.property_id = ${listing.propertyId}
          and relisted.status in ('live', 'under_offer')
      )`,
      /** Same statement, same reason. At most one live ad per address. */
      liveListingId: sql<string | null>`(
        select live.id from listing live
        where live.property_id = ${listing.propertyId}
          and live.status = 'live'
        order by live.published_at desc nulls last
        limit 1
      )`,
    })
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .innerJoin(agency, eq(agency.id, listing.agencyId))
    .where(and(...filters))
    // Newest sale first unless asked otherwise. `id` breaks every tie so
    // paging and repeat calls are stable.
    .orderBy(...orderFor(query.sort, centre), desc(listing.id))
    .limit(limit)
    .offset(Math.max(query.offset ?? 0, 0));

  return rows.map((r) => ({
    listingId: r.listingId,
    propertyId: r.propertyId,
    address: formatAddress(r),
    suburb: r.suburb,
    state: r.state,
    postcode: r.postcode,
    // numeric arrives from the driver as a string; the filters above guarantee
    // neither of these is null.
    soldPrice: Number(r.soldPrice),
    soldDate: r.soldDate as Date,
    agencyName: r.agencyName,
    agencyColor: r.agencyColor ?? null,
    agentName: r.agentName ?? null,
    agentPhotoKey: r.agentPhotoKey ?? null,
    agentPhotoUrl: r.agentPhotoUrl ?? null,
    bedrooms: r.bedrooms,
    bathrooms: num(r.bathrooms),
    carSpaces: r.carSpaces,
    propertyType: r.propertyType,
    total: Number(r.totalCount ?? 0),
    lowest: Number(r.lowest),
    highest: Number(r.highest),
    distanceKm: num(r.distanceKm),
    latitude: num(r.latitude),
    longitude: num(r.longitude),
    priceDisplay: r.priceDisplay,
    mainPhotoKey: r.mainPhotoKey ?? null,
    photoKeys: r.photoKeys ?? [],
    onMarketNow: Boolean(r.onMarketNow),
    liveListingId: r.liveListingId ?? null,
  }));
}

/**
 * The same read, with the total beside it, for a page somebody can browse.
 *
 * Delegates rather than duplicating the query, so the browse page and the
 * guide can never disagree about what has sold — the same reason
 * `searchPublicListings` delegates to its paged form.
 */
export async function recentSalesPage(
  db: Db,
  query: RecentSalesQuery,
): Promise<RecentSalesPage> {
  const rows = await recentSales(db, query);
  // `total` is a window function, so every row carries the same figure and an
  // empty result simply has nowhere to carry one.
  const first = rows[0];
  return { rows, total: first?.total ?? 0, prices: first ? { lowest: first.lowest, highest: first.highest } : null };
}
