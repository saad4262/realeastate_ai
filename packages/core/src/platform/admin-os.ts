import { sql } from 'drizzle-orm';
import type { Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { CONSUMER_SKILLS, consumerSkillDefault, isSwitchable, type ConsumerSkillKey } from '../consumer-skills/catalog';
import { PlatformError } from './admin';
import { ONLINE_MINUTES } from './presence';

/**
 * The admin console in the client's Stitch "Admin OS" design (ADR 0146): Platform Intelligence, the Agencies
 * Directory's public-search participation, the Property Search Users directory and the 10-tab seeker profile.
 *
 * `platform:read` only, like the rest of the admin. Raw SQL with sub-selects: each read is a fixed number of
 * statements, started together, none per row. Every figure is a count or a sum from SQL; the sentences around them
 * are templates (rule 4), and what the platform does not record is returned as null, never guessed.
 */

const UUID = /^[0-9a-f-]{36}$/i;
const n = (v: unknown) => Number(v ?? 0);
const d = (v: unknown) => (v ? new Date(v as string) : null);
const s = (v: unknown) => (v === null || v === undefined ? null : String(v));

function requireAdmin(admin: Actor): void {
  if (!can(admin, 'platform:read', { type: 'platform' })) {
    throw new PlatformError('forbidden', 'Only a platform admin may open the admin console');
  }
}

/** "1/14 Henry St, Paddington" from a property row aliased `p`. */
const ADDRESS = sql.raw(
  `nullif(trim(both ' ,' from concat_ws(' ', case when p.unit is not null and p.unit <> '' then p.unit || '/' || coalesce(p.street_number, '') else p.street_number end, p.street) || ', ' || p.suburb), '')`,
);

/** A site user: an account that belongs to no agency and is not a platform admin (as site-users.ts). */
const IS_SITE_USER = sql.raw(
  `not exists (select 1 from membership m where m.user_id = u.id) and not exists (select 1 from platform_admin pa where pa.user_id = u.id)`,
);
const ONLINE = sql.raw(`u.last_seen_at > now() - interval '${ONLINE_MINUTES} minutes'`);
/** Midnight today in Sydney, as the rest of the admin counts days. */
const TODAY = sql.raw(`(date_trunc('day', now() at time zone 'Australia/Sydney') at time zone 'Australia/Sydney')`);

/** The design's "PSU-000284": the first six hex digits of the account's id. Shown, never stored; search accepts it. */
export function seekerDisplayId(id: string): string {
  return `PSU-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

/** Percent with one decimal, or null when there is nothing to divide by. */
export function pct(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
}

/** Change from `before` to `now` in percent; null when there was nothing before. */
export function change(now: number, before: number): number | null {
  return before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : null;
}

const money = (v: number) => (v >= 1_000_000 ? `$${+(v / 1_000_000).toFixed(2)}M` : `$${Math.round(v / 1000)}k`);

/** "$800k–$950k", "Up to $950k", "From $600k" or null, from a search's own filters. */
export function budgetWords(q: Record<string, unknown> | null | undefined): string | null {
  const from = Number(q?.priceFrom ?? 0);
  const to = Number(q?.priceTo ?? 0);
  if (from > 0 && to > 0) return `${money(from)}–${money(to)}`;
  if (to > 0) return `Up to ${money(to)}`;
  if (from > 0) return `From ${money(from)}`;
  return null;
}

const CHANNEL_WORD: Record<string, string> = { sale: 'Buy', rent: 'Rent', sold: 'Sold', leased: 'Leased' };
export const channelWord = (c: string | null | undefined) => (c ? (CHANNEL_WORD[c] ?? c) : null);

/** What someone is on the site for, from what they did: searches to buy or rent, and appraisal requests. */
export type SeekerInterest = 'buyer' | 'renter' | 'seller';
export function interestOf(r: { buySearches: number; rentSearches: number; appraisals: number }): SeekerInterest[] {
  const out: SeekerInterest[] = [];
  if (r.buySearches > 0) out.push('buyer');
  if (r.rentSearches > 0) out.push('renter');
  if (r.appraisals > 0) out.push('seller');
  return out;
}
export const INTEREST_WORD: Record<SeekerInterest, string> = { buyer: 'Buyer', renter: 'Renter', seller: 'Seller / Landlord' };

// ── The shell ─────────────────────────────────────────────────────────────

export type AdminShellCounts = { agencies: number; agencyUsers: number; siteUsers: number };

/** The header's tab counts and chip. One statement. */
export async function adminShellCounts(db: Db, admin: Actor): Promise<AdminShellCounts> {
  requireAdmin(admin);
  const [t] = await db.execute<Record<string, unknown>>(sql`
    select (select count(*)::int from agency) as agencies,
      (select count(*)::int from membership where status = 'active') as agency_users,
      (select count(*)::int from "user" u where ${IS_SITE_USER}) as site_users`);
  return { agencies: n(t?.agencies), agencyUsers: n(t?.agency_users), siteUsers: n(t?.site_users) };
}

// ── Platform Intelligence ─────────────────────────────────────────────────

export type PlatformIntelligence = {
  agencies: { total: number; new30d: number; growth30d: number | null; agencyUsers: number; agents: number; staff: number };
  publicSearch: {
    visitors30d: number;
    signedInVisitors30d: number;
    registeredUsers: number;
    activeToday: number;
    onlineNow: number;
    enquiriesToday: number;
    views30d: number;
    saves30d: number;
    activeAlerts: number;
    enquiries30d: number;
  };
  insights: {
    topSuburb: { suburb: string; searches: number; change: number | null } | null;
    saves: { now: number; before: number; change: number | null; activeAlerts: number };
    conversion: { now: number | null; before: number | null; enquiries: number; views: number };
  };
  recent: { kind: 'user' | 'agency' | 'alert' | 'enquiry'; at: Date; title: string; detail: string | null; href: string | null }[];
};

/** The admin home in the design. Three statements, started together. */
export async function platformIntelligence(db: Db, admin: Actor): Promise<PlatformIntelligence> {
  requireAdmin(admin);
  const [[t], [top], recent] = await Promise.all([
    db.execute<Record<string, unknown>>(sql`
      select
        (select count(*)::int from agency) as agencies,
        (select count(*)::int from agency where created_at > now() - interval '30 days') as new_agencies,
        (select count(*)::int from membership where status = 'active') as agency_users,
        (select count(*)::int from membership where status = 'active' and member_kind = 'agent') as agents,
        (select count(*)::int from membership where status = 'active' and member_kind = 'staff') as staff,
        (select count(*)::int from site_visitor where last_seen_at > now() - interval '30 days') as visitors_30d,
        (select count(*)::int from site_visitor where last_seen_at > now() - interval '30 days' and user_id is not null) as signed_in_visitors_30d,
        (select count(*)::int from "user" u where ${IS_SITE_USER}) as registered,
        (select count(*)::int from site_visitor where last_seen_at >= ${TODAY}) as active_today,
        (select count(*)::int from site_visitor where last_seen_at > now() - interval '${sql.raw(String(ONLINE_MINUTES))} minutes') as online_now,
        (select count(*)::int from lead where source = 'website' and created_at >= ${TODAY}) as enquiries_today,
        (select count(*)::int from site_activity where kind = 'listing_view' and created_at > now() - interval '30 days') as views_30d,
        (select count(*)::int from site_activity where kind = 'listing_view' and created_at > now() - interval '60 days' and created_at <= now() - interval '30 days') as views_prev,
        (select count(*)::int from shortlist where created_at > now() - interval '30 days') as saves_30d,
        (select count(*)::int from shortlist where created_at > now() - interval '60 days' and created_at <= now() - interval '30 days') as saves_prev,
        (select count(*)::int from search_schedule where kind = 'alert' and status = 'active' and unsubscribed_at is null) as active_alerts,
        (select count(*)::int from lead where source = 'website' and created_at > now() - interval '30 days') as enquiries_30d,
        (select count(*)::int from lead where source = 'website' and created_at > now() - interval '60 days' and created_at <= now() - interval '30 days') as enquiries_prev`),
    // The most searched suburb this month, and the same suburb's searches the month before.
    db.execute<Record<string, unknown>>(sql`
      select min(a.suburb) as suburb,
        count(*) filter (where a.created_at > now() - interval '30 days')::int as searches,
        count(*) filter (where a.created_at <= now() - interval '30 days')::int as before
      from site_activity a
      where a.kind = 'search' and a.suburb is not null and a.created_at > now() - interval '60 days'
      group by lower(a.suburb)
      having count(*) filter (where a.created_at > now() - interval '30 days') > 0
      order by 2 desc, 1 limit 1`),
    db.execute<Record<string, unknown>>(sql`
      (select 'user' as kind, u.created_at as at, coalesce(nullif(u.name, ''), 'Someone') as title, u.id::text as ref, null::text as detail
        from "user" u where ${IS_SITE_USER} order by u.created_at desc limit 6)
      union all
      (select 'agency', a.created_at, a.name, a.id::text,
        (select count(*)::int from membership m where m.agency_id = a.id and m.status = 'active')::text
        from agency a order by a.created_at desc limit 6)
      union all
      (select 'alert', ss.created_at, ss.name, ss.user_id::text, null from search_schedule ss where ss.kind = 'alert' order by ss.created_at desc limit 6)
      union all
      (select 'enquiry', l.created_at, coalesce(${ADDRESS}, 'A listing'), l.agency_id::text, ag.name
        from lead l join agency ag on ag.id = l.agency_id left join property p on p.id = l.property_id
        where l.source = 'website' order by l.created_at desc limit 6)
      order by at desc limit 6`),
  ]);
  const views = n(t?.views_30d);
  const enquiries = n(t?.enquiries_30d);
  return {
    agencies: {
      total: n(t?.agencies),
      new30d: n(t?.new_agencies),
      growth30d: change(n(t?.agencies), n(t?.agencies) - n(t?.new_agencies)),
      agencyUsers: n(t?.agency_users),
      agents: n(t?.agents),
      staff: n(t?.staff),
    },
    publicSearch: {
      visitors30d: n(t?.visitors_30d),
      signedInVisitors30d: n(t?.signed_in_visitors_30d),
      registeredUsers: n(t?.registered),
      activeToday: n(t?.active_today),
      onlineNow: n(t?.online_now),
      enquiriesToday: n(t?.enquiries_today),
      views30d: views,
      saves30d: n(t?.saves_30d),
      activeAlerts: n(t?.active_alerts),
      enquiries30d: enquiries,
    },
    insights: {
      topSuburb: top ? { suburb: String(top.suburb), searches: n(top.searches), change: change(n(top.searches), n(top.before)) } : null,
      saves: { now: n(t?.saves_30d), before: n(t?.saves_prev), change: change(n(t?.saves_30d), n(t?.saves_prev)), activeAlerts: n(t?.active_alerts) },
      conversion: { now: pct(enquiries, views), before: pct(n(t?.enquiries_prev), n(t?.views_prev)), enquiries, views },
    },
    recent: [...recent].map((r) => {
      const kind = String(r.kind) as PlatformIntelligence['recent'][number]['kind'];
      const ref = String(r.ref);
      const name = String(r.title);
      const [title, detail] =
        kind === 'user'
          ? ['New property seeker registered.', `${seekerDisplayId(ref)} · ${name}`]
          : kind === 'agency'
            ? ['New agency joined.', `${name} · ${n(r.detail)} ${n(r.detail) === 1 ? 'member' : 'members'}`]
            : kind === 'alert'
              ? ['Property search alert created.', name]
              : ['New property enquiry submitted.', `${name} → ${s(r.detail) ?? 'an agency'}`];
      return { kind, at: new Date(r.at as string), title, detail, href: kind === 'user' || kind === 'alert' ? `/users/${ref}` : `/agencies/${ref}` };
    }),
  };
}

/** The insight card's sentence: only numbers from `platformIntelligence`, never a model's words. */
export function insightSentence(i: PlatformIntelligence['insights']): string {
  const parts: string[] = [];
  if (i.topSuburb) {
    parts.push(
      `${i.topSuburb.suburb} is the most searched suburb this month (${i.topSuburb.searches.toLocaleString('en-AU')} searches${
        i.topSuburb.change === null ? '' : `, ${i.topSuburb.change >= 0 ? 'up' : 'down'} ${Math.abs(i.topSuburb.change)}% on last month`
      }).`,
    );
  } else parts.push('No searches were recorded this month.');
  if (i.saves.change !== null) parts.push(`Saved-property activity is ${i.saves.change >= 0 ? 'rising' : 'falling'} (${i.saves.change >= 0 ? '+' : ''}${i.saves.change}%).`);
  if (i.conversion.now !== null && i.conversion.before !== null && i.conversion.now !== i.conversion.before) {
    parts.push(`Enquiry conversion has ${i.conversion.now > i.conversion.before ? 'improved' : 'declined'} from ${i.conversion.before}% to ${i.conversion.now}%.`);
  }
  return parts.join(' ');
}

// ── Agencies Directory ────────────────────────────────────────────────────

export type AgencyParticipationRow = {
  id: string;
  name: string;
  status: 'active' | 'suspended' | 'trial';
  plan: string | null;
  sendsPaused: boolean;
  /** The sign-up phone, kept on the first office (as listAgencies). */
  phone: string | null;
  owner: { name: string; email: string } | null;
  agents: number;
  staff: number;
  activeListings: number;
  /** Listing pages opened on the public site, last 30 days. The site records views, not search impressions. */
  views30d: number;
  enquiries30d: number;
  conversion: number | null;
  /** Saved-search alert emails that carried one of its listings, last 30 days. */
  alertExposure30d: number;
  /** Bulk-email recipients sent to in the last 30 days. */
  campaignSent30d: number;
  onlineUsers: number;
};

export type AgencyParticipationOptions = { q?: string; status?: 'active' | 'suspended' | 'trial'; limit?: number; offset?: number };

/** Every agency with how it takes part in the public search, newest first, and the total. One statement. */
export async function agencyParticipation(
  db: Db,
  admin: Actor,
  opts: AgencyParticipationOptions = {},
): Promise<{ rows: AgencyParticipationRow[]; total: number }> {
  requireAdmin(admin);
  const q = opts.q?.trim();
  const like = q ? `%${q}%` : null;
  const rows = await db.execute<Record<string, unknown>>(sql`
    select a.id, a.name, a.status, a.plan, a.sends_paused_at, count(*) over() as total,
      (select o.phone from office o where o.agency_id = a.id and o.phone is not null order by o.created_at, o.id limit 1) as phone,
      (select json_build_object('name', coalesce(nullif(u.name, ''), u.email), 'email', u.email) from membership m join "user" u on u.id = m.user_id
        where m.agency_id = a.id and m.role = 'owner' order by (m.status = 'active') desc, m.created_at limit 1) as owner,
      (select count(*)::int from membership m where m.agency_id = a.id and m.status = 'active' and m.member_kind = 'agent') as agents,
      (select count(*)::int from membership m where m.agency_id = a.id and m.status = 'active' and m.member_kind = 'staff') as staff,
      (select count(*)::int from listing li where li.agency_id = a.id and li.status in ('live', 'under_offer')) as active_listings,
      (select count(*)::int from site_activity sa where sa.agency_id = a.id and sa.kind = 'listing_view' and sa.created_at > now() - interval '30 days') as views_30d,
      (select count(*)::int from lead l where l.agency_id = a.id and l.source = 'website' and l.created_at > now() - interval '30 days') as enquiries_30d,
      (select count(*)::int from schedule_run r where r.created_at > now() - interval '30 days' and r.email_status = 'sent'
        and r.listing_ids && array(select li.id from listing li where li.agency_id = a.id and li.status in ('live', 'under_offer'))) as alert_exposure,
      (select count(*)::int from email_batch_recipient br join email_batch b on b.id = br.batch_id
        where b.agency_id = a.id and br.sent_at > now() - interval '30 days') as campaign_sent,
      (select count(*)::int from membership m join "user" u on u.id = m.user_id where m.agency_id = a.id and m.status = 'active' and ${ONLINE}) as online_users
    from agency a
    where true
      ${like ? sql`and (a.name ilike ${like} or a.slug ilike ${like} or exists (select 1 from office o where o.agency_id = a.id and o.phone ilike ${like}))` : sql``}
      ${opts.status ? sql`and a.status = ${opts.status}` : sql``}
    order by a.created_at desc, a.id
    limit ${Math.min(opts.limit ?? 50, 200)} offset ${Math.max(opts.offset ?? 0, 0)}`);
  return {
    rows: [...rows].map((r) => ({
      id: r.id as string,
      name: String(r.name),
      status: r.status as AgencyParticipationRow['status'],
      plan: s(r.plan),
      sendsPaused: Boolean(r.sends_paused_at),
      phone: s(r.phone),
      owner: ((typeof r.owner === 'string' ? JSON.parse(r.owner) : r.owner) as AgencyParticipationRow['owner']) ?? null,
      agents: n(r.agents),
      staff: n(r.staff),
      activeListings: n(r.active_listings),
      views30d: n(r.views_30d),
      enquiries30d: n(r.enquiries_30d),
      conversion: pct(n(r.enquiries_30d), n(r.views_30d)),
      alertExposure30d: n(r.alert_exposure),
      campaignSent30d: n(r.campaign_sent),
      onlineUsers: n(r.online_users),
    })),
    total: n(rows[0]?.total),
  };
}

/** The design's health pill, from what the platform knows: suspended, sends held, trial, or active. */
export function agencyHealth(r: Pick<AgencyParticipationRow, 'status' | 'sendsPaused'>): { label: string; tone: 'good' | 'watch' | 'bad' } {
  if (r.status === 'suspended') return { label: 'Suspended', tone: 'bad' };
  if (r.sendsPaused) return { label: 'Sends paused', tone: 'watch' };
  if (r.status === 'trial') return { label: 'Trial', tone: 'watch' };
  return { label: 'Healthy', tone: 'good' };
}

// ── Property Search Users ─────────────────────────────────────────────────

export type SeekerKpis = { total: number; active30d: number; online: number; anonymous: number; new7d: number; enquiries30d: number };

/** The directory's six figures. One statement. */
export async function seekerKpis(db: Db, admin: Actor): Promise<SeekerKpis> {
  requireAdmin(admin);
  const [t] = await db.execute<Record<string, unknown>>(sql`
    select
      (select count(*)::int from "user" u where ${IS_SITE_USER}) as total,
      (select count(*)::int from "user" u where ${IS_SITE_USER} and (u.last_seen_at > now() - interval '30 days'
        or exists (select 1 from site_activity a where a.user_id = u.id and a.created_at > now() - interval '30 days'))) as active,
      (select count(*)::int from "user" u where ${IS_SITE_USER} and ${ONLINE}) as online,
      (select count(*)::int from site_visitor v where v.user_id is null) as anonymous,
      (select count(*)::int from "user" u where ${IS_SITE_USER} and u.created_at > now() - interval '7 days') as new7d,
      (select count(*)::int from lead l where l.source = 'website' and l.user_id is not null and l.created_at > now() - interval '30 days') as enquiries`);
  return { total: n(t?.total), active30d: n(t?.active), online: n(t?.online), anonymous: n(t?.anonymous), new7d: n(t?.new7d), enquiries30d: n(t?.enquiries) };
}

export const SEEKER_VIEWS = ['all', 'online', 'recent', 'new', 'buyers', 'renters', 'sellers', 'saved', 'alerts', 'enquired', 'inactive'] as const;
export type SeekerView = (typeof SEEKER_VIEWS)[number];
export const SEEKER_TYPES = ['house', 'apartment', 'townhouse', 'unit', 'land', 'villa', 'rural', 'other'] as const;
export const SEEKER_BUDGETS = { u600: [0, 600_000], '600-800': [600_000, 800_000], '800-950': [800_000, 950_000], '950-1m5': [950_000, 1_500_000], o1m5: [1_500_000, null] } as const;
export type SeekerBudget = keyof typeof SEEKER_BUDGETS;

export const SEEKER_CONSENT_LEVELS = ['full', 'personalisation', 'essential'] as const;
export type SeekerConsentLevel = (typeof SEEKER_CONSENT_LEVELS)[number];

export type SeekerDirectoryOptions = {
  q?: string;
  view?: SeekerView;
  suburb?: string;
  propertyType?: string;
  budget?: SeekerBudget;
  /** Searches in the last 30 days: `daily` 20+, `weekly` 4+. */
  frequency?: 'daily' | 'weekly';
  enquiry?: 'yes' | 'no';
  /** The design's consent filter: personalisation (their Personal Property AI switch) and marketing (an alert email on). */
  consent?: SeekerConsentLevel;
  limit?: number;
  offset?: number;
};

export type SeekerRow = {
  id: string;
  displayId: string;
  name: string;
  email: string;
  createdAt: Date;
  lastSeenAt: Date | null;
  lastActiveAt: Date | null;
  blocked: boolean;
  /** Their most searched or viewed suburb. */
  location: string | null;
  interests: SeekerInterest[];
  budget: string | null;
  preferredLocations: string[];
  propertyType: string | null;
  saved: number;
  enquiries: number;
  activeAlerts: number;
  unsubscribedAlerts: number;
  /** Their Personal Property AI switch, or its default when they never touched it. */
  personalisation: boolean;
};

const VIEW_WHERE: Record<SeekerView, string> = {
  all: 'true',
  online: `x.last_seen_at > now() - interval '${ONLINE_MINUTES} minutes'`,
  recent: `x.last_active_at > now() - interval '7 days'`,
  new: `x.created_at > now() - interval '7 days'`,
  buyers: `x.buy_searches > 0`,
  renters: `x.rent_searches > 0`,
  sellers: `x.appraisals > 0`,
  saved: `x.saved > 0`,
  alerts: `x.active_alerts > 0`,
  enquired: `x.enquiries > 0`,
  inactive: `(x.last_active_at is null or x.last_active_at < now() - interval '30 days')`,
};

/**
 * The master directory: every site user with what they look for, filtered by the design's views and filter bar.
 * One statement: each user's facts are sub-selects, then the filters read them.
 * shortcut: facts are computed for every site user before filtering; fine for thousands, add a summary table past ~50k users.
 */
export async function seekerDirectory(db: Db, admin: Actor, opts: SeekerDirectoryOptions = {}): Promise<{ rows: SeekerRow[]; total: number }> {
  requireAdmin(admin);
  const q = opts.q?.trim();
  const like = q ? `%${q}%` : null;
  // "PSU-1A2B3C" searches by the id it is shown with.
  const idPrefix = q && /^psu-?[0-9a-f]{2,6}$/i.test(q) ? q.replace(/^psu-?/i, '').toLowerCase() : null;
  const suburb = opts.suburb?.trim() || null;
  const type = opts.propertyType && (SEEKER_TYPES as readonly string[]).includes(opts.propertyType) ? opts.propertyType : null;
  const budget = opts.budget ? SEEKER_BUDGETS[opts.budget] : null;
  const view = opts.view && SEEKER_VIEWS.includes(opts.view) ? opts.view : 'all';
  const rows = await db.execute<Record<string, unknown>>(sql`
    with x as (
      select u.id, coalesce(nullif(u.name, ''), u.email) as name, u.email, u.created_at, u.last_seen_at, u.blocked_at,
        (select count(*)::int from site_activity a where a.user_id = u.id and a.kind = 'search' and a.channel = 'sale') as buy_searches,
        (select count(*)::int from site_activity a where a.user_id = u.id and a.kind = 'search' and a.channel = 'rent') as rent_searches,
        (select count(*)::int from site_activity a where a.user_id = u.id and a.kind = 'search' and a.created_at > now() - interval '30 days') as searches_30d,
        (select count(*)::int from lead l where l.user_id = u.id and l.kind = 'appraisal') as appraisals,
        (select count(*)::int from lead l where l.user_id = u.id) as enquiries,
        (select count(*)::int from shortlist sl where sl.user_id = u.id) as saved,
        (select count(*)::int from search_schedule ss where ss.user_id = u.id and ss.kind = 'alert' and ss.status = 'active' and ss.unsubscribed_at is null) as active_alerts,
        (select count(*)::int from search_schedule ss where ss.user_id = u.id and ss.unsubscribed_at is not null) as unsubscribed_alerts,
        coalesce((select cs.enabled from consumer_skill_switch cs where cs.user_id = u.id and cs.skill_key = 'personal_profile'), ${consumerSkillDefault('personal_profile')}) as personalisation,
        (select array_agg(t.suburb order by t.c desc, t.suburb) from (
          select min(a.suburb) as suburb, count(*) as c from site_activity a
          where a.user_id = u.id and a.suburb is not null and a.kind in ('search', 'listing_view')
          group by lower(a.suburb) order by 2 desc, 1 limit 3) t) as suburbs,
        -- Their newest saved search names what they asked for in their own filters; failing that, their newest search.
        coalesce(
          (select ss.query from search_schedule ss where ss.user_id = u.id order by ss.created_at desc limit 1),
          (select a.query from site_activity a where a.user_id = u.id and a.kind = 'search' and a.query is not null order by a.created_at desc limit 1)
        ) as query,
        (select li.property_type::text from site_activity a join listing li on li.id = a.listing_id
          where a.user_id = u.id and a.kind = 'listing_view' group by li.property_type order by count(*) desc limit 1) as viewed_type,
        greatest(
          (select max(a.created_at) from site_activity a where a.user_id = u.id),
          (select max(c.last_message_at) from chat_thread c where c.user_id = u.id),
          (select max(l.created_at) from lead l where l.user_id = u.id)
        ) as last_active_at
      from "user" u
      where ${IS_SITE_USER}
        ${like ? sql`and (u.name ilike ${like} or u.email ilike ${like} or exists (select 1 from site_activity a where a.user_id = u.id and a.suburb ilike ${like}) ${idPrefix ? sql`or replace(u.id::text, '-', '') like ${`${idPrefix}%`}` : sql``})` : sql``}
        ${suburb ? sql`and exists (select 1 from site_activity a where a.user_id = u.id and lower(a.suburb) = lower(${suburb}))` : sql``}
    )
    select x.*, count(*) over() as total from x
    where ${sql.raw(VIEW_WHERE[view])}
      ${type ? sql`and coalesce(x.query->>'propertyType', x.viewed_type) = ${type}` : sql``}
      ${budget ? sql`and (x.query->>'priceTo')::numeric > ${budget[0]} ${budget[1] === null ? sql`` : sql`and (x.query->>'priceTo')::numeric <= ${budget[1]}`}` : sql``}
      ${opts.frequency === 'daily' ? sql`and x.searches_30d >= 20` : opts.frequency === 'weekly' ? sql`and x.searches_30d >= 4` : sql``}
      ${opts.enquiry === 'yes' ? sql`and x.enquiries > 0` : opts.enquiry === 'no' ? sql`and x.enquiries = 0` : sql``}
      ${opts.consent === 'full' ? sql`and x.personalisation and x.active_alerts > 0` : opts.consent === 'personalisation' ? sql`and x.personalisation and x.active_alerts = 0` : opts.consent === 'essential' ? sql`and not x.personalisation and x.active_alerts = 0` : sql``}
    order by x.last_active_at desc nulls last, x.created_at desc
    limit ${Math.min(opts.limit ?? 50, 200)} offset ${Math.max(opts.offset ?? 0, 0)}`);
  return {
    rows: [...rows].map((r) => {
      const query = (typeof r.query === 'string' ? JSON.parse(r.query) : r.query) as Record<string, unknown> | null;
      const suburbs = (r.suburbs as string[] | null) ?? [];
      return {
        id: r.id as string,
        displayId: seekerDisplayId(r.id as string),
        name: String(r.name),
        email: String(r.email),
        createdAt: new Date(r.created_at as string),
        lastSeenAt: d(r.last_seen_at),
        lastActiveAt: d(r.last_active_at),
        blocked: Boolean(r.blocked_at),
        location: suburbs[0] ?? null,
        interests: interestOf({ buySearches: n(r.buy_searches), rentSearches: n(r.rent_searches), appraisals: n(r.appraisals) }),
        budget: budgetWords(query),
        preferredLocations: suburbs,
        propertyType: s(query?.propertyType) ?? s(r.viewed_type),
        saved: n(r.saved),
        enquiries: n(r.enquiries),
        activeAlerts: n(r.active_alerts),
        unsubscribedAlerts: n(r.unsubscribed_alerts),
        personalisation: Boolean(r.personalisation),
      };
    }),
    total: n(rows[0]?.total),
  };
}

// ── The seeker profile ────────────────────────────────────────────────────

export type SeekerHeader = {
  id: string;
  displayId: string;
  name: string;
  email: string;
  verifiedEmail: boolean;
  phone: string | null;
  createdAt: Date;
  lastSeenAt: Date | null;
  lastActiveAt: Date | null;
  blocked: boolean;
  blockedReason: string | null;
  location: string | null;
  interests: SeekerInterest[];
  counts: { searches: number; searches30d: number; views: number; views30d: number; saved: number; enquiries: number; activeAlerts: number; savedSearches: number; chats: number };
};

/** The header every profile tab carries. One statement; `not_found` for a member, an admin or a bad id. */
export async function seekerHeader(db: Db, admin: Actor, userId: string): Promise<SeekerHeader> {
  requireAdmin(admin);
  if (!UUID.test(userId)) throw new PlatformError('not_found', 'That user was not found');
  const [r] = await db.execute<Record<string, unknown>>(sql`
    select u.id, coalesce(nullif(u.name, ''), u.email) as name, u.email, u.verified_email, u.phone, u.created_at, u.last_seen_at,
      u.blocked_at, u.blocked_reason,
      (select count(*)::int from site_activity a where a.user_id = u.id and a.kind = 'search') as searches,
      (select count(*)::int from site_activity a where a.user_id = u.id and a.kind = 'search' and a.created_at > now() - interval '30 days') as searches_30d,
      (select count(*)::int from site_activity a where a.user_id = u.id and a.kind = 'listing_view') as views,
      (select count(*)::int from site_activity a where a.user_id = u.id and a.kind = 'listing_view' and a.created_at > now() - interval '30 days') as views_30d,
      (select count(*)::int from site_activity a where a.user_id = u.id and a.kind = 'search' and a.channel = 'sale') as buy_searches,
      (select count(*)::int from site_activity a where a.user_id = u.id and a.kind = 'search' and a.channel = 'rent') as rent_searches,
      (select count(*)::int from lead l where l.user_id = u.id and l.kind = 'appraisal') as appraisals,
      (select count(*)::int from lead l where l.user_id = u.id) as enquiries,
      (select count(*)::int from shortlist sl where sl.user_id = u.id) as saved,
      (select count(*)::int from search_schedule ss where ss.user_id = u.id) as saved_searches,
      (select count(*)::int from search_schedule ss where ss.user_id = u.id and ss.kind = 'alert' and ss.status = 'active' and ss.unsubscribed_at is null) as active_alerts,
      (select count(*)::int from chat_thread c where c.user_id = u.id) as chats,
      (select min(a.suburb) from site_activity a where a.user_id = u.id and a.suburb is not null
        group by lower(a.suburb) order by count(*) desc, 1 limit 1) as location,
      greatest(
        (select max(a.created_at) from site_activity a where a.user_id = u.id),
        (select max(c.last_message_at) from chat_thread c where c.user_id = u.id),
        (select max(l.created_at) from lead l where l.user_id = u.id)
      ) as last_active_at
    from "user" u where u.id = ${userId} and ${IS_SITE_USER}`);
  if (!r) throw new PlatformError('not_found', 'That user was not found');
  return {
    id: r.id as string,
    displayId: seekerDisplayId(r.id as string),
    name: String(r.name),
    email: String(r.email),
    verifiedEmail: Boolean(r.verified_email) && String(r.verified_email).toLowerCase() === String(r.email).toLowerCase(),
    phone: s(r.phone),
    createdAt: new Date(r.created_at as string),
    lastSeenAt: d(r.last_seen_at),
    lastActiveAt: d(r.last_active_at),
    blocked: Boolean(r.blocked_at),
    blockedReason: s(r.blocked_reason),
    location: s(r.location),
    interests: interestOf({ buySearches: n(r.buy_searches), rentSearches: n(r.rent_searches), appraisals: n(r.appraisals) }),
    counts: {
      searches: n(r.searches),
      searches30d: n(r.searches_30d),
      views: n(r.views),
      views30d: n(r.views_30d),
      saved: n(r.saved),
      enquiries: n(r.enquiries),
      activeAlerts: n(r.active_alerts),
      savedSearches: n(r.saved_searches),
      chats: n(r.chats),
    },
  };
}

export type SeekerListingLine = {
  listingId: string;
  address: string | null;
  priceDisplay: string | null;
  specs: string | null;
  agencyName: string | null;
  photo: string | null;
  views: number;
  dwellSeconds: number;
  lastViewedAt: Date | null;
  savedAt: Date | null;
  enquiredAt: Date | null;
  /** The listing's next open home, if it has one. The site does not record who booked a time. */
  nextInspection: Date | null;
};

export type SeekerInteractions = { lines: SeekerListingLine[]; repeatViews: number; avgDwellSeconds: number | null };

const specsOf = (r: Record<string, unknown>) =>
  [r.bedrooms ? `${Number(r.bedrooms)} Bed` : null, r.bathrooms ? `${Number(r.bathrooms)} Bath` : null, r.car_spaces ? `${Number(r.car_spaces)} Car` : null].filter(Boolean).join(' · ') || null;

/** Every listing they opened, saved or enquired about, with views and time spent. One statement. */
export async function seekerInteractions(db: Db, admin: Actor, userId: string): Promise<SeekerInteractions> {
  requireAdmin(admin);
  if (!UUID.test(userId)) throw new PlatformError('not_found', 'That user was not found');
  const rows = await db.execute<Record<string, unknown>>(sql`
    with ids as (
      select a.listing_id from site_activity a where a.user_id = ${userId} and a.listing_id is not null
      union select sl.listing_id from shortlist sl where sl.user_id = ${userId}
      union select l.listing_id from lead l where l.user_id = ${userId} and l.listing_id is not null
    )
    select li.id, li.price_display, li.bedrooms, li.bathrooms, li.car_spaces, ${ADDRESS} as address, ag.name as agency_name,
      (select m.storage_key from media m where m.listing_id = li.id and m.kind = 'photo' order by m.is_main desc, m.sort_order limit 1) as photo,
      (select count(*)::int from site_activity a where a.user_id = ${userId} and a.listing_id = li.id and a.kind = 'listing_view') as views,
      (select coalesce(sum(a.dwell_seconds), 0)::int from site_activity a where a.user_id = ${userId} and a.listing_id = li.id and a.kind = 'listing_dwell') as dwell,
      (select max(a.created_at) from site_activity a where a.user_id = ${userId} and a.listing_id = li.id) as last_viewed,
      (select sl.created_at from shortlist sl where sl.user_id = ${userId} and sl.listing_id = li.id) as saved_at,
      (select max(l.created_at) from lead l where l.user_id = ${userId} and l.listing_id = li.id) as enquired_at,
      (select min(i.starts_at) from inspection i where i.listing_id = li.id and i.starts_at > now()) as next_inspection
    from ids join listing li on li.id = ids.listing_id
    left join property p on p.id = li.property_id left join agency ag on ag.id = li.agency_id
    order by (select sl.created_at from shortlist sl where sl.user_id = ${userId} and sl.listing_id = li.id) desc nulls last,
      last_viewed desc nulls last
    limit 100`);
  const lines = [...rows].map((r) => ({
    listingId: r.id as string,
    address: s(r.address),
    priceDisplay: s(r.price_display),
    specs: specsOf(r),
    agencyName: s(r.agency_name),
    photo: s(r.photo),
    views: n(r.views),
    dwellSeconds: n(r.dwell),
    lastViewedAt: d(r.last_viewed),
    savedAt: d(r.saved_at),
    enquiredAt: d(r.enquired_at),
    nextInspection: d(r.next_inspection),
  }));
  const dwelt = lines.filter((l) => l.dwellSeconds > 0);
  return {
    lines,
    repeatViews: lines.filter((l) => l.views >= 2).length,
    avgDwellSeconds: dwelt.length ? Math.round(dwelt.reduce((t, l) => t + l.dwellSeconds, 0) / dwelt.length) : null,
  };
}

export type SeekerEnquiry = {
  id: string;
  kind: string;
  status: string;
  at: Date;
  source: string;
  message: string | null;
  address: string | null;
  agencyId: string;
  agencyName: string;
  agentName: string | null;
  /** Minutes to the agency's first reply on the enquiry's conversation; null if none was sent. */
  responseMinutes: number | null;
};

/** Their enquiries, with the agency, the agent and how fast the first reply went out. One statement. */
export async function seekerEnquiries(db: Db, admin: Actor, userId: string): Promise<SeekerEnquiry[]> {
  requireAdmin(admin);
  if (!UUID.test(userId)) throw new PlatformError('not_found', 'That user was not found');
  const rows = await db.execute<Record<string, unknown>>(sql`
    select l.id, l.kind, l.status, l.created_at, l.source, l.message, l.agency_id, ag.name as agency_name, ${ADDRESS} as address,
      coalesce(
        (select coalesce(nullif(au.name, ''), au.email) from "user" au where au.id = l.assigned_to),
        (select coalesce(la.snapshot_name, nullif(lu.name, ''), lu.email) from listing_agent la left join "user" lu on lu.id = la.user_id
          where la.listing_id = l.listing_id order by la.display_order limit 1)
      ) as agent_name,
      (select extract(epoch from (min(mm.created_at) - l.created_at)) / 60 from mail_thread mt join mail_message mm on mm.thread_id = mt.id
        where mt.lead_id = l.id and mm.direction = 'out' and mm.created_at >= l.created_at) as response_minutes
    from lead l join agency ag on ag.id = l.agency_id left join property p on p.id = l.property_id
    where l.user_id = ${userId} order by l.created_at desc limit 100`);
  return [...rows].map((r) => ({
    id: r.id as string,
    kind: String(r.kind),
    status: String(r.status),
    at: new Date(r.created_at as string),
    source: String(r.source),
    message: s(r.message),
    address: s(r.address),
    agencyId: r.agency_id as string,
    agencyName: String(r.agency_name),
    agentName: s(r.agent_name),
    responseMinutes: r.response_minutes === null || r.response_minutes === undefined ? null : Math.max(0, Math.round(n(r.response_minutes))),
  }));
}

export type SeekerRecommendation = {
  listingId: string;
  address: string | null;
  priceDisplay: string | null;
  specs: string | null;
  /** Which of their alerts sent it, and how many times. */
  alertName: string;
  timesSent: number;
  firstSentAt: Date;
  state: 'enquired' | 'saved' | 'viewed' | 'sent';
};

export type SeekerRecommendations = {
  runs30d: number;
  emailed30d: number;
  opened30d: number;
  listings: SeekerRecommendation[];
};

/** What their saved-search alerts sent them, and what they did with each listing. Two statements. */
export async function seekerRecommendations(db: Db, admin: Actor, userId: string): Promise<SeekerRecommendations> {
  requireAdmin(admin);
  if (!UUID.test(userId)) throw new PlatformError('not_found', 'That user was not found');
  const [[t], rows] = await Promise.all([
    db.execute<Record<string, unknown>>(sql`
      select count(*)::int as runs,
        count(*) filter (where r.email_status = 'sent')::int as emailed,
        count(*) filter (where r.seen_at is not null)::int as opened
      from schedule_run r where r.user_id = ${userId} and r.created_at > now() - interval '30 days'`),
    db.execute<Record<string, unknown>>(sql`
      with sent as (
        select x.listing_id, min(r.created_at) as first_at, count(*)::int as times, min(ss.name) as alert_name
        from schedule_run r join search_schedule ss on ss.id = r.schedule_id
        cross join lateral unnest(coalesce(r.listing_ids, '{}'::uuid[])) as x(listing_id)
        where r.user_id = ${userId} and r.email_status = 'sent'
        group by x.listing_id
      )
      select sent.*, li.price_display, li.bedrooms, li.bathrooms, li.car_spaces, ${ADDRESS} as address,
        exists (select 1 from lead l where l.user_id = ${userId} and l.listing_id = sent.listing_id) as enquired,
        exists (select 1 from shortlist sl where sl.user_id = ${userId} and sl.listing_id = sent.listing_id) as saved,
        exists (select 1 from site_activity a where a.user_id = ${userId} and a.listing_id = sent.listing_id and a.kind = 'listing_view' and a.created_at >= sent.first_at) as viewed
      from sent join listing li on li.id = sent.listing_id left join property p on p.id = li.property_id
      order by sent.first_at desc limit 100`),
  ]);
  return {
    runs30d: n(t?.runs),
    emailed30d: n(t?.emailed),
    opened30d: n(t?.opened),
    listings: [...rows].map((r) => ({
      listingId: r.listing_id as string,
      address: s(r.address),
      priceDisplay: s(r.price_display),
      specs: specsOf(r),
      alertName: String(r.alert_name),
      timesSent: n(r.times),
      firstSentAt: new Date(r.first_at as string),
      state: r.enquired ? 'enquired' : r.saved ? 'saved' : r.viewed ? 'viewed' : 'sent',
    })),
  };
}

export type SeekerConsent = {
  /** Their switches for the consumer skills that keep or send something of theirs, with the default where unset. */
  switches: { key: ConsumerSkillKey; name: string; description: string; on: boolean; changedAt: Date | null }[];
  alerts: { id: string; name: string; cadence: string; status: string; createdAt: Date; unsubscribedAt: Date | null }[];
  /** Who on the platform team opened this person's record, and every block or unblock. Newest first. */
  governance: { at: Date; event: string; by: string | null }[];
};

/** The account-level switches that are consent-like: each keeps, sends or learns from something of theirs. */
const CONSENT_SKILLS: readonly ConsumerSkillKey[] = ['smart_alerts', 'personal_profile', 'property_monitor', 'agent_messages', 'buyer_assistant'];

const AREA_WORD: Record<string, string> = { user: 'Profile opened', user_chat: 'Guide conversation opened' };

/** Their consents and the platform's own record of looking at them. Three statements. */
export async function seekerConsent(db: Db, admin: Actor, userId: string): Promise<SeekerConsent> {
  requireAdmin(admin);
  if (!UUID.test(userId)) throw new PlatformError('not_found', 'That user was not found');
  const [sw, alerts, log] = await Promise.all([
    db.execute<Record<string, unknown>>(sql`select skill_key, enabled, updated_at from consumer_skill_switch where user_id = ${userId}`),
    db.execute<Record<string, unknown>>(sql`
      select id, name, cadence, status, created_at, unsubscribed_at from search_schedule where user_id = ${userId} order by created_at desc limit 50`),
    db.execute<Record<string, unknown>>(sql`
      select * from (
        (select v.created_at as at, v.area as event, coalesce(nullif(au.name, ''), au.email) as by
          from platform_view_log v left join "user" au on au.id = v.admin_user_id
          where v.subject_user_id = ${userId} order by v.created_at desc limit 30)
        union all
        (select pa.created_at, pa.action, coalesce(nullif(au.name, ''), au.email)
          from platform_action pa left join "user" au on au.id = pa.admin_user_id
          where pa.subject_user_id = ${userId} order by pa.created_at desc limit 30)
      ) x order by at desc limit 30`),
  ]);
  const stored = new Map([...sw].map((r) => [String(r.skill_key), { on: Boolean(r.enabled), at: d(r.updated_at) }]));
  return {
    switches: CONSUMER_SKILLS.filter((k) => CONSENT_SKILLS.includes(k.key) && isSwitchable(k.key)).map((k) => {
      const row = stored.get(k.key);
      return { key: k.key, name: k.name, description: k.description, on: row ? row.on : consumerSkillDefault(k.key), changedAt: row?.at ?? null };
    }),
    alerts: [...alerts].map((r) => ({
      id: r.id as string,
      name: String(r.name),
      cadence: String(r.cadence),
      status: String(r.status),
      createdAt: new Date(r.created_at as string),
      unsubscribedAt: d(r.unsubscribed_at),
    })),
    governance: [...log].map((r) => ({
      at: new Date(r.at as string),
      event: AREA_WORD[String(r.event)] ?? String(r.event).replace(/_/g, ' '),
      by: s(r.by),
    })),
  };
}

export const TIMELINE_FILTERS = ['all', 'searches', 'saves', 'enquiries', 'consent'] as const;
export type TimelineFilter = (typeof TIMELINE_FILTERS)[number];

export type SeekerEvent = {
  at: Date;
  kind: 'search' | 'view' | 'suburb' | 'saved' | 'enquiry' | 'alert' | 'unsubscribed' | 'switch' | 'registered' | 'chat';
  title: string;
  detail: string | null;
  query: Record<string, unknown> | null;
};

const TIMELINE_KINDS: Record<TimelineFilter, readonly SeekerEvent['kind'][] | null> = {
  all: null,
  searches: ['search', 'suburb'],
  saves: ['saved', 'view'],
  enquiries: ['enquiry'],
  consent: ['alert', 'unsubscribed', 'switch', 'registered'],
};

/** Everything they did, newest first, one timeline. One statement. */
export async function seekerTimeline(db: Db, admin: Actor, userId: string, filter: TimelineFilter = 'all'): Promise<SeekerEvent[]> {
  requireAdmin(admin);
  if (!UUID.test(userId)) throw new PlatformError('not_found', 'That user was not found');
  const kinds = TIMELINE_KINDS[filter] ?? null;
  const rows = await db.execute<Record<string, unknown>>(sql`
    select * from (
      (select a.created_at as at,
          case a.kind when 'search' then 'search' when 'suburb_view' then 'suburb' else 'view' end as kind,
          coalesce(case when a.kind in ('search', 'suburb_view') then a.suburb end, ${ADDRESS}, a.suburb) as title,
          coalesce(ag.name, a.channel) as detail, a.query
        from site_activity a left join listing li on li.id = a.listing_id
        left join property p on p.id = coalesce(li.property_id, a.property_id) left join agency ag on ag.id = a.agency_id
        where a.user_id = ${userId} and a.kind <> 'listing_dwell' order by a.created_at desc limit 150)
      union all
      (select sl.created_at, 'saved', ${ADDRESS}, ag.name, null from shortlist sl join listing li on li.id = sl.listing_id
        left join property p on p.id = li.property_id left join agency ag on ag.id = li.agency_id where sl.user_id = ${userId})
      union all
      (select l.created_at, 'enquiry', ${ADDRESS}, ag.name || ' · ' || l.kind::text, null from lead l join agency ag on ag.id = l.agency_id
        left join property p on p.id = l.property_id where l.user_id = ${userId})
      union all
      (select ss.created_at, 'alert', ss.name, ss.cadence::text, ss.query from search_schedule ss where ss.user_id = ${userId})
      union all
      (select ss.unsubscribed_at, 'unsubscribed', ss.name, null, null from search_schedule ss where ss.user_id = ${userId} and ss.unsubscribed_at is not null)
      union all
      (select cs.updated_at, 'switch', cs.skill_key, case when cs.enabled then 'on' else 'off' end, null from consumer_skill_switch cs where cs.user_id = ${userId})
      union all
      (select c.created_at, 'chat', c.title, null, null from chat_thread c where c.user_id = ${userId})
      union all
      (select u.created_at, 'registered', null, null, null from "user" u where u.id = ${userId})
    ) e
    ${kinds ? sql`where e.kind in (${sql.join(kinds.map((k) => sql`${k}`), sql`, `)})` : sql``}
    order by e.at desc limit 150`);
  return [...rows].map((r) => {
    const kind = String(r.kind) as SeekerEvent['kind'];
    const raw = s(r.title);
    const title = kind === 'switch' ? (CONSUMER_SKILLS.find((k) => k.key === raw)?.name ?? raw ?? '') : (raw ?? '');
    return {
      at: new Date(r.at as string),
      kind,
      title,
      detail: s(r.detail),
      query: (typeof r.query === 'string' ? JSON.parse(r.query) : r.query) as Record<string, unknown> | null,
    };
  });
}

/** The profile banner's sentence, from SQL rows only. */
export function seekerSummary(h: SeekerHeader, extra: { suburbs: string[]; budget: string | null; propertyType: string | null }): string {
  const first = h.name.split(/\s+/)[0] ?? h.name;
  const aims = h.interests.length ? h.interests.map((i) => INTEREST_WORD[i].toLowerCase()).join(' and ') : null;
  const where = extra.suburbs.length ? extra.suburbs.slice(0, 3).join(', ').replace(/, ([^,]*)$/, ' and $1') : null;
  const parts: string[] = [];
  if (where || aims) {
    parts.push(
      `${first} is ${aims ? `active as a ${aims}` : 'browsing'}${extra.propertyType ? `, mostly ${extra.propertyType.toLowerCase()}s` : ''}${where ? ` in ${where}` : ''}${extra.budget ? `, with a stated budget of ${extra.budget}` : ''}.`,
    );
  } else parts.push(`${first} has not searched yet.`);
  const did: string[] = [];
  if (h.counts.saved) did.push(`saved ${h.counts.saved} ${h.counts.saved === 1 ? 'property' : 'properties'}`);
  if (h.counts.activeAlerts) did.push(`set up ${h.counts.activeAlerts} active ${h.counts.activeAlerts === 1 ? 'alert' : 'alerts'}`);
  if (h.counts.enquiries) did.push(`sent ${h.counts.enquiries} ${h.counts.enquiries === 1 ? 'enquiry' : 'enquiries'}`);
  if (did.length) parts.push(`They have ${did.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`);
  return parts.join(' ');
}

/** The Search History banner: what their searches keep asking for. */
export function searchPattern(searches: readonly { suburb: string | null; channel: string | null; query: Record<string, unknown> | null }[]): string | null {
  if (searches.length === 0) return null;
  const top = (vals: (string | null | undefined)[]) => {
    const c = new Map<string, number>();
    for (const v of vals) if (v) c.set(v, (c.get(v) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k);
  };
  const suburbs = top(searches.map((x) => x.suburb)).slice(0, 3);
  const channel = top(searches.map((x) => x.channel))[0];
  const beds = top(searches.map((x) => (x.query?.bedrooms ? String(x.query.bedrooms) : null)))[0];
  const type = top(searches.map((x) => (x.query?.propertyType ? String(x.query.propertyType) : null)))[0];
  const budget = top(searches.map((x) => budgetWords(x.query)))[0];
  const what = [beds ? `${beds}+ bedroom` : null, type ? `${type.toLowerCase()}s` : 'homes'].filter(Boolean).join(' ');
  return `Recurring searches centre on ${what}${channel ? ` to ${channelWord(channel)?.toLowerCase()}` : ''}${
    suburbs.length ? ` in ${suburbs.join(', ').replace(/, ([^,]*)$/, ' and $1')}` : ''
  }${budget ? ` (${budget})` : ''}.`;
}

const PURPOSE: Record<string, string> = { sale: 'Buying', rent: 'Renting', sold: 'Researching sold homes', leased: 'Researching leased homes' };
const SORT_WORD: Record<string, string> = { newest: 'Newest', price_asc: 'Price (Low–High)', price_desc: 'Price (High–Low)', relevance: 'Relevance' };
export const sortWord = (v: unknown) => (typeof v === 'string' ? (SORT_WORD[v] ?? v.replace(/_/g, ' ')) : null);

/** The design's twelve preference rows, in its order. */
export const PREFERENCE_LABELS = [
  'Property purpose',
  'Property type',
  'Preferred locations',
  'Minimum / Maximum bedrooms',
  'Bathrooms / Parking',
  'Budget minimum / maximum',
  'Land size',
  'Property condition',
  'Outdoor space',
  'Must-have features',
  'Excluded features',
  'Purchase timeframe',
] as const;
export type PreferenceLabel = (typeof PREFERENCE_LABELS)[number];

/**
 * A search's own filters as the design's twelve "Preference / Value" rows. Only what the person set; a row the site's
 * search cannot ask (outdoor space, exclusions, timeframe) or they left empty is null, and the page says "No data yet".
 */
export function preferenceProfile(q: Record<string, unknown> | null | undefined): { label: PreferenceLabel; value: string | null }[] {
  const v = q ?? {};
  const types = Array.isArray(v.propertyTypes) ? (v.propertyTypes as string[]) : typeof v.propertyType === 'string' ? [v.propertyType] : [];
  const places = [typeof v.suburb === 'string' ? v.suburb : null, ...(Array.isArray(v.places) ? (v.places as { suburb?: string }[]).map((p) => p?.suburb ?? null) : [])].filter(
    (p): p is string => Boolean(p),
  );
  const value: Record<PreferenceLabel, string | null> = {
    'Property purpose': typeof v.channel === 'string' ? (PURPOSE[v.channel] ?? v.channel) : null,
    'Property type': types.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(', ') || null,
    'Preferred locations': [...new Set(places)].join(', ') || null,
    // A search sets a minimum only; the site has no maximum.
    'Minimum / Maximum bedrooms': v.bedrooms ? `${v.bedrooms} min` : null,
    'Bathrooms / Parking': [v.bathrooms ? `${v.bathrooms} Bathrooms` : null, v.carSpaces ? `${v.carSpaces} Parking` : null].filter(Boolean).join(' · ') || null,
    'Budget minimum / maximum': budgetWords(v),
    'Land size': v.landFrom ? `${Number(v.landFrom).toLocaleString('en-AU')}m²+` : null,
    'Property condition': v.newBuild ? 'New builds only' : null,
    'Outdoor space': null,
    'Must-have features': Array.isArray(v.mustMention) ? (v.mustMention as string[]).join(', ') : null,
    'Excluded features': null,
    'Purchase timeframe': null,
  };
  return PREFERENCE_LABELS.map((label) => ({ label, value: value[label] }));
}
