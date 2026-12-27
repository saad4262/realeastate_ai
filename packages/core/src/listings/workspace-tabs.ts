import { sql } from 'drizzle-orm';
import type { Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { listingNumberLabel } from './workspace-fields';
import {
  date,
  FORBIDDEN,
  n,
  numOrNull,
  OFFER_TERM_COLUMNS,
  scopeOf,
  termsOf,
  UUID,
  viewOf,
  type OfferTerms,
  type OfferTermsRaw,
  type WorkspaceAuthority,
} from './listing-book';

/**
 * ADR 0139: the workspace tabs the Stitch design draws beyond Overview — Listing & Agency, Offers, Enquiries & Leads,
 * Marketing & Campaigns and Activity. One statement each (query-count.test.ts), agency-scoped (another agency's id is
 * null), and only what the platform records: every count is Postgres counting rows, every figure one a person entered.
 * Leads and offers go through the lead scope (ADR 0137), views need `listing_activity:read`; without them the part is
 * null, never zero. Portal (REA, Domain) and ad-spend figures are not connected, so nothing here pretends to them.
 */

function allowed(db: Db, actor: Actor, listingId: string): ReturnType<typeof scopeOf> | null {
  if (!UUID.test(listingId)) return null;
  const s = scopeOf(db, actor, false);
  if (!can(actor, 'listing:read', { type: 'listing', agencyId: s.agencyId, id: listingId })) throw FORBIDDEN;
  return s;
}

// ─── Listing & Agency ──────────────────────────────────────────────────────

export type AgencyTab = {
  listingNumber: string | null;
  channel: string;
  status: string;
  method: 'auction' | 'private_sale' | 'lease';
  auctionAt: Date | null;
  createdAt: Date;
  publishedAt: Date | null;
  office: string | null;
  team: string | null;
  agents: { name: string; role: string; email: string; phone: string }[];
  price: { display: string | null; from: number | null; to: number | null; rentPw: number | null; reserve: number | null };
  priceHistory: { display: string | null; from: number | null; to: number | null; at: Date }[];
  statusHistory: { to: string; actor: string | null; at: Date }[];
  authority: WorkspaceAuthority | null;
  timeZone: string;
};

export async function listingAgencyTab(db: Db, actor: Actor, listingId: string): Promise<AgencyTab | null> {
  const s = allowed(db, actor, listingId);
  if (!s) return null;
  const [r] = await db.execute<{
    listing_number: number | null; channel: string; status: string; auction_date: string | null; created_at: string; published_at: string | null;
    office: string | null; team: string | null; time_zone: string | null;
    price_display: string | null; price_from: string | null; price_to: string | null; rent_pw: string | null; reserve: string | null;
    authority_status: string | null; authority_signed_on: string | null; authority_expires_on: string | null; authority_ref: string | null; days_left: number | null;
    agents: { name: string; role: string; email: string; phone: string }[] | null;
    prices: { display: string | null; from: string | null; to: string | null; at: string }[] | null;
    statuses: { to: string; actor: string | null; at: string }[] | null;
  }>(sql`
    select l.listing_number, l.channel, l.status, l.auction_date, l.created_at, l.published_at,
      (select o.name from office o where o.id = l.office_id) as office,
      (select t.name from team t where t.id = l.team_id) as team,
      ag.time_zone,
      l.price_display, l.price_from::text, l.price_to::text, l.rent_pw::text, l.auction_estimate::text as reserve,
      l.authority_status, l.authority_signed_on::text, l.authority_expires_on::text, l.authority_ref,
      (l.authority_expires_on - (now() at time zone ag.time_zone)::date) as days_left,
      (select coalesce(json_agg(json_build_object('name', la.snapshot_name, 'role', la.role, 'email', la.snapshot_email, 'phone', la.snapshot_phone)
         order by la.display_order), '[]'::json) from listing_agent la where la.listing_id = l.id) as agents,
      (select coalesce(json_agg(x order by x.at desc), '[]'::json) from (
         select pc.new_display as display, pc.new_from::text as "from", pc.new_to::text as "to", pc.changed_at as at
         from listing_price_change pc where pc.listing_id = l.id order by pc.changed_at desc limit 20) x) as prices,
      (select coalesce(json_agg(x order by x.at desc), '[]'::json) from (
         select w.data->>'to' as "to", (select coalesce(u.name, u.email) from "user" u where u.id = w.actor_id) as actor, w.occurred_at as at
         from workflow_event w where w.listing_id = l.id and w.agency_id = l.agency_id and w.kind = 'listing.status_changed'
         order by w.occurred_at desc limit 20) x) as statuses
    from listing l join agency ag on ag.id = l.agency_id
    where l.id = ${listingId} and l.agency_id = ${s.agencyId}
    limit 1`);
  if (!r) return null;
  return {
    listingNumber: listingNumberLabel(r.listing_number),
    channel: r.channel,
    status: r.status,
    method: r.channel === 'rent' || r.channel === 'leased' ? 'lease' : r.auction_date ? 'auction' : 'private_sale',
    auctionAt: date(r.auction_date),
    createdAt: new Date(r.created_at),
    publishedAt: date(r.published_at),
    office: r.office,
    team: r.team,
    agents: r.agents ?? [],
    price: { display: r.price_display, from: numOrNull(r.price_from), to: numOrNull(r.price_to), rentPw: numOrNull(r.rent_pw), reserve: numOrNull(r.reserve) },
    priceHistory: (r.prices ?? []).map((p) => ({ display: p.display, from: numOrNull(p.from), to: numOrNull(p.to), at: new Date(p.at) })),
    statusHistory: (r.statuses ?? []).filter((x) => x.to).map((x) => ({ to: x.to, actor: x.actor, at: new Date(x.at) })),
    authority: r.authority_status
      ? {
          status: r.authority_status as WorkspaceAuthority['status'],
          signedOn: r.authority_signed_on,
          expiresOn: r.authority_expires_on,
          ref: r.authority_ref,
          daysLeft: r.days_left === null ? null : Number(r.days_left),
        }
      : null,
    timeZone: r.time_zone ?? 'Australia/Sydney',
  };
}

// ─── Offers ────────────────────────────────────────────────────────────────

export type ListingOffer = {
  leadId: string;
  name: string;
  email: string;
  phone: string | null;
  contactId: string | null;
  amount: number | null;
  message: string | null;
  source: string;
  assignee: string | null;
  assignedTo: string | null;
  createdAt: Date;
  updatedAt: Date;
} & OfferTerms;

/** Every offer on the listing this person may read (ADR 0137), newest first. Null without `lead:read`. */
export async function listingOffers(db: Db, actor: Actor, listingId: string): Promise<{ offers: ListingOffer[]; channel: string; status: string } | null> {
  const s = allowed(db, actor, listingId);
  if (!s) return null;
  const leads = s.leads;
  const [r] = await db.execute<{
    channel: string; status: string;
    offers: ({ lead_id: string; name: string; email: string; phone: string | null; contact_id: string | null; amount: string | null; message: string | null;
      source: string; assignee: string | null; assigned_to: string | null; created_at: string; updated_at: string } & OfferTermsRaw)[] | null;
  }>(sql`
    select l.channel, l.status,
      ${leads
        ? sql`(select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
            select lead.id as lead_id, lead.name, lead.email, lead.phone, lead.contact_id, lead.offer_amount::text as amount, lead.message,
              lead.source, lead.assigned_to, lead.created_at, lead.updated_at, ${OFFER_TERM_COLUMNS('lead')},
              (select coalesce(u.name, u.email) from "user" u where u.id = lead.assigned_to) as assignee
            from lead where lead.listing_id = l.id and lead.kind = 'offer' and ${leads}
            order by lead.created_at desc limit 100) x)`
        : sql`null::json`} as offers
    from listing l where l.id = ${listingId} and l.agency_id = ${s.agencyId}
    limit 1`);
  if (!r) return null;
  if (!leads) return { offers: [], channel: r.channel, status: r.status };
  return {
    channel: r.channel,
    status: r.status,
    offers: (r.offers ?? []).map((o) => ({
      leadId: o.lead_id,
      name: o.name,
      email: o.email,
      phone: o.phone,
      contactId: o.contact_id,
      amount: numOrNull(o.amount),
      message: o.message,
      source: o.source,
      assignee: o.assignee,
      assignedTo: o.assigned_to,
      createdAt: new Date(o.created_at),
      updatedAt: new Date(o.updated_at),
      ...termsOf(o),
    })),
  };
}

