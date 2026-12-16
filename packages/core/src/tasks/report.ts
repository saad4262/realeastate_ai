import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';
import { PUBLIC_STATUS, type PublicListingSummary, type PublicSearchQuery } from '../listings/search-listings';
import { SUSPENDED_AGENCY_IDS } from '../platform/access';
import { priceText } from '../due-diligence/records';
import { findOpportunities, signalLine } from '../buyer-opportunities';
import { forYou } from '../discovery';
import { suburbProfile } from '../research/suburb';
import { homeRows } from '../research/homes';
import { consumerSkillOffMessage, type ConsumerSkillBlock, type ConsumerSkillKey } from '../consumer-skills/catalog';
import type { SavedSearchQuery } from '../listings/search-url';
import { NEWS_SECTIONS, stepKey, TASK_SECTION_TEXT, type TaskSection, type TaskStep } from './sections';

/**
 * A task's report (ADR 0080, C8 decision 6): each chosen section read from SQL, in the order chosen. Every figure is
 * the database's and is formatted here; nothing in a report is model-written. "Since" is the previous run's start, or
 * the last 7 days on a first run. One read per section (the search is the runner's own uncached reader).
 */

/** `cells` are the same facts as `detail`, under the section's `columns`, for a page wide enough to show a table. */
export type ReportRow = { text: string; detail?: string; href?: string; cells?: string[] };
export type ReportSection = { key: TaskSection; title: string; rows: ReportRow[]; note?: string; columns?: string[]; skipped?: true };
export type TaskReport = { sections: ReportSection[]; hasNews: boolean; newListingIds: string[] };

export type TaskReportDeps = {
  /** The runner's uncached public search, with the centre already resolved. */
  search: (query: PublicSearchQuery) => Promise<PublicListingSummary[]>;
};

const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
const FIRST_RUN_DAYS = 7;
const MAX_ROWS = 10;
const STREET = sql`nullif(trim(concat(case when p.unit is not null then p.unit || '/' end, concat_ws(' ', p.street_number, p.street))), '')`;

const facts = (beds: number | null, type: string | null) => [beds !== null ? `${beds} bed` : null, type].filter(Boolean).join(' ');

