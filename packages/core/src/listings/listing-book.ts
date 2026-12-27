import { and, sql, type SQL } from 'drizzle-orm';
import { listingNumberLabel, parseListingNumber } from './workspace-fields';
import type { Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { leadScopeFilters } from '../leads/list-leads';
import { formatAddress, ListingError, type ListingChannel, type ListingStatus } from './listing-schema';

/**
 * The Stitch Listings screens' reads (docs/mocks/listings: Listings overview, All Listings, Listing workspace).
 * One statement each — query-count.test.ts holds them to it.
 *
 * Every figure is counted by Postgres from rows that exist. What the design shows and the platform does not record
 * (authority expiry, portal sync, registrations, "high-intent") is not computed here and is never estimated: the
 * screens show it empty. Three rules carried from elsewhere, never re-decided here:
 *
 * - Land is `channel = 'sale'` with property type land or acreage — never a channel of its own (search, price labels
 *   and buyer matching all read the channel).
 * - Views are ADR 0083's: `site_activity.kind = 'listing_view'`, the agency's own members left out, and only for an
 *   actor with `listing_activity:read`. Without it the figure is null, not zero.
 * - Enquiries and offers go through `leadScopeFilters` (ADR 0137): an offer is counted only for someone who may read
 *   it, and without `lead:read` neither is counted (null).
 */

export const FORBIDDEN = new ListingError('forbidden', 'You do not have permission to view listings for this agency');
const LAND = sql.raw(`coalesce(l.property_type, p.property_type) in ('land', 'acreage')`);
const PHOTO = sql.raw(
  `(select m.storage_key from media m where m.listing_id = l.id and m.kind = 'photo' order by m.is_main desc, m.sort_order, m.created_at limit 1)`,
);
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The All Listings segments. For sale / Land / For lease are live listings, like Active; Land by property type. */
export const BOOK_TABS = ['all', 'active', 'sale', 'land', 'rent', 'under_offer', 'sold', 'draft', 'pending', 'withdrawn'] as const;
export type BookTab = (typeof BOOK_TABS)[number];
export function parseBookTab(raw: unknown): BookTab {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return (BOOK_TABS as readonly string[]).includes(v as string) ? (v as BookTab) : 'all';
}
const TAB_WHERE: Record<BookTab, SQL> = {
  all: sql`true`,
  active: sql`l.status = 'live'`,
  sale: sql`l.status = 'live' and l.channel = 'sale' and not ${LAND}`,
  land: sql`l.status = 'live' and l.channel = 'sale' and ${LAND}`,
  rent: sql`l.status = 'live' and l.channel = 'rent'`,
  under_offer: sql`l.status = 'under_offer'`,
  sold: sql`l.status = 'sold'`,
  draft: sql`l.status = 'draft'`,
  pending: sql`l.status = 'pending'`,
  withdrawn: sql`l.status = 'withdrawn'`,
};
export type BookTabCounts = Record<BookTab, number>;

export type Scope = { agencyId: string; where: SQL; views: boolean; leads: SQL | null };

export function scopeOf(db: Db, actor: Actor, mine: boolean | undefined): Scope {
  const agencyId = actor.agencyId;
  if (!agencyId || !can(actor, 'listing:read', { type: 'listing', agencyId })) throw FORBIDDEN;
  const where = mine
    ? sql`l.agency_id = ${agencyId} and exists (select 1 from listing_agent la where la.listing_id = l.id and la.user_id = ${actor.userId})`
    : sql`l.agency_id = ${agencyId}`;
  const leads = can(actor, 'lead:read', { type: 'lead', agencyId }) ? (and(...leadScopeFilters(db, actor)) ?? sql`true`) : null;
  return { agencyId, where, views: can(actor, 'listing_activity:read', { type: 'listing', agencyId }), leads };
}

/** A view of listing `l` by somebody outside the agency (ADR 0083), as a filter over site_activity `a`. */
export function viewOf(s: Scope): SQL {
  return sql`a.listing_id = l.id and a.kind = 'listing_view' and a.agency_id = ${s.agencyId}
    and (a.user_id is null or not exists (select 1 from membership m where m.user_id = a.user_id and m.agency_id = ${s.agencyId}))`;
}
function viewsSql(s: Scope): SQL {
  return s.views ? sql`(select count(*) from site_activity a where ${viewOf(s)})` : sql`null::bigint`;
}
function leadCountSql(s: Scope, offers: boolean): SQL {
  if (!s.leads) return sql`null::bigint`;
  return sql`(select count(*) from lead where lead.listing_id = l.id and ${offers ? sql`lead.kind = 'offer'` : sql`lead.kind <> 'offer'`} and ${s.leads})`;
}

export const n = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const nn = (v: unknown): number | null => (v === null || v === undefined ? null : n(v));
export const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};
export const date = (v: unknown): Date | null => (v ? new Date(v as string) : null);

