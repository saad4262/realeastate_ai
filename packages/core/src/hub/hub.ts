import { sql, type SQL } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';
import { publicListing } from '../listings/search-listings';
import { describeSavedQuery, savedQueryToPath, savedSearchQuerySchema } from '../listings/search-url';
import { shortlistState, type ShortlistState } from '../shortlist/shortlist';

/**
 * Property Hub's tabs (ADR 0126): what a buyer keeps and did, read back to them only. Every read is the owner's own
 * rows (`user_id = actor`), one statement, and no agency role reaches any of it — the same rule as the shortlist.
 *
 * Inspections and Auctions are the buyer's SAVED homes with an open time or an auction (the planner already starts
 * from saved homes); Watchlist is the homes they opened; Enquiries the leads they sent; Activity all of it by day.
 */

export class HubError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HubError';
  }
}

function require(actor: Actor, action: 'shortlist:read' | 'buyer_history:read') {
  if (!actor.userId || !can(actor, action, { type: action === 'shortlist:read' ? 'shortlist' : 'buyer_history', ownerId: actor.userId })) {
    throw new HubError('Sign in to see your Property Hub.');
  }
}

/** The same home card on every tab: address, price fields, specs, standing, cover photo. */
export type HubHome = {
  listingId: string;
  street: string;
  suburb: string;
  state: string;
  standing: ShortlistState;
  channel: string;
  priceDisplay: string | null;
  priceFrom: number | null;
  priceTo: number | null;
  rentPw: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  carSpaces: number | null;
  mainPhotoKey: string | null;
};

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const date = (v: unknown) => (v instanceof Date ? v : new Date(String(v)));
const dateOrNull = (v: unknown) => (v === null || v === undefined ? null : date(v));

/** Columns for a HubHome, from `listing` joined to `property` (unaliased, so `publicListing()` reads them). */
const HOME_COLUMNS: SQL = sql`
  listing.id as listing_id,
  coalesce(nullif(trim(concat_ws(' ', property.street_number, property.street)), ''), property.formatted_address, '') as street,
  property.suburb, property.state, listing.status::text as status, listing.channel::text as channel,
  ${publicListing()} as is_public,
  listing.price_display, listing.price_from, listing.price_to, listing.rent_pw,
  listing.bedrooms, listing.bathrooms, listing.car_spaces,
  (select m.storage_key from media m where m.listing_id = listing.id and m.kind = 'photo'
    order by m.is_main desc, m.sort_order asc, m.created_at asc limit 1) as main_photo_key`;

type Row = Record<string, unknown>;

function toHome(r: Row): HubHome {
  return {
    listingId: String(r.listing_id),
    street: String(r.street ?? ''),
    suburb: String(r.suburb ?? ''),
    state: String(r.state ?? ''),
    standing: shortlistState(String(r.status), String(r.channel), Boolean(r.is_public)),
    channel: String(r.channel),
    priceDisplay: (r.price_display as string | null) ?? null,
    priceFrom: num(r.price_from),
    priceTo: num(r.price_to),
    rentPw: num(r.rent_pw),
    bedrooms: num(r.bedrooms),
    bathrooms: num(r.bathrooms),
    carSpaces: num(r.car_spaces),
    mainPhotoKey: (r.main_photo_key as string | null) ?? null,
  };
}

// ── Inspections ─────────────────────────────────────────────────────────────

export type HubInspectionTime = { id: string; startsAt: Date; endsAt: Date; kind: 'open' | 'private' };
export type HubInspectionHome = HubHome & { savedAt: Date; times: HubInspectionTime[] };

/**
 * Saved homes still on the market with an inspection time to come, soonest first. One statement: a row per time,
 * folded per home here. Auctions are the Auctions tab's.
 */
export async function hubInspections(db: DbOrTx, actor: Actor): Promise<HubInspectionHome[]> {
  require(actor, 'shortlist:read');
  const rows = await db.execute<Row>(sql`
    select ${HOME_COLUMNS}, s.created_at as saved_at,
      i.id as inspection_id, i.starts_at, i.ends_at, i.kind::text as kind
    from shortlist s
    join listing on listing.id = s.listing_id
    join property on property.id = listing.property_id
    join inspection i on i.listing_id = listing.id
    where s.user_id = ${actor.userId} and ${publicListing()}
      and i.kind <> 'auction' and i.ends_at >= now()
    order by i.starts_at asc, listing.id asc
    limit 400`);

  const byHome = new Map<string, HubInspectionHome>();
  for (const r of rows) {
    const id = String(r.listing_id);
    let home = byHome.get(id);
    if (!home) {
      home = { ...toHome(r), savedAt: date(r.saved_at), times: [] };
      byHome.set(id, home);
    }
    home.times.push({ id: String(r.inspection_id), startsAt: date(r.starts_at), endsAt: date(r.ends_at), kind: r.kind === 'private' ? 'private' : 'open' });
  }
  return [...byHome.values()];
}