export async function buildTaskReport(
  db: DbOrTx,
  deps: TaskReportDeps,
  input: { userId: string; query: SavedSearchQuery; runtimeQuery: PublicSearchQuery; sections: TaskStep[]; off?: ReadonlyMap<ConsumerSkillKey, ConsumerSkillBlock>; since: Date | null; previousListingIds: string[]; now: Date; timeZone: string },
): Promise<TaskReport> {
  const since = input.since ?? new Date(input.now.getTime() - FIRST_RUN_DAYS * 86_400_000);
  const q = input.query;
  const area = { suburbs: q.suburb ? [q.suburb.toLowerCase()] : [], state: q.state ?? null };
  const day = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: input.timeZone });
  const when = new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: input.timeZone });
  // Every home reported on, by any step: the next run calls new only what is not in here.
  const newListingIds = new Set<string>();
  const before = new Set(input.previousListingIds);

  const read = async (step: TaskStep): Promise<ReportSection> => {
    const key = stepKey(step);
    const { title, agent } = TASK_SECTION_TEXT[key];
    // ADR 0114: an agent that is off has its step skipped, and the report says so in its place.
    const block = input.off?.get(agent);
    if (block) return { key, title, rows: [], note: consumerSkillOffMessage(agent, block), skipped: true };
    switch (key) {
      case 'new_homes': {
        const found = await deps.search(input.runtimeQuery);
        const fresh = found.filter((l) => !before.has(l.id));
        for (const l of found) newListingIds.add(l.id);
        return { key, title, rows: fresh.slice(0, MAX_ROWS).map((l) => ({ text: `${l.address}, ${l.suburb}`, detail: [facts(l.bedrooms, l.propertyType), l.priceDisplay ?? priceText(null, l.priceFrom, l.priceTo)].filter(Boolean).join(' · '), href: `/listing/${l.id}` })) };
      }
      case 'sold': {
        const rows = (await db.execute(sql`
          select l.id, ${STREET} as street, p.suburb, l.sold_price, l.sold_date, coalesce(l.bedrooms, p.bedrooms) as bedrooms
          from listing l join property p on p.id = l.property_id
          where l.status = 'sold' and l.sold_date > ${since.toISOString()}::timestamptz and lower(p.suburb) = lower(${q.suburb ?? ''})
            ${q.state ? sql`and p.state = ${q.state}` : sql``} and l.agency_id not in ${SUSPENDED_AGENCY_IDS}
          order by l.sold_date desc, l.id limit ${MAX_ROWS}`)) as unknown as { id: string; street: string | null; suburb: string; sold_price: string | null; sold_date: Date | string; bedrooms: number | null }[];
        return { key, title, rows: rows.map((r) => ({ text: [r.street, r.suburb].filter(Boolean).join(', '), detail: `${r.sold_price === null ? 'Sold, price not disclosed' : `Sold ${AUD.format(Number(r.sold_price))}`} · ${day.format(new Date(r.sold_date))}` })) };
      }
      case 'price_reduced':
      case 'long_campaign': {
        const o = await findOpportunities(db, { ...area, priceTo: q.priceTo ?? null, bedrooms: q.bedrooms ?? null, propertyType: q.propertyType ?? null, signals: [key] });
        const rows = o.homes.flatMap((h) =>
          h.signals
            // A reduction is news only once: since the last report. A long campaign is a standing fact.
            .filter((s) => s.kind !== 'price_reduced' || s.on > since)
            .map((s) => ({ text: h.address, detail: signalLine(s), href: `/listing/${h.listingId}` })),
        );
        return { key, title, rows: rows.slice(0, MAX_ROWS), ...(rows.length ? {} : o.emptyWhy[key] ? { note: o.emptyWhy[key] } : {}) };
      }
      case 'suburb_figures': {
        const p = q.suburb && q.state ? await suburbProfile(db, { state: q.state, suburb: q.suburb }) : null;
        if (!p) return { key, title, rows: [], note: 'Needs a suburb and its state.' };
        return {
          key,
          title: `${p.suburb} on this site`,
          rows: [
            { text: 'For sale now', detail: String(p.forSale) },
            { text: 'Median sold price, 12 months', detail: p.medianSold ? `${AUD.format(p.medianSold.value)} (${p.medianSold.sales} sales)` : `Not enough sales (${p.salesInWindow})` },
            ...(p.medianDays ? [{ text: 'Median days on the market', detail: `${p.medianDays.value} days` }] : []),
          ],
        };
      }
      case 'open_homes': {
        // The search's homes (when it has an area) and the buyer's shortlist: public, open times only, the next 7 days.
        const searchIds = q.suburb || q.state ? (await deps.search(input.runtimeQuery)).map((l) => l.id) : [];
        const rows = (await db.execute(sql`
          select i.starts_at, i.ends_at, l.id, ${STREET} as street, p.suburb
          from inspection i join listing l on l.id = i.listing_id join property p on p.id = l.property_id
          where i.kind = 'open' and i.starts_at > ${input.now.toISOString()}::timestamptz and i.starts_at < ${new Date(input.now.getTime() + 7 * 86_400_000).toISOString()}::timestamptz
            and l.status = ${PUBLIC_STATUS} and l.agency_id not in ${SUSPENDED_AGENCY_IDS}
            and (l.id in (select s.listing_id from shortlist s where s.user_id = ${input.userId})${searchIds.length ? sql` or l.id in ${searchIds}` : sql``})
          order by i.starts_at, l.id limit ${MAX_ROWS}`)) as unknown as { starts_at: Date | string; ends_at: Date | string; id: string; street: string | null; suburb: string }[];
        return { key, title, rows: rows.map((r) => ({ text: [r.street, r.suburb].filter(Boolean).join(', '), detail: when.format(new Date(r.starts_at)), href: `/listing/${r.id}` })) };
      }
      case 'watched': {
        const rows = (await db.execute(sql`
          select e.text, e.happened_at, p.id as property_id, ${STREET} as street, p.suburb
          from property_watch_event e join property p on p.id = e.property_id
          where e.user_id = ${input.userId} and e.happened_at > ${since.toISOString()}::timestamptz
          order by e.happened_at desc, e.id limit ${MAX_ROWS}`)) as unknown as { text: string; happened_at: Date | string; property_id: string; street: string | null; suburb: string }[];
        return { key, title, rows: rows.map((r) => ({ text: [r.street, r.suburb].filter(Boolean).join(', '), detail: `${day.format(new Date(r.happened_at))} — ${r.text}`, href: `/property/${r.property_id}` })), ...(rows.length ? {} : { note: 'Nothing changed at the addresses you watch.' }) };
      }
      case 'for_you': {
        const x = await forYou(db, { userId: input.userId });
        if (x.state !== 'ready') return { key, title, rows: [], note: x.state === 'profile_off' ? consumerSkillOffMessage('personal_profile', 'switched_off') : 'Your profile has no suburbs yet, so there is nothing to suggest from.' };
        const fresh = x.homes.filter((h) => !before.has(h.listingId));
        for (const h of x.homes) newListingIds.add(h.listingId);
        return { key, title, rows: fresh.slice(0, MAX_ROWS).map((h) => ({ text: h.address, detail: [facts(h.bedrooms, h.propertyType), h.price, h.differenceText].filter(Boolean).join(' · '), href: `/listing/${h.listingId}` })) };
      }
      case 'compare': {
        const { count, order } = step as Exclude<TaskStep, string>;
        const byPrice = order === 'price_asc' || order === 'price_desc';
        let ids: string[];
        let note: string | undefined;
        if (order === 'reduced') {
          const o = await findOpportunities(db, { ...area, priceTo: q.priceTo ?? null, bedrooms: q.bedrooms ?? null, propertyType: q.propertyType ?? null, signals: ['price_reduced'] });
          ids = o.homes.map((h) => h.listingId);
          note = q.channel === 'rent' ? 'Price cuts are recorded for homes for sale only.' : o.emptyWhy.price_reduced;
          if (q.channel === 'rent') ids = [];
        } else {
          const found = await deps.search({ ...input.runtimeQuery, sort: order });
          // Ordered by price, a home with none has no place in the order: left out, and said.
          const priced = byPrice ? found.filter((l) => (l.priceFrom ?? l.rentPw) !== null) : found;
          ids = priced.map((l) => l.id);
          const without = found.length - priced.length;
          if (without) note = `${without === 1 ? '1 home gives' : `${without} homes give`} no price in figures, so ${without === 1 ? 'it is' : 'they are'} not in this order.`;
        }
        const homes = await homeRows(db, ids.slice(0, count), 'home');
        const n = (v: number | null, unit = '') => (v === null ? '–' : `${v}${unit}`);
        return {
          key,
          title: homes.length ? `${homes.length} ${homes.length === 1 ? 'home' : 'homes side by side'}` : title,
          columns: ['Price', 'Beds', 'Baths', 'Cars', 'Land', 'Days listed'],
          rows: homes.map((h) => ({
            text: h.address,
            href: `/listing/${h.listingId}`,
            detail: [h.price, h.bedrooms !== null && `${h.bedrooms} bed`, h.bathrooms !== null && `${h.bathrooms} bath`, h.carSpaces !== null && `${h.carSpaces} car`, h.landAreaSqm !== null && `${h.landAreaSqm} m² land`, h.daysOnMarket !== null && `listed ${h.daysOnMarket} days`].filter(Boolean).join(' · '),
            cells: [h.price, n(h.bedrooms), n(h.bathrooms), n(h.carSpaces), n(h.landAreaSqm, ' m²'), n(h.daysOnMarket)],
          })),
          ...(note ? { note } : homes.length ? {} : { note: 'No homes match this search now.' }),
        };
      }
    }
  };

  const sections: ReportSection[] = [];
  for (const step of input.sections) sections.push(await read(step));
  const news = sections.filter((s) => NEWS_SECTIONS.has(s.key) && !s.skipped);
  // A report of standing facts only (figures, long campaigns) is always worth sending: there is no "new" to wait for.
  const hasNews = news.length ? news.some((s) => s.rows.length) : sections.some((s) => s.rows.length);
  return { sections: sections.map((s) => ({ ...s, title: `${s.title}${NEWS_SECTIONS.has(s.key) && !s.skipped ? ` · ${s.rows.length}` : ''}` })), hasNews, newListingIds: [...newListingIds] };
}