/** The columns a listing card or row needs, selected over `l` (listing) and `p` (property). */
const CARD_COLUMNS = sql.raw(`l.id, l.channel, l.status, l.headline, l.price_display, l.price_from, l.price_to, l.rent_pw,
  l.sold_price, l.sold_date, l.created_at, l.published_at, l.updated_at, l.listing_number,
  p.unit, p.street_number, p.street, p.suburb, p.state, p.postcode,
  coalesce(l.property_type, p.property_type) as property_type, coalesce(l.bedrooms, p.bedrooms) as bedrooms,
  coalesce(l.bathrooms, p.bathrooms) as bathrooms, coalesce(l.car_spaces, p.car_spaces) as car_spaces,
  coalesce(l.land_area_sqm, p.land_area_sqm) as land_area_sqm`);

type CardRaw = {
  id: string; channel: string; status: string; headline: string | null; price_display: string | null;
  price_from: string | null; price_to: string | null; rent_pw: string | null; sold_price: string | null;
  sold_date: string | null; created_at: string; published_at: string | null; updated_at: string | null;
  listing_number: number | null;
  unit: string | null; street_number: string | null; street: string | null; suburb: string; state: string; postcode: string;
  property_type: string | null; bedrooms: number | null; bathrooms: string | null; car_spaces: number | null;
  land_area_sqm: string | null; photo_key: string | null; agents: string[] | null;
  views: string | null; enquiries: string | null; offers: string | null;
};

export type ListingCard = {
  id: string;
  /** ADR 0139: "AL-00248", or null before the backfill numbered it. */
  listingNumber: string | null;
  address: string;
  suburb: string;
  state: string;
  postcode: string;
  channel: ListingChannel;
  status: ListingStatus;
  headline: string | null;
  priceDisplay: string | null;
  priceFrom: number | null;
  priceTo: number | null;
  rentPw: number | null;
  soldPrice: number | null;
  soldDate: Date | null;
  propertyType: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  carSpaces: number | null;
  landAreaSqm: number | null;
  /** The main photo's storage key; the console turns it into a URL (mediaUrl). */
  photoKey: string | null;
  agents: string[];
  createdAt: Date;
  publishedAt: Date | null;
  /** Null when this person may not see it (listing_activity:read / lead scope), never a made-up zero. */
  views: number | null;
  enquiries: number | null;
  offers: number | null;
};

function toCard(r: CardRaw): ListingCard {
  return {
    id: r.id,
    listingNumber: listingNumberLabel(r.listing_number),
    address: formatAddress({ unit: r.unit, streetNumber: r.street_number, street: r.street, suburb: r.suburb, state: r.state, postcode: r.postcode }),
    suburb: r.suburb,
    state: r.state,
    postcode: r.postcode,
    channel: r.channel as ListingChannel,
    status: r.status as ListingStatus,
    headline: r.headline,
    priceDisplay: r.price_display,
    priceFrom: numOrNull(r.price_from),
    priceTo: numOrNull(r.price_to),
    rentPw: numOrNull(r.rent_pw),
    soldPrice: numOrNull(r.sold_price),
    soldDate: date(r.sold_date),
    propertyType: r.property_type,
    bedrooms: r.bedrooms,
    bathrooms: numOrNull(r.bathrooms),
    carSpaces: r.car_spaces,
    landAreaSqm: numOrNull(r.land_area_sqm),
    photoKey: r.photo_key,
    agents: r.agents ?? [],
    createdAt: new Date(r.created_at),
    publishedAt: date(r.published_at),
    views: nn(r.views),
    enquiries: nn(r.enquiries),
    offers: nn(r.offers),
  };
}

function cardExtras(s: Scope): SQL {
  return sql`${PHOTO} as photo_key,
    coalesce((select array_agg(la.snapshot_name order by la.display_order) from listing_agent la where la.listing_id = l.id), '{}') as agents,
    ${viewsSql(s)} as views, ${leadCountSql(s, false)} as enquiries, ${leadCountSql(s, true)} as offers`;
}