// ─── Enquiries & Leads ─────────────────────────────────────────────────────

export type ListingEnquiry = {
  leadId: string;
  kind: string;
  name: string;
  email: string;
  phone: string | null;
  contactId: string | null;
  source: string;
  status: string;
  outcome: string | null;
  /** From the stored understanding (ADR 0078), never computed: high → hot, normal → warm. */
  temp: 'hot' | 'warm' | null;
  /** The buyer's own top figure, when the understanding kept one with their words (ADR 0078 §4). */
  budget: number | null;
  message: string | null;
  assignee: string | null;
  createdAt: Date;
};

/** The listing's enquiries, inspection and appraisal requests in this person's lead scope, newest first. Null without `lead:read`. */
export async function listingEnquiries(db: Db, actor: Actor, listingId: string): Promise<{ enquiries: ListingEnquiry[]; total: number } | null> {
  const s = allowed(db, actor, listingId);
  if (!s) return null;
  if (!s.leads) return { enquiries: [], total: 0 };
  const [r] = await db.execute<{
    total: number;
    rows: { lead_id: string; kind: string; name: string; email: string; phone: string | null; contact_id: string | null; source: string; status: string;
      outcome: string | null; ai_urgency: string | null; budget: string | number | null; message: string | null; assignee: string | null; created_at: string }[] | null;
  }>(sql`
    select (select count(*) from lead where lead.listing_id = l.id and lead.kind <> 'offer' and ${s.leads}) as total,
      (select coalesce(json_agg(x order by x.created_at desc), '[]'::json) from (
        select lead.id as lead_id, lead.kind, lead.name, lead.email, lead.phone, lead.contact_id, lead.source, lead.status, lead.outcome,
          case when lead.ai_status in ('done', 'not_sure') then lead.ai_urgency end as ai_urgency,
          (select (f->>'value') from jsonb_array_elements(case when jsonb_typeof(lead.ai_qualification->'facts') = 'array' then lead.ai_qualification->'facts' else '[]'::jsonb end) f
             where f->>'field' = 'price_to' and jsonb_typeof(f->'value') = 'number' limit 1) as budget,
          left(lead.message, 280) as message,
          (select coalesce(u.name, u.email) from "user" u where u.id = lead.assigned_to) as assignee,
          lead.created_at
        from lead where lead.listing_id = l.id and lead.kind <> 'offer' and ${s.leads}
        order by lead.created_at desc limit 100) x) as rows
    from listing l where l.id = ${listingId} and l.agency_id = ${s.agencyId}
    limit 1`);
  if (!r) return null;
  return {
    total: n(r.total),
    enquiries: (r.rows ?? []).map((e) => ({
      leadId: e.lead_id,
      kind: e.kind,
      name: e.name,
      email: e.email,
      phone: e.phone,
      contactId: e.contact_id,
      source: e.source,
      status: e.status,
      outcome: e.outcome,
      temp: e.ai_urgency === 'high' ? 'hot' : e.ai_urgency === 'normal' ? 'warm' : null,
      budget: numOrNull(e.budget === null ? null : String(e.budget)),
      message: e.message,
      assignee: e.assignee,
      createdAt: new Date(e.created_at),
    })),
  };
}