// ── Auctions ────────────────────────────────────────────────────────────────

export type HubAuctionHome = HubHome & { savedAt: Date; auctionAt: Date; upcoming: boolean; auctionEstimate: number | null };

/**
 * Saved homes going to auction: upcoming soonest first, then the last 90 days' most recent first. One statement.
 * The estimate is the agency's own published figure (ADR 0124), never the reserve.
 */
export async function hubAuctions(db: DbOrTx, actor: Actor): Promise<HubAuctionHome[]> {
  require(actor, 'shortlist:read');
  const rows = await db.execute<Row>(sql`
    select ${HOME_COLUMNS}, s.created_at as saved_at, listing.auction_date, listing.auction_estimate,
      listing.auction_date >= now() as upcoming
    from shortlist s
    join listing on listing.id = s.listing_id
    join property on property.id = listing.property_id
    where s.user_id = ${actor.userId} and listing.auction_date is not null
      and listing.auction_date >= now() - interval '90 days'
    order by (listing.auction_date >= now()) desc,
      case when listing.auction_date >= now() then listing.auction_date end asc,
      listing.auction_date desc, listing.id asc
    limit 200`);
  return rows.map((r) => ({
    ...toHome(r),
    savedAt: date(r.saved_at),
    auctionAt: date(r.auction_date),
    upcoming: Boolean(r.upcoming),
    auctionEstimate: num(r.auction_estimate),
  }));
}

// ── Watchlist (homes they opened) ───────────────────────────────────────────

export type HubViewedHome = HubHome & { lastViewedAt: Date; firstViewedAt: Date; views: number; seconds: number; saved: boolean };

/** Homes this buyer opened, last opened first, with how often and for how long (ADR 0114 dwell). One statement. */
export async function hubViewedHomes(db: DbOrTx, actor: Actor, opts: { limit?: number } = {}): Promise<HubViewedHome[]> {
  require(actor, 'buyer_history:read');
  const limit = Math.min(Math.max(opts.limit ?? 60, 1), 200);
  const rows = await db.execute<Row>(sql`
    with seen as (
      select a.listing_id,
        max(a.created_at) as last_viewed_at, min(a.created_at) as first_viewed_at,
        count(*) filter (where a.kind = 'listing_view') as views,
        coalesce(sum(a.dwell_seconds) filter (where a.kind = 'listing_dwell'), 0) as seconds
      from site_activity a
      where a.user_id = ${actor.userId} and a.kind in ('listing_view', 'listing_dwell') and a.listing_id is not null
      group by a.listing_id
      order by max(a.created_at) desc
      limit ${limit}
    )
    select ${HOME_COLUMNS}, seen.last_viewed_at, seen.first_viewed_at, seen.views, seen.seconds,
      exists (select 1 from shortlist s where s.user_id = ${actor.userId} and s.listing_id = listing.id) as saved
    from seen
    join listing on listing.id = seen.listing_id
    join property on property.id = listing.property_id
    order by seen.last_viewed_at desc, listing.id asc`);
  return rows.map((r) => ({
    ...toHome(r),
    lastViewedAt: date(r.last_viewed_at),
    firstViewedAt: date(r.first_viewed_at),
    views: Math.max(Number(r.views ?? 0), 1),
    seconds: Number(r.seconds ?? 0),
    saved: Boolean(r.saved),
  }));
}

// ── Enquiries ───────────────────────────────────────────────────────────────

export type HubEnquiry = {
  id: string;
  kind: string;
  sentAt: Date;
  message: string | null;
  /** Their own figure on an offer, as typed (#4): never computed. */
  offerAmount: number | null;
  agencyName: string;
  /** The listing's lead agent as advertised (`listing_agent.snapshot_name`), when the enquiry came through an ad. */
  agentName: string | null;
  listingId: string | null;
  listingLive: boolean;
  street: string;
  suburb: string;
  state: string;
  mainPhotoKey: string | null;
  /** The conversation on Messages, when there is one. */
  threadId: string | null;
  replies: number;
  lastReplyAt: Date | null;
};