// ─── All Listings ──────────────────────────────────────────────────────────

export type ListingBookOptions = {
  /** The agent desk: only listings this person is named on. */
  mine?: boolean;
  tab?: BookTab;
  /** Address, suburb, postcode, headline or agent name. */
  q?: string;
  /** A property type (`house`, `land`…). */
  type?: string;
  /** A member's user id, from `agents`. */
  agentId?: string;
  limit: number;
  offset?: number;
};

export type ListingBook = {
  rows: ListingCard[];
  /** Every segment over the whole book (or the agent's own), ignoring search and filters. */
  tabs: BookTabCounts;
  /** Rows matching the segment, search and filters — what the pager pages over. */
  matching: number;
  /** For the Assigned agent filter: everyone named on a listing in this book. */
  agents: { id: string; name: string }[];
  /** For the Property type filter: the types this book actually has. */
  types: string[];
  /** Whether the Views column means anything to this person (listing_activity:read). */
  showViews: boolean;
  /** Whether Enquiries and Offers do (lead:read). */
  showLeads: boolean;
};

/**
 * One page of the book, with every segment's count, the filter options and each row's views, enquiries and offers.
 *
 * The counts are a CTE over the unfiltered book that the page is LEFT-joined onto, so a search with no match still
 * reads its tab counts; the per-row subselects run in the outer select, over the page's rows only, never over the
 * whole book before its LIMIT.
 */
export async function listListingBook(db: Db, actor: Actor, opts: ListingBookOptions): Promise<ListingBook> {
  const s = scopeOf(db, actor, opts.mine);
  const tab = opts.tab ?? 'all';
  const q = opts.q?.trim().slice(0, 120);
  const like = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  const filters: SQL[] = [TAB_WHERE[tab]];
  if (like) {
    // ADR 0139: "AL-00248" (or just 248) finds that listing as well.
    const number = parseListingNumber(q as string);
    filters.push(sql`(concat_ws(' ', p.unit, p.street_number, p.street, p.suburb, p.state, p.postcode, l.headline) ilike ${like}
      or exists (select 1 from listing_agent la where la.listing_id = l.id and la.snapshot_name ilike ${like})
      ${number !== null ? sql`or l.listing_number = ${number}` : sql``})`);
  }
  if (opts.type) filters.push(sql`coalesce(l.property_type, p.property_type) = ${opts.type.toLowerCase()}`);
  if (opts.agentId && UUID.test(opts.agentId)) {
    filters.push(sql`exists (select 1 from listing_agent la where la.listing_id = l.id and la.user_id = ${opts.agentId})`);
  }
  const counts = sql.join(
    BOOK_TABS.map((t) => sql`${t}::text, count(*) filter (where ${TAB_WHERE[t]})`),
    sql`, `,
  );

  const rows = await db.execute<CardRaw & { tabs: Record<string, string | number> | null; agent_options: { id: string; name: string }[] | null; types: string[] | null; matching: string | null }>(sql`
    with book as (
      select json_build_object(${counts}) as tabs,
        coalesce(array_agg(distinct coalesce(l.property_type, p.property_type)) filter (where coalesce(l.property_type, p.property_type) is not null), '{}') as types
      from listing l join property p on p.id = l.property_id
      where ${s.where}
    ),
    agent_options as (
      select coalesce(json_agg(json_build_object('id', x.user_id, 'name', x.snapshot_name) order by x.snapshot_name), '[]'::json) as agent_options
      from (
        select distinct on (la.user_id) la.user_id, la.snapshot_name
        from listing_agent la join listing l on l.id = la.listing_id
        where ${s.where}
        order by la.user_id, la.display_order
      ) x
    ),
    page as (
      select l.id as page_id, l.created_at as page_at, count(*) over() as matching
      from listing l join property p on p.id = l.property_id
      where ${s.where} and ${sql.join(filters, sql` and `)}
      order by l.created_at desc, l.id desc
      limit ${opts.limit} offset ${opts.offset ?? 0}
    )
    select b.tabs, b.types, ao.agent_options, pg.matching, ${CARD_COLUMNS}, ${cardExtras(s)}
    from book b
    cross join agent_options ao
    left join page pg on true
    left join listing l on l.id = pg.page_id
    left join property p on p.id = l.property_id
    order by pg.page_at desc nulls last, pg.page_id desc`);

  const list = [...rows];
  const head = list[0];
  const tabs = Object.fromEntries(BOOK_TABS.map((t) => [t, n(head?.tabs?.[t])])) as BookTabCounts;
  return {
    rows: list.filter((r) => r.id).map(toCard),
    tabs,
    matching: n(head?.matching),
    agents: head?.agent_options ?? [],
    types: [...(head?.types ?? [])].sort(),
    showViews: s.views,
    showLeads: s.leads !== null,
  };
}

