import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';
import { auditSentence, type AuditAction } from '../audit';
import {
  ACTIVITY_LABELS,
  CONTACT_ROLE_LABELS,
  type ActivityKind,
  type ContactRoleKind,
} from '../contacts/contact-schema';
import { listingNumberLabel } from '../listings/workspace-fields';
import { can, type Actor } from '../permissions';

/**
 * ADR 0144: the Agent and Staff workspace tabs, one loader per tab, each one statement except Performance (two, run
 * together). Every figure is SQL. team:manage; the member must be in the actor's agency (the joins say so).
 */
function gate(actor: Actor, userId: string): string {
  if (!actor.agencyId || !can(actor, 'team:manage', { type: 'team', agencyId: actor.agencyId }))
    throw new Error('Forbidden');
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error('Not found');
  return actor.agencyId;
}
const n = (v: unknown) => Number(v ?? 0);
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

// ── Assigned Listings ────────────────────────────────────────────
export type MemberListing = {
  listingId: string;
  number: string | null;
  address: string;
  role: string;
  coAgents: string[];
  priceDisplay: string | null;
  status: string;
  soldPrice: number | null;
  enquiries: number;
  inspections: number;
  offers: number;
};
export type MemberListings = {
  rows: MemberListing[];
  active: number;
  underOffer: number;
  soldLast90: number;
  portfolioValue: number;
};

export async function loadMemberListings(
  db: DbOrTx,
  actor: Actor,
  userId: string,
): Promise<MemberListings> {
  const a = gate(actor, userId);
  const rows = await db.execute<Record<string, unknown>>(sql`
    select l.id, l.listing_number, l.status, l.price_display, l.price_from, l.price_to, l.sold_price, l.sold_date, la.role,
      coalesce(p.formatted_address, concat_ws(' ', nullif(concat_ws('/', p.unit, p.street_number), ''), p.street, p.suburb)) as address,
      (select array_agg(coalesce(oap.display_name, ou.name) order by ou.name) from listing_agent o join "user" ou on ou.id = o.user_id
         left join agent_profile oap on oap.user_id = o.user_id where o.listing_id = l.id and o.user_id <> ${userId}) as co_agents,
      (select count(*)::int from lead e where e.listing_id = l.id and e.kind in ('enquiry', 'inspection')) as enquiries,
      (select count(*)::int from inspection i where i.listing_id = l.id) as inspections,
      (select count(*)::int from lead e where e.listing_id = l.id and e.kind = 'offer') as offers
    from listing_agent la
    join listing l on l.id = la.listing_id
    join property p on p.id = l.property_id
    where la.user_id = ${userId} and l.agency_id = ${a}
    order by (l.status in ('sold', 'withdrawn')), l.updated_at desc
    limit 200`);
  const list: MemberListing[] = [...rows].map((r) => ({
    listingId: r.id as string,
    number: listingNumberLabel(num(r.listing_number)),
    address: (r.address as string) || 'Address not set',
    role: r.role === 'lead' ? 'Lead Agent' : r.role === 'co' ? 'Co-Agent' : 'Property Manager',
    coAgents: (r.co_agents as string[]) ?? [],
    priceDisplay: (r.price_display as string) ?? null,
    status: r.status as string,
    soldPrice: num(r.sold_price),
    enquiries: n(r.enquiries),
    inspections: n(r.inspections),
    offers: n(r.offers),
  }));
  const ninety = Date.now() - 90 * 86_400_000;
  const live = [...rows].filter((r) => r.status !== 'sold' && r.status !== 'withdrawn');
  return {
    rows: list,
    active: live.length,
    underOffer: list.filter((r) => r.status === 'under_offer').length,
    soldLast90: [...rows].filter(
      (r) =>
        r.status === 'sold' && r.sold_date && new Date(r.sold_date as string).getTime() > ninety,
    ).length,
    // Price guide's top (else bottom) of every listing still on the market: SQL numbers, summed here.
    portfolioValue: live.reduce((s, r) => s + (num(r.price_to) ?? num(r.price_from) ?? 0), 0),
  };
}

