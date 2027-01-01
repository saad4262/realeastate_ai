import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';
import type { Actor } from '../permissions';
import { activityListingIdsSql, PROPERTY_ADDRESS } from '../activity/scope';
import { visibleContactIdsSql } from '../contacts/visibility';

/**
 * ADR 0114: who among an agent's own contacts showed buying or selling interest on the site this week — first-party
 * only, every figure counted in SQL (#4), the words fixed here. No model decides anything: the Morning Brief may
 * restate a line, citing it, and a number it did not copy is rejected (checkCitedText).
 *
 * Whose activity counts as a contact's: their account (the contact's own link, a lead from it, or a verified
 * matching email — never an unconfirmed one: an alert must not name a stranger's browsing), or the browser they
 * enquired from signed out (`lead.visitor_id`). Only contacts this actor may read (contact:read's SQL), and buyer
 * signals only on listings whose activity they may see (ADR 0083's one rule). Seller signals only for an address the
 * agency itself recorded the contact as owning, selling or letting (`contact_property`).
 */

export const INTENT_WINDOW_DAYS = 7;
/** A listing opened this often in the week. The profile's repeat-view nudge uses the same. */
export const REPEAT_VIEWS = 2;
/** Seconds on one listing in the week, visible time only. */
export const LONG_LOOK_SECONDS = 120;
/** Sold searches and market pages in their own suburb in the week. */
export const MARKET_LOOKS = 2;

/** `social_sell` / `social_buy` (ADR 0115): they wrote to the agency's own Page, and the message was read as selling or buying. */
export const INTENT_KINDS = ['social_sell', 'own_home', 'own_market', 'social_buy', 'repeat_view', 'long_look'] as const;
export type IntentKind = (typeof INTENT_KINDS)[number];

export type IntentFact = {
  contactId: string;
  name: string;
  kind: IntentKind;
  /** The listing's or their own home's address. */
  address: string | null;
  suburb: string | null;
  /** Views or looks, from SQL. */
  count: number;
  /** Seconds on screen (long_look), from SQL. */
  seconds: number;
};

/**
 * One statement. Every fact that passes its threshold; `intentLines` picks one per contact. `site: false` leaves out
 * the website's signals (INTENT_SIGNALS_ENABLED off) and keeps only what people wrote to the agency's own Pages.
 */
export async function gatherIntentFacts(db: DbOrTx, actor: Actor, opts: { site?: boolean; limit?: number } = {}): Promise<IntentFact[]> {
  if (!actor.agencyId) return [];
  const limit = opts.limit ?? 200;
  const site = opts.site ?? true;
  const since = sql`now() - make_interval(days => ${INTENT_WINDOW_DAYS})`;
  const rows = await db.execute<{ contact_id: string; name: string; kind: IntentKind; address: string | null; suburb: string | null; n: string; s: string | null }>(sql`
    with c as (
      select ct.id, ct.name, ct.user_id, ct.email from contact ct
      where ct.id in (${visibleContactIdsSql(actor)}) and ct.archived_at is null
    ), ident as (
      select c.id as contact_id, c.user_id, null::uuid as visitor_id from c where c.user_id is not null
      union select l.contact_id, l.user_id, null from lead l where l.contact_id in (select id from c) and l.user_id is not null
      union select l.contact_id, null, l.visitor_id from lead l where l.contact_id in (select id from c) and l.visitor_id is not null
      union select c.id, u.id, null from c join "user" u on lower(u.email) = lower(c.email)
        where c.email is not null and u.realm = 'web' and u.verified_email is not null and lower(u.verified_email) = lower(c.email)
    ), acts as (
      select i.contact_id, a.kind, a.listing_id, a.property_id, a.suburb, a.state, a.channel, a.dwell_seconds
      from ident i join site_activity a on a.user_id = i.user_id
      where ${site} and i.user_id is not null and a.created_at >= ${since}
      union all
      select i.contact_id, a.kind, a.listing_id, a.property_id, a.suburb, a.state, a.channel, a.dwell_seconds
      from ident i join site_activity a on a.visitor_id = i.visitor_id and a.user_id is null
      where ${site} and i.visitor_id is not null and a.created_at >= ${since}
    ), owned as (
      select distinct on (cp.contact_id, cp.property_id) cp.contact_id, cp.property_id, p.suburb, p.state, ${PROPERTY_ADDRESS} as address
      from contact_property cp join property p on p.id = cp.property_id
      where cp.contact_id in (select id from c) and cp.relation in ('owner', 'vendor', 'landlord')
    ), social as (
      select si.contact_id, case when sm.intent = 'selling' then 'social_sell' else 'social_buy' end as kind, sp.name as address, null::text as suburb, count(*) as n, null::bigint as s
      from social_message sm join social_identity si on si.id = sm.identity_id join social_page sp on sp.id = sm.social_page_id
      where sm.agency_id = ${actor.agencyId} and si.contact_id in (select id from c) and sm.intent in ('selling', 'buying') and sm.sent_at >= ${since}
      group by si.contact_id, sm.intent, sp.name
    ), facts as (
      select * from social
      union all
      select o.contact_id, 'own_home' as kind, o.address, o.suburb, count(*) as n, null::bigint as s
      from acts x join owned o on o.contact_id = x.contact_id and x.kind = 'property_view' and x.property_id = o.property_id
      group by o.contact_id, o.property_id, o.address, o.suburb
      union all
      select o.contact_id, 'own_market', o.address, o.suburb, count(*), null
      from acts x join owned o on o.contact_id = x.contact_id and lower(x.suburb) = lower(o.suburb) and (x.state is null or upper(x.state) = upper(o.state))
      where x.kind = 'suburb_view' or (x.kind = 'search' and x.channel = 'sold')
      group by o.contact_id, o.property_id, o.address, o.suburb
      having count(*) >= ${MARKET_LOOKS}
      union all
      select x.contact_id, 'repeat_view', ${PROPERTY_ADDRESS}, p.suburb, count(*), null
      from acts x join listing li on li.id = x.listing_id join property p on p.id = li.property_id
      where x.kind = 'listing_view' and x.listing_id in (${activityListingIdsSql(actor)})
      group by x.contact_id, x.listing_id, p.id
      having count(*) >= ${REPEAT_VIEWS}
      union all
      select x.contact_id, 'long_look', ${PROPERTY_ADDRESS}, p.suburb, count(*), sum(x.dwell_seconds)
      from acts x join listing li on li.id = x.listing_id join property p on p.id = li.property_id
      where x.kind = 'listing_dwell' and x.listing_id in (${activityListingIdsSql(actor)})
      group by x.contact_id, x.listing_id, p.id
      having sum(x.dwell_seconds) >= ${LONG_LOOK_SECONDS}
    )
    select f.contact_id, c.name, f.kind, f.address, f.suburb, f.n, f.s
    from facts f join c on c.id = f.contact_id
    order by f.n desc, c.name
    limit ${limit}`);
  return rows.map((r) => ({
    contactId: r.contact_id,
    name: r.name,
    kind: r.kind,
    address: r.address,
    suburb: r.suburb,
    count: Number(r.n),
    seconds: Number(r.s ?? 0),
  }));
}