// ─── Listings overview ─────────────────────────────────────────────────────

export type WeekendOpenHome = { listingId: string; address: string; kind: 'open' | 'auction'; startsAt: Date; endsAt: Date; agent: string | null };
/** ADR 0139: an offer's terms as entered; nulls where nothing was said. `offerStatus` null on an old offer reads as under review. */
export type OfferTerms = {
  offerStatus: OfferStatus;
  counterAmount: number | null;
  unconditional: boolean | null;
  depositPct: number | null;
  financeDays: number | null;
  settlementDays: number | null;
};
export type OfferStatus = 'under_review' | 'accepted' | 'countered' | 'declined';
export type RecentOffer = { leadId: string; listingId: string; address: string; name: string; amount: number | null; status: string; createdAt: Date } & OfferTerms;

export const OFFER_TERM_COLUMNS = (a: string) =>
  sql.raw(`coalesce(${a}.offer_status, 'under_review') as offer_status, ${a}.offer_counter_amount, ${a}.offer_unconditional,
    ${a}.offer_deposit_pct, ${a}.offer_finance_days, ${a}.offer_settlement_days`);
export type OfferTermsRaw = {
  offer_status: string | null; offer_counter_amount: string | number | null; offer_unconditional: boolean | null;
  offer_deposit_pct: string | number | null; offer_finance_days: number | null; offer_settlement_days: number | null;
};
export function termsOf(r: OfferTermsRaw): OfferTerms {
  const status = (['under_review', 'accepted', 'countered', 'declined'] as const).find((s) => s === r.offer_status) ?? 'under_review';
  return {
    offerStatus: status,
    counterAmount: numOrNull(r.offer_counter_amount === null ? null : String(r.offer_counter_amount)),
    unconditional: r.offer_unconditional,
    depositPct: numOrNull(r.offer_deposit_pct === null ? null : String(r.offer_deposit_pct)),
    financeDays: r.offer_finance_days,
    settlementDays: r.offer_settlement_days,
  };
}

export type ListingsOverview = {
  counts: { total: number; live: number; sale: number; land: number; rent: number; underOffer: number; pending: number; draft: number; sold: number };
  /** Listings that went live in each of the last six weeks, oldest first. */
  publishedWeeks: number[];
  /** Null without listing_activity:read. Views of this book's listings by people outside the agency. */
  views: { last30: number; thisWeek: number; lastWeek: number; days: number[] } | null;
  /** Null without lead:read. Offers this person may read, last 30 days, and per week for six weeks. */
  offers: { last30: number; weeks: number[] } | null;
  /** The two live or under-offer listings with the most enquiries (then views), for the priority cards. */
  priority: ListingCard[];
  weekend: WeekendOpenHome[];
  /** This weekend, Saturday 00:00 to Monday 00:00 in the agency's clock. */
  weekendFrom: Date | null;
  recentOffers: RecentOffer[];
  /**
   * ADR 0139: signed authorities on this book's listings still on the books (not sold or withdrawn). `expiring`: the
   * expiry falls in the next 14 days of the agency's clock; `weeks`: how many expire in each of the next six weeks.
   * `recorded` is false while no listing here has an authority at all — the card says so rather than show a zero.
   */
  authorities: { recorded: boolean; expiring: number; expired: number; weeks: number[] };
  timeZone: string;
};