// ─── Marketing & Campaigns ─────────────────────────────────────────────────

export type MarketingTab = {
  /** Null without listing_activity:read. Views by people outside the agency. */
  views: { total: number; last7: number; prior7: number; visitors: number; saves: number; days: number[] } | null;
  /** Null without lead:read. Enquiries and offers by week, six weeks, oldest first, and by where they came from. */
  leads: { weeks: number[]; bySource: { source: string; count: number }[] } | null;
  /** The agency's social posts about this listing (ADR 0117) this person may see. */
  posts: { id: string; caption: string; status: string; platforms: string[]; scheduledFor: Date | null; publishedAt: Date | null; aiDrafted: boolean }[];
  publishedAt: Date | null;
};

export async function listingMarketing(db: Db, actor: Actor, listingId: string): Promise<MarketingTab | null> {
  const s = allowed(db, actor, listingId);
  if (!s) return null;
  const isAdmin = can(actor, 'listing:read_all', { type: 'listing', agencyId: s.agencyId });
  const [r] = await db.execute<{
    published_at: string | null;
    views: { total: number; last7: number; prior7: number; visitors: number; days: number[] | null } | null;
    saves: number | null;
    weeks: number[] | null;
    by_source: { source: string; count: number }[] | null;
    posts: { id: string; caption: string; status: string; platforms: string[] | null; scheduled_for: string | null; published_at: string | null; ai_drafted: boolean }[] | null;
  }>(sql`
    select l.published_at,
      ${s.views
        ? sql`(select json_build_object(
            'total', count(*),
            'last7', count(*) filter (where a.created_at >= now() - interval '7 days'),
            'prior7', count(*) filter (where a.created_at >= now() - interval '14 days' and a.created_at < now() - interval '7 days'),
            'visitors', count(distinct coalesce(a.user_id::text, a.visitor_id::text)),
            'days', (select array_agg(c order by d desc) from (
               select d, count(v.id) as c from generate_series(29, 0, -1) d
               left join site_activity v on v.listing_id = l.id and v.kind = 'listing_view' and v.agency_id = ${s.agencyId}
                 and v.created_at >= date_trunc('day', now()) - d * interval '1 day' and v.created_at < date_trunc('day', now()) - (d - 1) * interval '1 day'
                 and (v.user_id is null or not exists (select 1 from membership m where m.user_id = v.user_id and m.agency_id = ${s.agencyId}))
               group by d) t))
          from site_activity a where ${viewOf(s)})`
        : sql`null::json`} as views,
      ${s.views ? sql`(select count(*) from shortlist sl where sl.listing_id = l.id)` : sql`null::bigint`} as saves,
      ${s.leads
        ? sql`(select array_agg(c order by w desc) from (
            select w, (select count(*) from lead where lead.listing_id = l.id and ${s.leads}
                         and lead.created_at >= now() - (w + 1) * interval '7 days' and lead.created_at < now() - w * interval '7 days') as c
            from generate_series(5, 0, -1) w) t)`
        : sql`null::bigint[]`} as weeks,
      ${s.leads
        ? sql`(select coalesce(json_agg(json_build_object('source', x.source, 'count', x.c) order by x.c desc), '[]'::json) from (
            select lead.source, count(*) as c from lead where lead.listing_id = l.id and ${s.leads} group by lead.source) x)`
        : sql`null::json`} as by_source,
      (select coalesce(json_agg(x order by coalesce(x.published_at, x.scheduled_for, x.created_at) desc), '[]'::json) from (
         select sp.id, left(sp.caption, 200) as caption, sp.status, sp.scheduled_for, sp.published_at, sp.ai_drafted, sp.created_at,
           (select array_agg(distinct t.platform) from social_post_target t where t.post_id = sp.id) as platforms
         from social_post sp
         where sp.listing_id = l.id and sp.agency_id = ${s.agencyId}
           ${isAdmin ? sql`` : sql`and (sp.owner_type = 'user' and sp.created_by = ${actor.userId})`}
         order by sp.created_at desc limit 20) x) as posts
    from listing l where l.id = ${listingId} and l.agency_id = ${s.agencyId}
    limit 1`);
  if (!r) return null;
  return {
    publishedAt: date(r.published_at),
    views: r.views
      ? { total: n(r.views.total), last7: n(r.views.last7), prior7: n(r.views.prior7), visitors: n(r.views.visitors), saves: n(r.saves), days: (r.views.days ?? []).map(n) }
      : null,
    leads: r.weeks ? { weeks: r.weeks.map(n), bySource: (r.by_source ?? []).map((b) => ({ source: b.source, count: n(b.count) })) } : null,
    posts: (r.posts ?? []).map((p) => ({
      id: p.id,
      caption: p.caption,
      status: p.status,
      platforms: p.platforms ?? [],
      scheduledFor: date(p.scheduled_for),
      publishedAt: date(p.published_at),
      aiDrafted: p.ai_drafted,
    })),
  };
}