/** Seller signals first (the client's "thinking of selling"), then the stronger buyer signal. */
/** What they said to the agency beats what they did on the site; selling beats buying. */
const STRENGTH: Record<IntentKind, number> = { social_sell: 0, own_home: 1, own_market: 2, social_buy: 3, repeat_view: 4, long_look: 5 };

export type IntentLine = { contactId: string; name: string; side: 'seller' | 'buyer'; text: string };

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** The sentence for one fact. Pure; every figure is the fact's own. */
export function intentText(f: IntentFact): string {
  const home = f.address ?? 'a home';
  switch (f.kind) {
    case 'social_sell':
      return `${f.name} wrote to ${f.address ?? 'your Page'} about selling ${times(f.count)} this week`;
    case 'social_buy':
      return `${f.name} wrote to ${f.address ?? 'your Page'} about buying ${times(f.count)} this week`;
    case 'own_home':
      return `${f.name} looked up ${home}, a home they own, ${times(f.count)} this week`;
    case 'own_market':
      return `${f.name} checked sold prices or the market in ${f.suburb ?? 'their suburb'}, where they own ${home}, ${times(f.count)} this week`;
    case 'repeat_view':
      return `${f.name} opened ${home} ${times(f.count)} this week`;
    case 'long_look':
      return `${f.name} spent ${Math.max(1, Math.round(f.seconds / 60))} minutes on ${home} this week`;
  }
}

/** Selling a home they own, or what they told the agency's Page they want to sell. */
export function isSellerIntent(kind: IntentKind): boolean {
  return kind === 'social_sell' || kind === 'own_home' || kind === 'own_market';
}

/** One fact per contact — their strongest — seller signals first, at most `max`. Pure. */
export function strongestIntentFacts(facts: readonly IntentFact[], max = 10): IntentFact[] {
  const best = new Map<string, IntentFact>();
  for (const f of facts) {
    const cur = best.get(f.contactId);
    if (!cur || STRENGTH[f.kind] < STRENGTH[cur.kind] || (STRENGTH[f.kind] === STRENGTH[cur.kind] && f.count > cur.count)) best.set(f.contactId, f);
  }
  return [...best.values()].sort((a, b) => STRENGTH[a.kind] - STRENGTH[b.kind] || b.count - a.count || a.name.localeCompare(b.name)).slice(0, max);
}

/** One line per contact — their strongest signal — seller signals first, at most `max`. Pure. */
export function intentLines(facts: readonly IntentFact[], max = 10): IntentLine[] {
  return strongestIntentFacts(facts, max)
    .map((f) => ({ contactId: f.contactId, name: f.name, side: isSellerIntent(f.kind) ? 'seller' : 'buyer', text: intentText(f) }));
}