export async function listingsOverview(db: Db, actor: Actor, opts: { mine?: boolean } = {}): Promise<ListingsOverview> {
  const s = scopeOf(db, actor, opts.mine);
  const tz = sql`(select time_zone from agency where id = ${s.agencyId})`;
  const sat = sql`((date_trunc('week', now() at time zone ${tz}) + interval '5 days') at time zone ${tz})`;
  const inBook = sql`(select l.id from listing l where ${s.where})`;
  const today = sql`(now() at time zone ${tz})::date`;

  const views = s.views
    ? sql`(select json_build_object(
          'last30', count(*),
          'thisWeek', count(*) filter (where a.created_at >= now() - interval '7 days'),
          'lastWeek', count(*) filter (where a.created_at >= now() - interval '14 days' and a.created_at < now() - interval '7 days'),
          'days', (select array_agg(c order by d desc) from (
             select d, count(*) filter (where v.created_at >= date_trunc('day', now()) - d * interval '1 day'
                                          and v.created_at < date_trunc('day', now()) - (d - 1) * interval '1 day') as c
             from generate_series(13, 0, -1) d
             left join site_activity v on v.listing_id in ${inBook} and v.kind = 'listing_view' and v.agency_id = ${s.agencyId}
               and v.created_at >= date_trunc('day', now()) - interval '13 days'
               and (v.user_id is null or not exists (select 1 from membership m where m.user_id = v.user_id and m.agency_id = ${s.agencyId}))
             group by d) t))
        from site_activity a
        where a.listing_id in ${inBook} and a.kind = 'listing_view' and a.agency_id = ${s.agencyId}
          and a.created_at >= now() - interval '30 days'
          and (a.user_id is null or not exists (select 1 from membership m where m.user_id = a.user_id and m.agency_id = ${s.agencyId})))`
    : sql`null::json`;

  const offers = s.leads
    ? sql`(select json_build_object(
          'last30', count(*) filter (where lead.created_at >= now() - interval '30 days'),
          'weeks', (select array_agg(c order by w desc) from (
             select w, count(o.id) as c from generate_series(5, 0, -1) w
             left join lead o on o.id in (select lead.id from lead where lead.kind = 'offer' and lead.listing_id in ${inBook} and ${s.leads})
               and o.created_at >= now() - (w + 1) * interval '7 days' and o.created_at < now() - w * interval '7 days'
             group by w) t))
        from lead where lead.kind = 'offer' and lead.listing_id in ${inBook} and ${s.leads})`
    : sql`null::json`;

  const recent = s.leads
    ? sql`(select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
          select lead.id as lead_id, lead.listing_id, lead.name, lead.offer_amount as amount, lead.status, lead.created_at, ${OFFER_TERM_COLUMNS('lead')},
            concat_ws(' ', case when p.unit is not null and p.unit <> '' then p.unit || '/' || coalesce(p.street_number, '') else p.street_number end, p.street) as street_line,
            p.suburb
          from lead join listing l on l.id = lead.listing_id join property p on p.id = l.property_id
          where lead.kind = 'offer' and ${s.where} and ${s.leads}
          order by lead.created_at desc limit 3) x)`
    : sql`'[]'::json`;

  const [row] = await db.execute<{
    counts: Record<string, string | number>; published_weeks: (string | number)[] | null;
    views: { last30: number; thisWeek: number; lastWeek: number; days: number[] | null } | null;
    offers: { last30: number; weeks: number[] | null } | null;
    priority: CardRaw[] | null;
    weekend: { listing_id: string; kind: string; starts_at: string; ends_at: string; agent: string | null; unit: string | null; street_number: string | null; street: string | null; suburb: string; state: string; postcode: string }[] | null;
    weekend_from: string | null;
    recent: ({ lead_id: string; listing_id: string; name: string; amount: string | null; status: string; created_at: string; street_line: string | null; suburb: string } & OfferTermsRaw)[] | null;
    authorities: { recorded: boolean; expiring: number; expired: number; weeks: number[] | null } | null;
    time_zone: string | null;
  }>(sql`
    select
      (select json_build_object(
          'total', count(*),
          'live', count(*) filter (where l.status = 'live'),
          'sale', count(*) filter (where ${TAB_WHERE.sale}),
          'land', count(*) filter (where ${TAB_WHERE.land}),
          'rent', count(*) filter (where ${TAB_WHERE.rent}),
          'underOffer', count(*) filter (where l.status = 'under_offer'),
          'pending', count(*) filter (where l.status = 'pending'),
          'draft', count(*) filter (where l.status = 'draft'),
          'sold', count(*) filter (where l.status = 'sold'))
        from listing l join property p on p.id = l.property_id where ${s.where}) as counts,
      (select array_agg(c order by w desc) from (
          select w, (select count(*) from listing l where ${s.where}
                       and l.published_at >= now() - (w + 1) * interval '7 days' and l.published_at < now() - w * interval '7 days') as c
          from generate_series(5, 0, -1) w) t) as published_weeks,
      ${views} as views,
      ${offers} as offers,
      (select coalesce(json_agg(x), '[]'::json) from (
          select * from (
            select ${CARD_COLUMNS}, ${cardExtras(s)}
            from listing l join property p on p.id = l.property_id
            where ${s.where} and l.status in ('live', 'under_offer')
          ) c
          order by coalesce(c.enquiries, 0) desc, coalesce(c.views, 0) desc, c.published_at desc nulls last, c.id
          limit 2) x) as priority,
      (select coalesce(json_agg(x order by x.starts_at), '[]'::json) from (
          select i.listing_id, i.kind, i.starts_at, i.ends_at, p.unit, p.street_number, p.street, p.suburb, p.state, p.postcode,
            (select la.snapshot_name from listing_agent la where la.listing_id = l.id order by la.display_order limit 1) as agent
          from inspection i join listing l on l.id = i.listing_id join property p on p.id = l.property_id
          where ${s.where} and l.status in ('live', 'under_offer') and i.kind in ('open', 'auction')
            and i.starts_at >= ${sat} and i.starts_at < ${sat} + interval '2 days' and i.ends_at >= now()
          order by i.starts_at limit 6) x) as weekend,
      ${sat} as weekend_from,
      ${recent} as recent,
      (select json_build_object(
          'recorded', count(*) filter (where l.authority_status is not null) > 0,
          'expiring', count(*) filter (where l.authority_status = 'signed' and l.status not in ('sold', 'withdrawn')
                                        and l.authority_expires_on >= ${today} and l.authority_expires_on < ${today} + 14),
          'expired', count(*) filter (where l.authority_status = 'signed' and l.status in ('live', 'under_offer')
                                        and l.authority_expires_on < ${today}),
          'weeks', (select array_agg(c order by wk) from (
             select wk, (select count(*) from listing l2 where l2.id in ${inBook}
                           and l2.authority_status = 'signed' and l2.status not in ('sold', 'withdrawn')
                           and l2.authority_expires_on >= ${today} + wk * 7 and l2.authority_expires_on < ${today} + (wk + 1) * 7) as c
             from generate_series(0, 5) wk) t))
        from listing l where ${s.where}) as authorities,
      ${tz} as time_zone`);

  const c = row?.counts ?? {};
  return {
    counts: {
      total: n(c.total), live: n(c.live), sale: n(c.sale), land: n(c.land), rent: n(c.rent),
      underOffer: n(c.underOffer), pending: n(c.pending), draft: n(c.draft), sold: n(c.sold),
    },
    publishedWeeks: (row?.published_weeks ?? []).map(n),
    views: row?.views
      ? { last30: n(row.views.last30), thisWeek: n(row.views.thisWeek), lastWeek: n(row.views.lastWeek), days: (row.views.days ?? []).map(n) }
      : null,
    offers: row?.offers ? { last30: n(row.offers.last30), weeks: (row.offers.weeks ?? []).map(n) } : null,
    priority: (row?.priority ?? []).map(toCard),
    weekend: (row?.weekend ?? []).map((w) => ({
      listingId: w.listing_id,
      address: formatAddress({ unit: w.unit, streetNumber: w.street_number, street: w.street, suburb: w.suburb, state: w.state, postcode: w.postcode }),
      kind: w.kind === 'auction' ? 'auction' : 'open',
      startsAt: new Date(w.starts_at),
      endsAt: new Date(w.ends_at),
      agent: w.agent,
    })),
    weekendFrom: date(row?.weekend_from),
    recentOffers: (row?.recent ?? []).map((o) => ({
      leadId: o.lead_id,
      listingId: o.listing_id,
      address: [o.street_line?.trim(), o.suburb].filter(Boolean).join(', '),
      name: o.name,
      amount: numOrNull(o.amount),
      status: o.status,
      createdAt: new Date(o.created_at),
      ...termsOf(o),
    })),
    authorities: {
      recorded: Boolean(row?.authorities?.recorded),
      expiring: n(row?.authorities?.expiring),
      expired: n(row?.authorities?.expired),
      weeks: (row?.authorities?.weeks ?? []).map(n),
    },
    timeZone: row?.time_zone ?? 'Australia/Sydney',
  };
}