// ── Leads & Opportunities ────────────────────────────────────────
export type MemberLead = {
  leadId: string;
  contactId: string | null;
  who: string;
  source: string | null;
  kind: string;
  property: string | null;
  status: string;
  value: number | null;
  urgency: string | null;
  nextAction: string | null;
  nextActionAt: string | null;
};
export type MemberLeads = { rows: MemberLead[]; open: number; hot: number; pipelineValue: number };

export async function loadMemberLeads(
  db: DbOrTx,
  actor: Actor,
  userId: string,
): Promise<MemberLeads> {
  const a = gate(actor, userId);
  const rows = await db.execute<Record<string, unknown>>(sql`
    select e.id, e.contact_id, coalesce(c.name, e.name, e.email) as who, e.source, e.kind, e.status, e.offer_amount, e.ai_urgency,
      c.next_action, c.next_action_at,
      coalesce(p.formatted_address, concat_ws(' ', p.street_number, p.street, p.suburb)) as property
    from lead e
    left join contact c on c.id = e.contact_id
    left join listing l on l.id = e.listing_id
    left join property p on p.id = coalesce(l.property_id, e.property_id)
    where e.agency_id = ${a} and e.assigned_to = ${userId} and e.status <> 'closed'
    order by (e.ai_urgency = 'high') desc nulls last, e.created_at desc
    limit 200`);
  const list: MemberLead[] = [...rows].map((r) => ({
    leadId: r.id as string,
    contactId: (r.contact_id as string) ?? null,
    who: (r.who as string) || 'Unknown',
    source: (r.source as string) ?? null,
    kind: r.kind as string,
    property: (r.property as string) ?? null,
    status: r.status as string,
    value: num(r.offer_amount),
    urgency: (r.ai_urgency as string) ?? null,
    nextAction: (r.next_action as string) ?? null,
    nextActionAt: iso(r.next_action_at),
  }));
  return {
    rows: list,
    open: list.length,
    hot: list.filter((r) => r.kind === 'offer' || r.urgency === 'high' || r.status === 'qualified')
      .length,
    pipelineValue: list.reduce((s, r) => s + (r.kind === 'offer' ? (r.value ?? 0) : 0), 0),
  };
}

// ── CRM & Contacts ───────────────────────────────────────────────
export type MemberContact = {
  contactId: string;
  name: string;
  roles: string[];
  phone: string | null;
  email: string | null;
  properties: number;
  lastActivityAt: string | null;
  nextAction: string | null;
  nextActionAt: string | null;
};
export type MemberContacts = {
  rows: MemberContact[];
  total: number;
  dueToday: number;
  withOpenLead: number;
  newThisMonth: number;
};

export async function loadMemberContacts(
  db: DbOrTx,
  actor: Actor,
  userId: string,
): Promise<MemberContacts> {
  const a = gate(actor, userId);
  const rows = await db.execute<Record<string, unknown>>(sql`
    select c.id, c.name, c.phone, c.email, c.next_action, c.next_action_at, c.created_at,
      (select array_agg(distinct cr.role::text) from contact_role cr where cr.contact_id = c.id) as roles,
      (select count(distinct e.listing_id)::int from lead e where e.contact_id = c.id and e.listing_id is not null) as properties,
      (select max(x.occurred_at) from activity x where x.contact_id = c.id) as last_activity_at,
      exists (select 1 from lead e where e.contact_id = c.id and e.status <> 'closed') as open_lead,
      (c.next_action_at is not null and (c.next_action_at at time zone ag.time_zone)::date <= (now() at time zone ag.time_zone)::date) as due,
      (date_trunc('month', c.created_at at time zone ag.time_zone) = date_trunc('month', now() at time zone ag.time_zone)) as new_month
    from contact c
    join agency ag on ag.id = c.agency_id
    where c.agency_id = ${a} and c.assigned_to = ${userId} and c.archived_at is null
    order by c.next_action_at asc nulls last, c.updated_at desc
    limit 300`);
  const list = [...rows];
  return {
    rows: list.map((r) => ({
      contactId: r.id as string,
      name: (r.name as string) || 'Unnamed',
      roles: ((r.roles as string[]) ?? []).map(
        (x) => CONTACT_ROLE_LABELS[x as ContactRoleKind] ?? x,
      ),
      phone: (r.phone as string) ?? null,
      email: (r.email as string) ?? null,
      properties: n(r.properties),
      lastActivityAt: iso(r.last_activity_at),
      nextAction: (r.next_action as string) ?? null,
      nextActionAt: iso(r.next_action_at),
    })),
    total: list.length,
    dueToday: list.filter((r) => r.due).length,
    withOpenLead: list.filter((r) => r.open_lead).length,
    newThisMonth: list.filter((r) => r.new_month).length,
  };
}