/**
 * Enquiries, inspection requests and offers this buyer sent while signed in, newest first. One statement. The
 * agency's own handling (status, assignee, AI notes) is the agency's and is never read here; "replied" comes from
 * the agency's sent mail on the conversation.
 */
export async function hubEnquiries(db: DbOrTx, actor: Actor): Promise<HubEnquiry[]> {
  require(actor, 'buyer_history:read');
  const rows = await db.execute<Row>(sql`
    select ld.id, ld.kind::text as kind, ld.created_at, ld.message, ld.offer_amount,
      ag.name as agency_name,
      (select la.snapshot_name from listing_agent la where la.listing_id = ld.listing_id
        order by la.display_order asc limit 1) as agent_name,
      ld.listing_id,
      coalesce((select ${publicListing()} from listing where listing.id = ld.listing_id), false) as listing_live,
      coalesce(nullif(trim(concat_ws(' ', p.street_number, p.street)), ''), p.formatted_address, '') as street,
      p.suburb, p.state,
      (select m.storage_key from media m where m.listing_id = ld.listing_id and m.kind = 'photo'
        order by m.is_main desc, m.sort_order asc, m.created_at asc limit 1) as main_photo_key,
      t.id as thread_id,
      (select count(*) from mail_message mm where mm.thread_id = t.id and mm.direction = 'out' and mm.status = 'sent') as replies,
      (select max(mm.created_at) from mail_message mm where mm.thread_id = t.id and mm.direction = 'out' and mm.status = 'sent') as last_reply_at
    from lead ld
    join agency ag on ag.id = ld.agency_id
    join property p on p.id = ld.property_id
    left join mail_thread t on t.lead_id = ld.id
    where ld.user_id = ${actor.userId}
    order by ld.created_at desc, ld.id desc
    limit 200`);
  return rows.map((r) => ({
    id: String(r.id),
    kind: String(r.kind),
    sentAt: date(r.created_at),
    message: (r.message as string | null) ?? null,
    offerAmount: num(r.offer_amount),
    agencyName: String(r.agency_name ?? ''),
    agentName: (r.agent_name as string | null) ?? null,
    listingId: (r.listing_id as string | null) ?? null,
    listingLive: Boolean(r.listing_live),
    street: String(r.street ?? ''),
    suburb: String(r.suburb ?? ''),
    state: String(r.state ?? ''),
    mainPhotoKey: (r.main_photo_key as string | null) ?? null,
    threadId: (r.thread_id as string | null) ?? null,
    replies: Number(r.replies ?? 0),
    lastReplyAt: dateOrNull(r.last_reply_at),
  }));
}

// ── Activity ────────────────────────────────────────────────────────────────

export type HubActivityKind = 'search' | 'view' | 'save' | 'enquiry' | 'alert' | 'watch';

export type HubActivity = {
  kind: HubActivityKind;
  at: Date;
  /** Server-authored words: an address, an agency, a search described from its filters. Never model-written. */
  title: string;
  detail: string | null;
  href: string | null;
};

/** A search's stored filters as words and a link back to it; a row this version cannot read is just the place. */
export function describeSearch(raw: unknown, place: { suburb: string | null; state: string | null; channel: string | null }): { title: string; href: string | null } {
  const q = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const candidate = Object.fromEntries(
    Object.entries({
      text: q.text,
      suburb: q.suburb ?? place.suburb ?? undefined,
      state: q.state ?? place.state ?? undefined,
      postcode: q.postcode,
      channel: q.channel ?? place.channel ?? undefined,
      priceFrom: q.priceFrom,
      priceTo: q.priceTo,
      bedrooms: q.bedrooms,
      bathrooms: q.bathrooms,
      carSpaces: q.carSpaces,
      propertyType: q.propertyType,
      radiusKm: q.radiusKm,
    }).filter(([, v]) => v !== undefined && v !== null),
  );
  const parsed = savedSearchQuerySchema.safeParse(candidate);
  if (parsed.success) {
    const words = parsed.data.text && !parsed.data.suburb ? `“${parsed.data.text}”` : describeSavedQuery(parsed.data);
    return { title: words.charAt(0).toUpperCase() + words.slice(1), href: savedQueryToPath(parsed.data) };
  }
  const where = [place.suburb, place.state].filter(Boolean).join(' ');
  return { title: where ? `Homes in ${where}` : 'A search', href: null };
}

const ENQUIRY_WORDS: Record<string, string> = {
  enquiry: 'Sent an enquiry',
  inspection: 'Asked to inspect',
  appraisal: 'Asked for an appraisal',
  offer: 'Made an offer',
};