// ─── One listing's workspace ───────────────────────────────────────────────

export type WorkspaceSession = { id: string; kind: 'open' | 'private' | 'auction'; startsAt: Date; endsAt: Date };
export type WorkspaceOffer = { leadId: string; name: string; amount: number | null; status: string; createdAt: Date } & OfferTerms;
/** ADR 0139: the selling authority, with days left worked out in the agency's clock (negative once expired). */
export type WorkspaceAuthority = { status: 'pending' | 'signed' | 'ended'; signedOn: string | null; expiresOn: string | null; ref: string | null; daysLeft: number | null };
export type WorkspaceEvent = { kind: 'enquiry' | 'offer' | 'price' | 'status'; text: string; at: Date };

export type ListingWorkspace = {
  card: ListingCard;
  description: string | null;
  updatedAt: Date | null;
  team: string | null;
  agents: { name: string; role: string }[];
  /** Null without listing_activity:read. */
  views: { total: number; thisWeek: number } | null;
  /** Null without lead:read. `fresh`: still `new`, nobody has replied. */
  enquiries: { total: number; fresh: number } | null;
  /** Null without lead:read; offers only those this person may read (ADR 0137). */
  offers: { total: number; top: number | null; latest: WorkspaceOffer[] } | null;
  inspections: { upcoming: number; past: number; next: WorkspaceSession[] };
  photoCount: number;
  activity: WorkspaceEvent[];
  authority: WorkspaceAuthority | null;
  timeZone: string;
};