// ── Performance ──────────────────────────────────────────────────
export const TARGET_METRICS = ['volume', 'listings', 'appraisals', 'sales'] as const;
export type TargetMetric = (typeof TARGET_METRICS)[number];
export const TARGET_LABELS: Record<TargetMetric, string> = {
  volume: 'Settled / sold volume ($)',
  listings: 'New listings',
  appraisals: 'Appraisals',
  sales: 'Homes sold',
};
export type MemberPerformance = {
  quarterStart: string;
  volume: number;
  lastQuarterVolume: number;
  sold: number;
  newListings: number;
  appraisals: number;
  avgDaysOnMarket: number | null;
  rating: { average: number; count: number } | null;
  targets: { metric: TargetMetric; target: number; actual: number }[];
  recentDeals: {
    listingId: string;
    address: string;
    soldPrice: number | null;
    soldAt: string | null;
    daysOnMarket: number | null;
  }[];
};

export async function loadMemberPerformance(
  db: DbOrTx,
  actor: Actor,
  userId: string,
): Promise<MemberPerformance> {
  const a = gate(actor, userId);
  const q = sql`date_trunc('quarter', now() at time zone ag.time_zone)`;
  const [[s], deals] = await Promise.all([
    db.execute<Record<string, unknown>>(sql`
      select ${q}::date as quarter_start,
        (select coalesce(sum(l.sold_price), 0) from listing_agent la join listing l on l.id = la.listing_id
           where la.user_id = ${userId} and l.agency_id = ${a} and l.status = 'sold' and (l.sold_date at time zone ag.time_zone) >= ${q}) as volume,
        (select coalesce(sum(l.sold_price), 0) from listing_agent la join listing l on l.id = la.listing_id
           where la.user_id = ${userId} and l.agency_id = ${a} and l.status = 'sold'
             and (l.sold_date at time zone ag.time_zone) >= ${q} - interval '3 months' and (l.sold_date at time zone ag.time_zone) < ${q}) as last_volume,
        (select count(*)::int from listing_agent la join listing l on l.id = la.listing_id
           where la.user_id = ${userId} and l.agency_id = ${a} and l.status = 'sold' and (l.sold_date at time zone ag.time_zone) >= ${q}) as sold,
        (select count(*)::int from listing_agent la join listing l on l.id = la.listing_id
           where la.user_id = ${userId} and l.agency_id = ${a} and (l.created_at at time zone ag.time_zone) >= ${q}) as new_listings,
        (select count(*)::int from lead e where e.agency_id = ${a} and e.assigned_to = ${userId} and e.kind = 'appraisal'
           and (e.created_at at time zone ag.time_zone) >= ${q}) as appraisals,
        (select round(avg(extract(epoch from (l.sold_date - l.published_at)) / 86400))::int from listing_agent la join listing l on l.id = la.listing_id
           where la.user_id = ${userId} and l.agency_id = ${a} and l.status = 'sold' and l.published_at is not null and l.sold_date is not null
             and l.sold_date > now() - interval '1 year') as avg_dom,
        (select json_build_object('average', round(avg(r.stars)::numeric, 1), 'count', count(*)) from review r
           where r.agency_id = ${a} and r.agent_user_id = ${userId} and r.hidden_at is null) as rating,
        (select coalesce(json_agg(json_build_object('metric', t.metric, 'target', t.target)), '[]'::json) from agent_target t
           where t.agency_id = ${a} and t.user_id = ${userId} and t.quarter_start = ${q}::date) as targets
      from agency ag where ag.id = ${a}`),
    db.execute<Record<string, unknown>>(sql`
      select l.id, l.sold_price, l.sold_date, round(extract(epoch from (l.sold_date - l.published_at)) / 86400)::int as dom,
        coalesce(p.formatted_address, concat_ws(' ', p.street_number, p.street, p.suburb)) as address
      from listing_agent la join listing l on l.id = la.listing_id join property p on p.id = l.property_id
      where la.user_id = ${userId} and l.agency_id = ${a} and l.status = 'sold'
      order by l.sold_date desc nulls last limit 5`),
  ]);
  const rating = s?.rating as { average: number | null; count: number } | null;
  const actual: Record<TargetMetric, number> = {
    volume: n(s?.volume),
    listings: n(s?.new_listings),
    appraisals: n(s?.appraisals),
    sales: n(s?.sold),
  };
  return {
    quarterStart: String(s?.quarter_start ?? '').slice(0, 10),
    volume: actual.volume,
    lastQuarterVolume: n(s?.last_volume),
    sold: actual.sales,
    newListings: actual.listings,
    appraisals: actual.appraisals,
    avgDaysOnMarket: num(s?.avg_dom),
    rating:
      rating && rating.count ? { average: Number(rating.average), count: n(rating.count) } : null,
    targets: ((s?.targets as { metric: string; target: unknown }[]) ?? [])
      .filter((t): t is { metric: TargetMetric; target: unknown } =>
        (TARGET_METRICS as readonly string[]).includes(t.metric),
      )
      .map((t) => ({ metric: t.metric, target: n(t.target), actual: actual[t.metric] })),
    recentDeals: [...deals].map((d) => ({
      listingId: d.id as string,
      address: (d.address as string) || 'Address not set',
      soldPrice: num(d.sold_price),
      soldAt: iso(d.sold_date),
      daysOnMarket: num(d.dom),
    })),
  };
}