/**
 * Everything this buyer did on the site in the last `days` (default 30), newest first: searches, homes opened, homes
 * saved, enquiries sent, saved searches set up, addresses watched. One statement (a union), capped.
 * A home opened several times in an hour shows once per hour, so a refresh is not three lines.
 */
export async function hubActivity(db: DbOrTx, actor: Actor, opts: { days?: number; limit?: number } = {}): Promise<HubActivity[]> {
  require(actor, 'buyer_history:read');
  const days = Math.min(Math.max(opts.days ?? 30, 1), 365);
  const limit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
  const since = sql`now() - make_interval(days => ${days})`;
  const street = (p: string) => sql.raw(`coalesce(nullif(trim(concat_ws(' ', ${p}.street_number, ${p}.street)), ''), ${p}.formatted_address, '')`);
  const rows = await db.execute<Row>(sql`
    select * from (
      select 'search' as kind, a.created_at as at, a.suburb as a1, a.state as a2, a.channel as a3, a.query as q, null::uuid as ref
        from site_activity a where a.user_id = ${actor.userId} and a.kind = 'search' and a.created_at >= ${since}
      union all
      select 'view', max(a.created_at), ${street('p')}, p.suburb || ' ' || p.state, null, null, a.listing_id
        from site_activity a join listing l on l.id = a.listing_id join property p on p.id = l.property_id
        where a.user_id = ${actor.userId} and a.kind = 'listing_view' and a.created_at >= ${since}
        group by a.listing_id, date_trunc('hour', a.created_at), p.street_number, p.street, p.formatted_address, p.suburb, p.state
      union all
      select 'save', s.created_at, ${street('p')}, p.suburb || ' ' || p.state, null, null, s.listing_id
        from shortlist s join listing l on l.id = s.listing_id join property p on p.id = l.property_id
        where s.user_id = ${actor.userId} and s.created_at >= ${since}
      union all
      select 'enquiry', ld.created_at, ${street('p')}, ag.name, ld.kind::text, null, ld.listing_id
        from lead ld join agency ag on ag.id = ld.agency_id join property p on p.id = ld.property_id
        where ld.user_id = ${actor.userId} and ld.created_at >= ${since}
      union all
      select 'alert', ss.created_at, ss.name, null, null, ss.query, ss.id
        from search_schedule ss where ss.user_id = ${actor.userId} and ss.kind = 'alert' and ss.created_at >= ${since}
      union all
      select 'watch', w.created_at, ${street('p')}, p.suburb || ' ' || p.state, null, null, w.property_id
        from property_watch w join property p on p.id = w.property_id
        where w.user_id = ${actor.userId} and w.created_at >= ${since}
    ) x
    order by at desc
    limit ${limit}`);

  return rows.map((r): HubActivity => {
    const at = date(r.at);
    const a1 = (r.a1 as string | null) ?? null;
    const a2 = (r.a2 as string | null) ?? null;
    const ref = (r.ref as string | null) ?? null;
    switch (r.kind) {
      case 'search': {
        const d = describeSearch(r.q, { suburb: a1, state: a2, channel: (r.a3 as string | null) ?? null });
        return { kind: 'search', at, title: `Searched ${d.title.charAt(0).toLowerCase()}${d.title.slice(1)}`, detail: null, href: d.href };
      }
      case 'view':
        return { kind: 'view', at, title: `Viewed ${a1 ?? 'a home'}`, detail: a2, href: ref ? `/listing/${ref}` : null };
      case 'save':
        return { kind: 'save', at, title: `Saved ${a1 ?? 'a home'}`, detail: a2, href: ref ? `/listing/${ref}` : null };
      case 'enquiry':
        return { kind: 'enquiry', at, title: `${ENQUIRY_WORDS[String(r.a3)] ?? 'Contacted an agency'} · ${a1 ?? ''}`.trim(), detail: a2 ? `To ${a2}` : null, href: '/account/hub/enquiries' };
      case 'alert': {
        const parsed = savedSearchQuerySchema.safeParse(r.q);
        return { kind: 'alert', at, title: `Saved a search: ${a1 ?? ''}`.trim(), detail: parsed.success ? describeSavedQuery(parsed.data) : null, href: '/account/hub/searches' };
      }
      default:
        return { kind: 'watch', at, title: `Started watching ${a1 ?? 'an address'}`, detail: a2, href: ref ? `/property/${ref}` : null };
    }
  });
}