const STATUS_WORD: Record<string, string> = {
  live: 'Published', draft: 'Back to draft', pending: 'Submitted for approval', under_offer: 'Marked under offer',
  sold: 'Marked sold', withdrawn: 'Withdrawn',
};

/** The workspace header and Overview tab for one listing, in one statement. Agency-scoped: another agency's id is null. */
export async function listingWorkspace(db: Db, actor: Actor, listingId: string): Promise<ListingWorkspace | null> {
  if (!UUID.test(listingId)) return null;
  const s = scopeOf(db, actor, false);
  if (!can(actor, 'listing:read', { type: 'listing', agencyId: s.agencyId, id: listingId })) throw FORBIDDEN;
  const views = s.views
    ? sql`(select json_build_object('total', count(*), 'thisWeek', count(*) filter (where a.created_at >= now() - interval '7 days'))
        from site_activity a where ${viewOf(s)})`
    : sql`null::json`;
  const enquiries = s.leads
    ? sql`(select json_build_object('total', count(*), 'fresh', count(*) filter (where lead.status = 'new'))
        from lead where lead.listing_id = l.id and lead.kind <> 'offer' and ${s.leads})`
    : sql`null::json`;
  const offers = s.leads
    ? sql`(select json_build_object('total', count(*), 'top', max(lead.offer_amount),
          'latest', (select coalesce(json_agg(o order by o.created_at desc), '[]'::json) from (
             select lead.id as lead_id, lead.name, lead.offer_amount as amount, lead.status, lead.created_at, ${OFFER_TERM_COLUMNS('lead')}
             from lead where lead.listing_id = l.id and lead.kind = 'offer' and ${s.leads}
             order by lead.created_at desc limit 3) o))
        from lead where lead.listing_id = l.id and lead.kind = 'offer' and ${s.leads})`
    : sql`null::json`;
  const leadEvents = s.leads
    ? sql`union all (select lead.kind::text as kind, lead.name as a, lead.offer_amount::text as b, lead.created_at as at
          from lead where lead.listing_id = l.id and ${s.leads} order by lead.created_at desc limit 6)`
    : sql``;

  const [row] = await db.execute<CardRaw & {
    description: string | null; team: string | null; time_zone: string;
    agent_list: { name: string; role: string }[] | null;
    views_json: { total: number; thisWeek: number } | null;
    enquiries_json: { total: number; fresh: number } | null;
    offers_json: { total: number; top: string | null; latest: ({ lead_id: string; name: string; amount: string | null; status: string; created_at: string } & OfferTermsRaw)[] | null } | null;
    authority_status: string | null; authority_signed_on: string | null; authority_expires_on: string | null; authority_ref: string | null; days_left: number | null;
    sessions: { upcoming: number; past: number; next: { id: string; kind: string; starts_at: string; ends_at: string }[] | null };
    photo_count: string;
    events: { kind: string; a: string | null; b: string | null; at: string }[] | null;
  }>(sql`
    select ${CARD_COLUMNS}, ${cardExtras(s)},
      l.description,
      l.authority_status, l.authority_signed_on::text, l.authority_expires_on::text, l.authority_ref,
      (l.authority_expires_on - (now() at time zone (select ag.time_zone from agency ag where ag.id = l.agency_id))::date) as days_left,
      (select t.name from team t where t.id = l.team_id) as team,
      (select ag.time_zone from agency ag where ag.id = l.agency_id) as time_zone,
      (select coalesce(json_agg(json_build_object('name', la.snapshot_name, 'role', la.role) order by la.display_order), '[]'::json)
         from listing_agent la where la.listing_id = l.id) as agent_list,
      ${views} as views_json,
      ${enquiries} as enquiries_json,
      ${offers} as offers_json,
      (select json_build_object(
          'upcoming', count(*) filter (where i.ends_at >= now()),
          'past', count(*) filter (where i.ends_at < now()),
          'next', (select coalesce(json_agg(x order by x.starts_at), '[]'::json) from (
             select i2.id, i2.kind, i2.starts_at, i2.ends_at from inspection i2
             where i2.listing_id = l.id and i2.ends_at >= now() order by i2.starts_at limit 3) x))
        from inspection i where i.listing_id = l.id) as sessions,
      (select count(*) from media m where m.listing_id = l.id and m.kind = 'photo') as photo_count,
      (select coalesce(json_agg(e order by e.at desc), '[]'::json) from (
          select * from (
            (select 'price'::text as kind, pc.new_display as a, pc.new_from::text as b, pc.changed_at as at
              from listing_price_change pc where pc.listing_id = l.id order by pc.changed_at desc limit 6)
            union all
            (select 'status'::text, w.data->>'to', null, w.occurred_at
              from workflow_event w where w.listing_id = l.id and w.agency_id = l.agency_id and w.kind = 'listing.status_changed'
              order by w.occurred_at desc limit 6)
            ${leadEvents}
          ) u order by u.at desc limit 6) e) as events
    from listing l join property p on p.id = l.property_id
    where l.id = ${listingId} and l.agency_id = ${s.agencyId}
    limit 1`);

  if (!row) return null;
  const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
  const money = (v: string | null) => (numOrNull(v) === null ? null : AUD.format(numOrNull(v) as number));
  return {
    card: toCard(row),
    description: row.description,
    updatedAt: date(row.updated_at),
    team: row.team,
    agents: row.agent_list ?? [],
    views: row.views_json ? { total: n(row.views_json.total), thisWeek: n(row.views_json.thisWeek) } : null,
    enquiries: row.enquiries_json ? { total: n(row.enquiries_json.total), fresh: n(row.enquiries_json.fresh) } : null,
    offers: row.offers_json
      ? {
          total: n(row.offers_json.total),
          top: numOrNull(row.offers_json.top),
          latest: (row.offers_json.latest ?? []).map((o) => ({ leadId: o.lead_id, name: o.name, amount: numOrNull(o.amount), status: o.status, createdAt: new Date(o.created_at), ...termsOf(o) })),
        }
      : null,
    inspections: {
      upcoming: n(row.sessions?.upcoming),
      past: n(row.sessions?.past),
      next: (row.sessions?.next ?? []).map((x) => ({ id: x.id, kind: (['open', 'private', 'auction'].includes(x.kind) ? x.kind : 'open') as WorkspaceSession['kind'], startsAt: new Date(x.starts_at), endsAt: new Date(x.ends_at) })),
    },
    photoCount: n(row.photo_count),
    authority: row.authority_status
      ? {
          status: row.authority_status as WorkspaceAuthority['status'],
          signedOn: row.authority_signed_on,
          expiresOn: row.authority_expires_on,
          ref: row.authority_ref,
          daysLeft: row.days_left === null ? null : Number(row.days_left),
        }
      : null,
    activity: (row.events ?? []).map((e) => {
      const kind = (['enquiry', 'offer', 'price', 'status'].includes(e.kind) ? e.kind : e.kind === 'inspection' || e.kind === 'appraisal' ? 'enquiry' : 'status') as WorkspaceEvent['kind'];
      const text =
        e.kind === 'price'
          ? `Price changed to ${e.a ?? money(e.b) ?? 'contact agent'}`
          : e.kind === 'status'
            ? (STATUS_WORD[e.a ?? ''] ?? 'Status changed')
            : e.kind === 'offer'
              ? `Offer${money(e.b) ? ` of ${money(e.b)}` : ''} from ${e.a ?? 'a buyer'}`
              : `${e.kind === 'inspection' ? 'Inspection request' : e.kind === 'appraisal' ? 'Appraisal request' : 'Enquiry'} from ${e.a ?? 'someone'}`;
      return { kind, text, at: new Date(e.at) };
    }),
    timeZone: row.time_zone ?? 'Australia/Sydney',
  };
}