// ─── Activity ──────────────────────────────────────────────────────────────

export type TimelineKind = 'price' | 'status' | 'enquiry' | 'offer' | 'offer_answer' | 'deal' | 'document' | 'inspection' | 'post';
export type TimelineEntry = { kind: TimelineKind; text: string; who: string | null; at: Date };

const STATUS_WORD: Record<string, string> = {
  live: 'Published', draft: 'Moved back to draft', pending: 'Submitted for approval', under_offer: 'Marked under offer',
  sold: 'Marked sold', withdrawn: 'Withdrawn',
};
const ANSWER_WORD: Record<string, string> = { accepted: 'Offer accepted', countered: 'Offer countered', declined: 'Offer declined', under_review: 'Offer back under review' };

/**
 * Everything that happened to the listing, newest first, from the records that already hold it: price changes,
 * status changes, enquiries and offers (lead scope), answers to offers, the deal's events, documents added or checked,
 * inspection times, social posts. One statement; each source capped before the union, the union capped after.
 */
export async function listingTimeline(db: Db, actor: Actor, listingId: string, limit = 60): Promise<{ entries: TimelineEntry[]; timeZone: string } | null> {
  const s = allowed(db, actor, listingId);
  if (!s) return null;
  const cap = Math.min(Math.max(limit, 1), 200);
  const leadPart = s.leads
    ? sql`union all (select case when lead.kind = 'offer' then 'offer' else 'enquiry' end, lead.kind::text, lead.name, lead.offer_amount::text,
          (select coalesce(u.name, u.email) from "user" u where u.id = lead.assigned_to), lead.created_at
        from lead where lead.listing_id = l.id and ${s.leads} order by lead.created_at desc limit ${cap})
      union all (select 'offer_answer', a.detail->>'status', null, null, (select coalesce(u.name, u.email) from "user" u where u.id = a.actor_user_id), a.created_at
        from audit_log a where a.agency_id = l.agency_id and a.action = 'offer_responded' and a.detail->>'listingId' = l.id::text
          and a.ref_id in (select lead.id from lead where lead.listing_id = l.id and ${s.leads})
        order by a.created_at desc limit ${cap})`
    : sql``;
  const [r] = await db.execute<{ time_zone: string | null; entries: { kind: string; a: string | null; b: string | null; c: string | null; who: string | null; at: string }[] | null }>(sql`
    select (select ag.time_zone from agency ag where ag.id = l.agency_id) as time_zone,
      (select coalesce(json_agg(e order by e.at desc), '[]'::json) from (
        select * from (
          (select 'price'::text as kind, pc.new_display as a, pc.new_from::text as b, pc.new_to::text as c, null::text as who, pc.changed_at as at
            from listing_price_change pc where pc.listing_id = l.id order by pc.changed_at desc limit ${cap})
          union all
          (select 'status', w.data->>'to', null, null, (select coalesce(u.name, u.email) from "user" u where u.id = w.actor_id), w.occurred_at
            from workflow_event w where w.listing_id = l.id and w.agency_id = l.agency_id and w.kind = 'listing.status_changed'
            order by w.occurred_at desc limit ${cap})
          union all
          (select 'deal', de.kind, de.note, de.to_stage::text, (select coalesce(u.name, u.email) from "user" u where u.id = de.actor_id), de.created_at
            from deal_event de join deal d on d.id = de.deal_id where d.listing_id = l.id and d.agency_id = l.agency_id
            order by de.created_at desc limit ${cap})
          union all
          (select 'document', case when doc.verified_at is not null then 'verified' else 'added' end, doc.title, null,
              (select coalesce(u.name, u.email) from "user" u where u.id = coalesce(doc.verified_by, doc.uploaded_by)), coalesce(doc.verified_at, doc.created_at)
            from document doc where doc.listing_id = l.id and doc.agency_id = l.agency_id and doc.deleted_at is null
              ${can(actor, 'listing:read_all', { type: 'listing', agencyId: s.agencyId }) ? sql`` : sql`and (doc.is_private = false or doc.uploaded_by = ${actor.userId})`}
            order by doc.created_at desc limit ${cap})
          union all
          (select 'inspection', i.kind::text, i.starts_at::text, null, null, i.created_at
            from inspection i where i.listing_id = l.id order by i.created_at desc limit ${cap})
          union all
          (select 'post', sp.status, left(sp.caption, 80), null, (select coalesce(u.name, u.email) from "user" u where u.id = sp.created_by), coalesce(sp.published_at, sp.created_at)
            from social_post sp where sp.listing_id = l.id and sp.agency_id = l.agency_id and sp.status = 'published'
            order by sp.published_at desc nulls last limit ${cap})
          ${leadPart}
        ) u order by u.at desc limit ${cap}) e) as entries
    from listing l where l.id = ${listingId} and l.agency_id = ${s.agencyId}
    limit 1`);
  if (!r) return null;
  const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
  const money = (v: string | null) => (numOrNull(v) === null ? null : AUD.format(numOrNull(v) as number));
  const entries = (r.entries ?? []).map((e): TimelineEntry => {
    const at = new Date(e.at);
    switch (e.kind) {
      case 'price':
        return { kind: 'price', text: `Price changed to ${e.a ?? ([money(e.b), money(e.c)].filter(Boolean).join(' – ') || 'contact agent')}`, who: e.who, at };
      case 'status':
        return { kind: 'status', text: STATUS_WORD[e.a ?? ''] ?? 'Status changed', who: e.who, at };
      case 'deal':
        return { kind: 'deal', text: e.b ?? (e.a === 'stage' && e.c ? `Deal moved to ${e.c}` : `Deal ${e.a ?? 'updated'}`), who: e.who, at };
      case 'document':
        return { kind: 'document', text: `${e.a === 'verified' ? 'Document verified' : 'Document added'}: ${e.b ?? 'untitled'}`, who: e.who, at };
      case 'inspection':
        return { kind: 'inspection', text: `${e.a === 'auction' ? 'Auction' : e.a === 'private' ? 'Private inspection' : 'Open home'} booked`, who: null, at };
      case 'post':
        return { kind: 'post', text: `Social post published${e.b ? `: “${e.b}”` : ''}`, who: e.who, at };
      case 'offer':
        return { kind: 'offer', text: `Offer${money(e.c) ? ` of ${money(e.c)}` : ''} from ${e.b ?? 'a buyer'}`, who: e.who, at };
      case 'offer_answer':
        return { kind: 'offer_answer', text: ANSWER_WORD[e.a ?? ''] ?? 'Offer answered', who: e.who, at };
      default:
        return {
          kind: 'enquiry',
          text: `${e.a === 'inspection' ? 'Inspection request' : e.a === 'appraisal' ? 'Appraisal request' : 'Enquiry'} from ${e.b ?? 'someone'}`,
          who: e.who,
          at,
        };
    }
  });
  return { entries, timeZone: r.time_zone ?? 'Australia/Sydney' };
}