// ── Activity & History ───────────────────────────────────────────
export type MemberActivity = {
  at: string;
  text: string;
  detail: string | null;
  href: string | null;
};

/** Their audit entries (as actor or subject) and their CRM activity, newest first. One statement. */
export async function loadMemberActivity(
  db: DbOrTx,
  actor: Actor,
  userId: string,
  limit = 40,
): Promise<MemberActivity[]> {
  const a = gate(actor, userId);
  const rows = await db.execute<Record<string, unknown>>(sql`
    (select 'audit' as src, al.created_at as at, al.action as kind, al.detail, su.name as subject_name, null::uuid as contact_id,
        null::text as contact_name, (al.actor_user_id = ${userId}) as by_them
       from audit_log al left join "user" su on su.id = al.subject_user_id
       where al.agency_id = ${a} and (al.actor_user_id = ${userId} or al.subject_user_id = ${userId}))
    union all
    (select 'crm', x.occurred_at, x.kind, x.payload, null, x.contact_id, c.name, true
       from activity x join contact c on c.id = x.contact_id
       where x.agency_id = ${a} and x.actor_id = ${userId})
    order by at desc limit ${Math.min(Math.max(limit, 1), 100)}`);
  return [...rows].map((r) => {
    if (r.src === 'audit') {
      const text = auditSentence({
        action: r.kind as AuditAction,
        subjectName: (r.subject_name as string) ?? null,
        detail: (r.detail as Record<string, unknown>) ?? {},
      });
      return {
        at: iso(r.at)!,
        text,
        detail: r.by_them ? 'Team & security' : 'Done to them · Team & security',
        href: null,
      };
    }
    const label = ACTIVITY_LABELS[r.kind as ActivityKind] ?? String(r.kind).replace(/_/g, ' ');
    return {
      at: iso(r.at)!,
      text: `${label}${r.contact_name ? ` — ${r.contact_name as string}` : ''}`,
      detail: 'CRM',
      href: r.contact_id ? `/customers/${r.contact_id as string}` : null,
    };
  });
}
