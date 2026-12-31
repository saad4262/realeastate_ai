import { ratings, type Rating } from '@repo/core/site-reviews';
import { liveSiteAds, type PublicSiteAd } from '@repo/core/site-ads';
import { agencyPage, agentPage, directoryListings, type AgencyPage, type AgentPage, type DirectoryKind, type DirectoryListing } from '@repo/core/listings';
import { unstable_cache } from 'next/cache';
import {
  findLocalAgencies,
  liveSuburbsNamed,
  findLocalAgents,
  searchOpenInspections,
  searchPublicPins,
  type PublicLocalAgency,
  type PublicOpenTime,
  type PublicPin,
  getOffMarketProperty,
  getPublicListing,
  getListingPage,
  type ListingPageListing,
  listingAgentCards,
  listingInspections,
  propertyTimeline,
  liveListingIdForProperty,
  formerListingDestination,
  nearbyMarket,
  recentSalesPage,
  searchFacets,
  searchPublicListingsPage,
  nearbySuburbs,
  suburbPicks,
  type OffMarketProperty,
  type PublicAgentCard,
  type PublicInspection,
  type PublicListing,
  type PublicListingSummary,
  type PublicTimelineEntry,
  type PublicSearchQuery,
  type PublicLocalAgent,
  type PublicNearbySuburb,
  type SearchFacets,
  type NearbyMarket,
  type NearbyMarketQuery,
  type RecentSalesPage,
  type RecentSalesQuery,
} from '@repo/core/listings';
import { listingPhotos, type ListingPhoto } from '@repo/core/media';
import { resolvePlace } from '@repo/core/geo';
import type { ResolvedPlace } from '@repo/core/geo/schema';
import { dueDiligenceRecords, type RecordFact } from '@repo/core/due-diligence';
import { comparables, homeRows, researchData, suburbProfile, type BuyerType, type Comparable, type HomeRow, type ResearchAsk, type SuburbProfile } from '@repo/core/research';
import { similarHomes, type Suggestion } from '@repo/core/discovery';
import { listingExtras, type ListingExtras } from '@repo/core/media';
import {
  FOOTPRINT_SOURCE,
  hasSitePlanSource,
  landAndZoning,
  LOT_SOURCES,
  lotAt,
  buildingAt,
  siteFigures,
  zoningAt,
  zoningSubject,
  type LandAndZoning,
  type LotAnswer,
  type SitePlan,
  type ZoningAnswer,
  type ZoningSubject,
} from '@repo/core/development';
import { homesThatLookLike, type LookAsk, type LookResult } from '@repo/core/visual-search';
import { imageEmbedderFromEnv } from '@repo/ai/visual-embed';
import { getWebDb } from './db';

/**
 * What the public site reads, and how long it may remember the answer.
 *
 * The database is a region away, so every read here is roughly 200 ms of
 * waiting. Before this the consumer site cached nothing at all: a suburb list
 * that changes when an agency publishes its first listing in a new suburb was
 * being fetched on every page view, by every visitor.
 *
 * The rule applied throughout: cache what rarely changes for a long time,
 * cache what changes on publish behind a tag, and invalidate that tag the
 * moment a listing moves. `revalidate` is the safety net for when the
 * invalidation does not arrive, not the mechanism.
 */

/** Everything a published listing appears in. Cleared by /api/revalidate. */
export const LISTINGS_TAG = 'listings';

/**
 * A key the cache can actually tell apart.
 *
 * unstable_cache builds its key from the arguments, and two searches differing
 * only in radius must not share an entry. Sorting the keys means the same
 * search written two ways is still one entry.
 */
function queryKey(query: PublicSearchQuery): string {
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(query)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  );
}

/**
 * Search results.
 *
 * Thirty seconds, because this is the read a visitor refreshes when they are
 * waiting for something to appear, and being wrong here is what makes a portal
 * look broken. The tag is what normally clears it — within a second of an
 * agent publishing — and the TTL only matters if that call never arrives.
 *
 * next.config.ts derives experimental.staleTimes.dynamic from this number. The
 * client router cache must never outlive the data cache behind it, or a Back
 * button can show something a fresh render would not. Change this and change
 * that, in the same commit.
 */
/**
 * Bring a Date back from the cache.
 *
 * `unstable_cache` serialises whatever it is given to JSON and parses it back
 * out, so every Date that goes into it comes out as an ISO STRING while the
 * type still says Date. Nothing caught it for months because nothing rendered
 * a date — the first thing that did, `listedLabel`, died on
 * `publishedAt.getTime is not a function`.
 *
 * This is the third shape of the same bug in this codebase: a value whose
 * runtime type does not match its declared one, at a boundary TypeScript
 * cannot see across (bigint counts as strings, numeric as strings, now dates).
 * Fixed where the lie is created rather than by teaching every consumer to
 * expect either — a helper that accepts `Date | string` spreads the boundary
 * through the whole app.
 */
function reviveDate(value: Date | string | null): Date | null {
  if (value === null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** A search row's three dates. `?? null`: a row cached before ADR 0123 has no open or auction time. */
function reviveSummary(r: PublicListingSummary): PublicListingSummary {
  return {
    ...r,
    publishedAt: reviveDate(r.publishedAt),
    nextOpenAt: reviveDate(r.nextOpenAt ?? null),
    auctionAt: reviveDate(r.auctionAt ?? null),
  };
}

/**
 * Run a cached read, and on a failure answer `fallback` for THIS request only. The catch must sit outside
 * `unstable_cache`: a fallback returned inside it is stored like an answer (cachedSearch learnt this), so one
 * database blip became "no history", "no such place" or a 404 for the whole TTL — a day for cachedPlace.
 */
async function uncached<T, F>(run: () => Promise<T>, fallback: F, what: string): Promise<T | F> {
  try {
    return await run();
  } catch (err) {
    console.error(`[cache] ${what} failed`, err instanceof Error ? err.message : err);
    return fallback;
  }
}

/**
 * The admin's live ads beside /search and /sold (ADR 0147). Under the listings tag, so an admin's save clears it
 * through `revalidateWeb`; the 5 minutes only bound a missed hint. `[]` on a failure: the slots show placeholders.
 */
export async function cachedSiteAds(): Promise<PublicSiteAd[]> {
  const run = unstable_cache(() => liveSiteAds(getWebDb()), ['site-ads'], { tags: [LISTINGS_TAG], revalidate: 300 });
  return uncached(run, [], 'site-ads');
}

export async function cachedSearch(query: PublicSearchQuery): Promise<{
  rows: PublicListingSummary[];
  /** How many matched in total, not how many are on this page. */
  total: number;
  down: boolean;
}> {
  const run = unstable_cache(
    async () => {
      const { rows, total } = await searchPublicListingsPage(getWebDb(), query);
      return { rows, total, down: false };
    },
    ['search', queryKey(query)],
    { tags: [LISTINGS_TAG], revalidate: 30 },
  );
  try {
    const result = await run();
    return {
      ...result,
      rows: result.rows.map(reviveSummary),
    };
  } catch (err) {
    // The public site stays up without the database; it just has nothing to
    // show. A search that 500s is worse than one with no results under it.
    // Caught outside the cache: a failure caught inside was stored, and showed
    // every visitor "unavailable" for 30 seconds, with nothing in the logs.
    console.error('[search] failed', err instanceof Error ? err.message : err);
    return { rows: [], total: 0, down: true };
  }
}

/** The live suburbs a typed word names exactly (/search's keyword → suburb, 2026-12-21). None when the read fails. */
export async function cachedSuburbsNamed(word: string): Promise<{ suburb: string; state: string }[]> {
  const run = unstable_cache(() => liveSuburbsNamed(getWebDb(), word), ['suburbs-named', word.trim().toLowerCase()], {
    tags: [LISTINGS_TAG],
    revalidate: 300,
  });
  return uncached(run, [], 'suburbs-named');
}

/** The Map view's pins (ADR 0123). Same TTL and tag as the list, so the two views agree. */
export async function cachedPins(
  query: PublicSearchQuery,
): Promise<{ pins: PublicPin[]; total: number; down: boolean }> {
  const run = unstable_cache(
    async () => ({ ...(await searchPublicPins(getWebDb(), query)), down: false }),
    ['search-pins', queryKey(query)],
    { tags: [LISTINGS_TAG], revalidate: 30 },
  );
  return uncached(run, { pins: [], total: 0, down: true }, 'search-pins');
}

/** The Inspections view's open times for one day (ADR 0123). Same TTL as the list. */
export async function cachedOpenInspections(
  query: PublicSearchQuery,
  window: { from: Date; to: Date },
): Promise<{ rows: PublicOpenTime[]; down: boolean }> {
  const run = unstable_cache(
    async () => ({ rows: await searchOpenInspections(getWebDb(), query, window), down: false }),
    ['search-open-times', queryKey(query), window.from.toISOString(), window.to.toISOString()],
    { tags: [LISTINGS_TAG], revalidate: 30 },
  );
  const result = await uncached(run, { rows: [], down: true }, 'search-open-times');
  return {
    ...result,
    rows: result.rows.map((r) => ({
      ...r,
      startsAt: reviveDate(r.startsAt) as Date,
      endsAt: reviveDate(r.endsAt) as Date,
      listing: reviveSummary(r.listing),
    })),
  };
}

/** One listing, for the detail page. Tagged per id so an edit clears only it. */

/**
 * The three reads that sit beside a listing on its page.
 *
 * Tagged exactly like the listing itself, so publishing or editing clears the
 * page whole rather than leaving yesterday's inspection times beside today's
 * price. The page starts all four together, so this is one round trip's
 * latency rather than four.
 */
export async function cachedInspections(listingId: string): Promise<PublicInspection[]> {
  const run = unstable_cache(
    async () => {
      return await listingInspections(getWebDb(), listingId);
    },
    ['inspections', listingId],
    { tags: [LISTINGS_TAG, `listing:${listingId}`], revalidate: 60 },
  );
  const rows = await uncached(run, [], 'inspections');
  // Dropped rather than defaulted: both columns are NOT NULL, so a row whose
  // dates will not revive is corrupt, and a corrupt inspection rendered as
  // 1 January 1970 is worse than one not shown.
  return rows.flatMap((r) => {
    const startsAt = reviveDate(r.startsAt);
    const endsAt = reviveDate(r.endsAt);
    return startsAt && endsAt ? [{ ...r, startsAt, endsAt }] : [];
  });
}

export async function cachedAgentCards(listingId: string): Promise<PublicAgentCard[]> {
  const run = unstable_cache(
    async () => {
      return await listingAgentCards(getWebDb(), listingId);
    },
    ['agent-cards', listingId],
    { tags: [LISTINGS_TAG, `listing:${listingId}`], revalidate: 60 },
  );
  return uncached(run, [], 'agent-cards');
}

/**
 * Keyed by the PROPERTY, and tagged with the global listings tag rather than
 * one listing's — a sale recorded against a neighbouring listing changes this
 * address's history without touching the listing being viewed.
 */
export async function cachedTimeline(propertyId: string): Promise<PublicTimelineEntry[]> {
  const run = unstable_cache(
    async () => {
      return await propertyTimeline(getWebDb(), propertyId);
    },
    ['timeline', propertyId],
    { tags: [LISTINGS_TAG], revalidate: 60 },
  );
  const rows = await uncached(run, [], 'timeline');
  return rows.map((r) => ({
    ...r,
    soldDate: reviveDate(r.soldDate),
    publishedAt: reviveDate(r.publishedAt),
  }));
}

/**
 * "What our records show" for Due-Diligence AI (ADR 0080, C2). Strings only, so the JSON round trip changes
 * nothing. An hour, under the listings tag: an edited price or a recorded sale clears it at once through
 * `revalidateWeb`; the hour only bounds how stale "N days on the market" may be.
 *
 * `null` on a database failure, never `[]` — an empty list would tell a buyer this address has no history.
 */
export async function cachedDueDiligence(propertyId: string, listingId: string | null): Promise<RecordFact[] | null> {
  const run = unstable_cache(
    async () => {
      return await dueDiligenceRecords(getWebDb(), propertyId, listingId);
    },
    ['due-diligence', propertyId, listingId ?? '-'],
    { tags: [LISTINGS_TAG], revalidate: 3600 },
  );
  return uncached(run, null, 'due-diligence');
}

/**
 * C5 research reads (ADR 0080): a suburb, homes side by side, one home's comparables. Public data only — the core
 * readers apply the public filter — under the listings tag for an hour, so an edited listing or a sale clears them.
 * `null` on a database failure, never an empty result that would read as "nothing here".
 */
function dated<T>(value: T): T {
  // unstable_cache JSON round-trips: revive the Date fields these shapes carry.
  return JSON.parse(JSON.stringify(value), (k, v) => (k === 'soldOn' && typeof v === 'string' ? new Date(v) : v)) as T;
}

export async function cachedSuburbProfile(state: string, suburb: string): Promise<SuburbProfile | null | 'down'> {
  const run = unstable_cache(
    async () => {
      return await suburbProfile(getWebDb(), { state, suburb });
    },
    ['suburb-profile', state.toUpperCase(), suburb.toLowerCase()],
    { tags: [LISTINGS_TAG], revalidate: 3600 },
  );
  const out = await uncached(run, 'down' as const, 'suburb-profile');
  return out && out !== 'down' ? dated(out) : out;
}

export async function cachedHomeRows(ids: readonly string[], buyer: BuyerType): Promise<HomeRow[] | null> {
  const run = unstable_cache(
    async () => {
      return await homeRows(getWebDb(), ids, buyer);
    },
    ['home-rows', buyer, ...ids],
    { tags: [LISTINGS_TAG], revalidate: 3600 },
  );
  return uncached(run, null, 'home-rows');
}

export async function cachedComparables(listingId: string): Promise<Comparable[] | null> {
  const run = unstable_cache(
    async () => {
      const [home] = await homeRows(getWebDb(), [listingId], 'home');
      return home ? await comparables(getWebDb(), home) : [];
    },
    ['comparables', listingId],
    { tags: [LISTINGS_TAG], revalidate: 3600 },
  );
  return uncached(run, null, 'comparables');
}

/**
 * Discovery AI's Similar homes for one public listing (ADR 0080, C7 decision 1): the listing's own details, nothing
 * about the visitor, so one cached list serves everyone. Null when it could not be read; [] when there is none.
 */
export async function cachedSimilarHomes(listingId: string): Promise<Suggestion[] | null> {
  const run = unstable_cache(
    async () => {
      return (await similarHomes(getWebDb(), listingId))?.homes ?? [];
    },
    ['similar-homes', listingId],
    { tags: [LISTINGS_TAG], revalidate: 3600 },
  );
  return uncached(run, null, 'similar-homes');
}

/** Immersive (ADR 0080, C9): a public listing's floorplans, video and tour links. Null when they could not be read. */
export async function cachedListingExtras(listingId: string): Promise<ListingExtras | null> {
  const run = unstable_cache(
    async () => {
      return await listingExtras(getWebDb(), listingId);
    },
    ['listing-extras', listingId],
    { tags: [LISTINGS_TAG, `listing:${listingId}`], revalidate: 3600 },
  );
  return uncached(run, null, 'listing-extras');
}

/**
 * Property Development (ADR 0080, C9 decisions 4, 7): the panel for a PUBLIC property — the caller has shown it is.
 * `listingId` on a listing's page (its own ad's land size), null on /property/<id> (the newest ad's, as that page shows).
 * Two caches, because they go stale differently. The subject (state, map point, the ad's land size) is ours: an hour
 * under the listings tag, so an edited ad clears it. The zone is the state's, kept 30 days per state and point
 * (decision 4) — a moved pin is a new key, so a new lookup. An "unavailable" answer is thrown out of the cache rather
 * than kept for a month. Null when our own database could not be read.
 */
export async function cachedLandAndZoning(propertyId: string, listingId: string | null): Promise<LandAndZoning | null> {
  let subject: ZoningSubject | null;
  try {
    subject = await unstable_cache(() => zoningSubject(getWebDb(), propertyId, listingId), ['zoning-subject', propertyId, listingId ?? '-'], { tags: [LISTINGS_TAG], revalidate: 3600 })();
  } catch {
    return null;
  }
  if (!subject) return null;
  const { state, at } = subject;
  let zoning: ZoningAnswer;
  try {
    zoning = await unstable_cache(
      async () => {
        const z = await zoningAt(getWebDb(), state, at);
        if (z.status === 'unavailable') throw new Error('zoning unavailable');
        return z;
      },
      ['zoning-at', state, at ? `${at.lat},${at.lng}` : '-'],
      { tags: ['zoning'], revalidate: 30 * 24 * 3600 },
    )();
  } catch {
    zoning = { status: 'unavailable' };
  }
  return landAndZoning(subject, zoning);
}

export type SitePlanAnswer = { status: 'found'; plan: SitePlan } | { status: 'none_here' } | { status: 'unavailable' };

/**
 * The site plan (ADR 0149) at a map point. Where the state has an open cadastre, the lot: the state's answer kept 30
 * days per point like the zone, the figures and outlines ours, a day, so a footprint load shows by the next day.
 * Everywhere else, or when no lot is under the point (a road, a new estate), the building outline alone, a day.
 * "Unavailable" is thrown out of the cache rather than kept. Public data only: the caller needs no proof the property
 * is public, which is why the unlisted-address page may show it.
 */
export async function cachedSitePlan(state: string, at: { lat: number; lng: number }): Promise<SitePlanAnswer> {
  const key = `${at.lat.toFixed(6)},${at.lng.toFixed(6)}`;
  if (hasSitePlanSource(state)) {
    let lot: LotAnswer;
    try {
      lot = await unstable_cache(
        async () => {
          const a = await lotAt(state, at);
          if (a.status === 'unavailable') throw new Error('lot unavailable');
          return a;
        },
        ['site-lot', state, key],
        { tags: ['site-plan'], revalidate: 30 * 24 * 3600 },
      )();
    } catch {
      return { status: 'unavailable' };
    }
    if (lot.status === 'found') {
      const found = lot.lot;
      try {
        const figures = await unstable_cache(() => siteFigures(getWebDb(), found), ['site-figures', state, key], { tags: ['site-plan'], revalidate: 24 * 3600 })();
        return { status: 'found', plan: { ...found, ...figures, state, source: LOT_SOURCES[state], footprintSource: FOOTPRINT_SOURCE } };
      } catch {
        return { status: 'unavailable' };
      }
    }
  }
  try {
    const b = await unstable_cache(() => buildingAt(getWebDb(), at), ['site-building', key], { tags: ['site-plan'], revalidate: 24 * 3600 })();
    if (!b) return { status: 'none_here' };
    return { status: 'found', plan: { ...b, ref: null, landSqm: null, coveragePct: null, state, source: null, footprintSource: FOOTPRINT_SOURCE } };
  } catch {
    return { status: 'unavailable' };
  }
}

/**
 * Visual Search (ADR 0080, C9 decisions 9–11): one ask's results, an hour under the listings tag — a listing going off
 * the market clears it — so the same words cost one query embedding an hour, not one per visitor. "unavailable" (no
 * key, Voyage down, the database down) is thrown out of the cache rather than kept.
 */
export async function cachedLook(ask: LookAsk): Promise<LookResult> {
  try {
    return await unstable_cache(
      async () => {
        const out = await homesThatLookLike(getWebDb(), ask, { embedder: imageEmbedderFromEnv(getWebDb()) });
        if (out.status === 'unavailable') throw new Error('visual search unavailable');
        return out;
      },
      ['look', JSON.stringify(ask)],
      { tags: [LISTINGS_TAG], revalidate: 3600 },
    )();
  } catch {
    return { status: 'unavailable' };
  }
}

/** The guide's research reader: the same records, thrown on failure so the guide says the database could not be reached. */
export async function cachedResearchData(ask: ResearchAsk) {
  const key = ask.kind === 'suburb' ? [ask.state.toUpperCase(), ask.suburb.toLowerCase()] : ask.kind === 'compare' ? [ask.buyer, ...ask.listingIds] : [ask.listingId];
  const run = unstable_cache(async () => researchData(getWebDb(), ask), ['research-data', ask.kind, ...key], { tags: [LISTINGS_TAG], revalidate: 3600 });
  return run();
}

export async function cachedListing(id: string): Promise<PublicListing | null> {
  const run = unstable_cache(
    async () => {
      return await getPublicListing(getWebDb(), id);
    },
    ['listing', id],
    { tags: [LISTINGS_TAG, `listing:${id}`], revalidate: 60 },
  );
  const row = await uncached(run, null, 'listing');
  return row && { ...row, publishedAt: reviveDate(row.publishedAt) };
}

/**
 * The listing page's read (DETAIL-PAGES-PLAN step 2): live or sold, under the same tags as cachedListing so a
 * publish, an edit or a sale clears it. Dates come back as strings from the cache and are revived here.
 */
export async function cachedListingPage(id: string): Promise<ListingPageListing | null> {
  const run = unstable_cache(
    async () => {
      return await getListingPage(getWebDb(), id);
    },
    ['listing-page', id],
    { tags: [LISTINGS_TAG, `listing:${id}`], revalidate: 60 },
  );
  const row = await uncached(run, null, 'listing-page');
  return (
    row && {
      ...row,
      publishedAt: reviveDate(row.publishedAt),
      soldDate: reviveDate(row.soldDate),
      availableFrom: reviveDate(row.availableFrom),
      auctionAt: reviveDate(row.auctionAt),
      nextOpenAt: reviveDate(row.nextOpenAt),
    }
  );
}

/**
 * What has recently sold in an area, for the guide.
 *
 * Tagged with the global listings tag: recording a sale changes this answer,
 * and the console always clears that tag when it does. 300 seconds rather than
 * the search's 30 — a completed sale does not change, so the only thing a
 * shorter window buys is a newly recorded one appearing sooner, and five
 * minutes is soon enough for a market question.
 *
 * `since` is part of the key as an ISO day, not a timestamp. The tool computes
 * it from the clock, so a raw Date would make every single call a cache miss
 * while still describing the same window.
 */
function salesKey(query: RecentSalesQuery): string[] {
  // The whole query, so a filter added later cannot be left out of the key and
  // served another filter's answer. Only `since` is cut to its day (above).
  return [JSON.stringify({ ...query, since: query.since?.toISOString().slice(0, 10) })];
}

/** A page of sales with its total, for /sold. Same read, same cache rules. */
export async function cachedRecentSalesPage(
  query: RecentSalesQuery,
): Promise<RecentSalesPage> {
  const run = unstable_cache(
    async () => {
      return await recentSalesPage(getWebDb(), query);
    },
    ['recent-sales-page', ...salesKey(query)],
    { tags: [LISTINGS_TAG], revalidate: 300 },
  );
  const page = await uncached(run, { rows: [], total: 0 }, 'recent-sales-page');
  return {
    ...page,
    rows: page.rows.map((r) => ({ ...r, soldDate: reviveDate(r.soldDate) as Date })),
  };
}

export async function cachedRecentSales(query: RecentSalesQuery): Promise<RecentSalesPage> {
  const run = unstable_cache(
    async () => {
      // The paged form, so the guide's panel can say "View all N sold" with a
      // real N. `recentSales` alone would have made that figure a guess.
      return await recentSalesPage(getWebDb(), query);
    },
    ['recent-sales', ...salesKey(query)],
    { tags: [LISTINGS_TAG], revalidate: 300 },
  );
  const page = await uncached(run, { rows: [], total: 0 }, 'recent-sales');
  // unstable_cache JSON round-trips, so soldDate comes back an ISO string
  // while the type still says Date.
  return {
    ...page,
    rows: page.rows.map((r) => ({ ...r, soldDate: reviveDate(r.soldDate) as Date })),
  };
}

/**
 * The property behind an off-market page.
 *
 * Tagged with the global listings tag and NOT `property:<id>`, for the same
 * reason `cachedTimeline` is: what makes this page exist or stop existing is a
 * listing's status changing, and the listing that changes need not be one this
 * page has ever named. Recording a sale is exactly that — the moment
 * /listing/<id> starts 404ing and this page starts answering — and
 * `revalidateWeb` always clears the global tag, so one console action covers
 * both sides of the swap.
 *
 * `null` on a database failure, like `cachedListing`, so a blip renders a 404
 * rather than a 500. It also means a blip cannot accidentally publish the
 * history: the gate failing closed is the safe direction here.
 */
export async function cachedOffMarketProperty(
  propertyId: string,
): Promise<OffMarketProperty | null> {
  const run = unstable_cache(
    async () => {
      return await getOffMarketProperty(getWebDb(), propertyId);
    },
    ['off-market-property', propertyId],
    { tags: [LISTINGS_TAG], revalidate: 60 },
  );
  // No Date fields on this shape, so nothing to revive.
  return await uncached(run, null, 'off-market-property');
}

/**
 * The live listing at an address, for `/property/<id>` to hand off to once the
 * address is re-listed. Same tag and same reasoning as `cachedOffMarketProperty`
 * — the two flip together when a listing goes live — and null on a failure,
 * which leaves the page a 404 rather than a 500.
 */
export async function cachedLiveListingId(propertyId: string): Promise<string | null> {
  const run = unstable_cache(
    async () => {
      return await liveListingIdForProperty(getWebDb(), propertyId);
    },
    ['live-listing-for-property', propertyId],
    { tags: [LISTINGS_TAG], revalidate: 60 },
  );
  return await uncached(run, null, 'live-listing-for-property');
}

/**
 * Where an old listing URL goes once its ad is no longer live. Same tag as the
 * rest of the swap; null on a failure (a malformed id included) so the page
 * falls back to its 404 rather than a 500.
 */
export async function cachedFormerListingDestination(listingId: string): Promise<string | null> {
  const run = unstable_cache(
    async () => {
      return await formerListingDestination(getWebDb(), listingId);
    },
    ['former-listing-destination', listingId],
    { tags: [LISTINGS_TAG], revalidate: 60 },
  );
  return await uncached(run, null, 'former-listing-destination');
}

/**
 * Everything the search filters may offer, from what is actually listed.
 *
 * ONE call and one query, where this used to be two — and where the obvious
 * shape would now be six. Beds, baths, car spaces, property types, price
 * bounds and the suburb list all come out of the same statement, split by
 * channel, because this is on the first paint of the home page, the search
 * page and the chat, and the database is a region away.
 *
 * Five minutes and the listings tag. These change when an agency publishes in
 * a new suburb or lists the first four-bedroom house, which is not often, and
 * a publish clears the tag within a second either way.
 */
const EMPTY_CHANNEL = {
  total: 0,
  bedrooms: [] as number[],
  bathrooms: [] as number[],
  carSpaces: [] as number[],
  propertyTypes: [] as string[],
  priceMin: null,
  priceMax: null,
};

export async function cachedFacets(): Promise<SearchFacets> {
  const run = unstable_cache(
    async () => {
      return await searchFacets(getWebDb());
    },
    ['facets'],
    { tags: [LISTINGS_TAG], revalidate: 300 },
  );
  // The filters lose their options; the search still runs, and every
  // control falls back to "Any".
  return uncached(run, { sale: { ...EMPTY_CHANNEL }, rent: { ...EMPTY_CHANNEL }, suburbs: [] as string[] } satisfies SearchFacets, 'facets');
}

/**
 * The two lists the property chat shows the model.
 *
 * Derived from the same cached facets rather than queried again: the model is
 * told which suburbs and property types exist so it cannot invent one, and
 * that is a strict subset of what the filters already know. Property types are
 * unioned across channels — a renter asking for a townhouse should not be told
 * townhouses do not exist because only sale listings have one.
 */
export async function cachedFilterOptions(): Promise<{
  suburbs: string[];
  propertyTypes: string[];
}> {
  const facets = await cachedFacets();
  return {
    suburbs: facets.suburbs,
    propertyTypes: [
      ...new Set([...facets.sale.propertyTypes, ...facets.rent.propertyTypes]),
    ].sort((a, b) => a.localeCompare(b)),
  };
}

/**
 * A place, for centring a radius search.
 *
 * Already cached in Postgres (`place_cache`), but that is still a round trip to
 * another region on every radius search — measured at about 400 ms of the
 * 1.3 s such a search took. Suburb centres do not move, so this one is cached
 * for a day and carries no tag: nothing an agent does can change where
 * Pakenham is.
 */
export async function cachedPlace(query: string): Promise<ResolvedPlace | null> {
  const run = unstable_cache(
    async () => {
      return await resolvePlace(getWebDb(), query);
    },
    ['place', query.toLowerCase()],
    { revalidate: 86_400 },
  );
  return uncached(run, null, 'place');
}

/**
 * Suburbs near the search (Step 4 keeps it). Cached for five minutes behind the listings tag; a failure costs the
 * panel, never the results beside it.
 */
export async function cachedNearbySuburbs(scope: {
  suburb?: string;
  state?: string;
  channel?: PublicSearchQuery['channel'];
  near?: PublicSearchQuery['near'];
  exclude?: string[];
}): Promise<PublicNearbySuburb[]> {
  const run = unstable_cache(
    async () => {
      return await nearbySuburbs(getWebDb(), scope);
    },
    [
      'nearby-suburbs',
      scope.suburb?.toLowerCase() ?? '',
      scope.state ?? '',
      scope.channel ?? '',
      // The centre is part of the key: the same suburb searched with a
      // different radius is drawn from the same point, but a street-address
      // search is not, and two of those must not share an entry.
      scope.near ? `${scope.near.lat},${scope.near.lng}` : '',
      (scope.exclude ?? []).map((s) => s.toLowerCase()).sort().join('|'),
    ],
    { tags: [LISTINGS_TAG], revalidate: 300 },
  );
  return uncached(run, [] as PublicNearbySuburb[], 'nearby-suburbs');
}

/** The search sidebar's Popular / Cheapest panels (DETAIL-PAGES-PLAN step 4): five minutes behind the listings tag. */
export async function cachedSuburbPicks(
  scope: { suburb: string; state?: string; channel?: PublicSearchQuery['channel']; newBuild?: boolean },
  kind: 'popular' | 'cheapest',
): Promise<PublicListingSummary[]> {
  const run = unstable_cache(
    async () => {
      return await suburbPicks(getWebDb(), scope, kind);
    },
    ['suburb-picks', kind, scope.suburb.toLowerCase(), scope.state ?? '', scope.channel ?? '', scope.newBuild ? 'new' : ''],
    { tags: [LISTINGS_TAG], revalidate: 300 },
  );
  const rows = await uncached(run, [] as PublicListingSummary[], 'suburb-picks');
  return rows.map((r) => ({ ...r, publishedAt: reviveDate(r.publishedAt), auctionAt: reviveDate(r.auctionAt), nextOpenAt: reviveDate(r.nextOpenAt) }));
}

/**
 * A listing's photos, for the gallery.
 *
 * Tagged per listing exactly like the row itself, so uploading or deleting a
 * photo clears this page and nothing else the moment the console calls
 * /api/revalidate. Without the tag a new photo would appear when a timer said
 * so — the same failure that made the site uncacheable before revalidation
 * existed.
 *
 * The results page does NOT use this. It gets each listing's cover key inside
 * the search statement itself, because one read per row is the N+1 that
 * query-count.test.ts refuses.
 */
export async function cachedListingPhotos(listingId: string): Promise<ListingPhoto[]> {
  const run = unstable_cache(
    async () => {
      return await listingPhotos(getWebDb(), listingId);
    },
    ['listing-photos', listingId],
    { tags: [LISTINGS_TAG, `listing:${listingId}`], revalidate: 60 },
  );
  // The gallery falls back to its placeholder. A storage or database
  // hiccup should cost the photos, not the property page.
  return uncached(run, [] as ListingPhoto[], 'listing-photos');
}

/**
 * "Cheapest near here", for the property guide.
 *
 * Cached like every other read on this route — the guide's tools are injected
 * precisely so the app decides that, and this was a direct database call for
 * one commit, which made it the only read here going to the database region
 * on every turn.
 *
 * Thirty seconds, matching cachedSearch: this answers the same question about
 * the same rows, and the two disagreeing about how stale they may be would let
 * the guide quote a listing the results panel beside it no longer shows.
 *
 * The key carries the point to six decimal places. Two offices a street apart
 * are different questions.
 */
export async function cachedNearbyMarket(query: NearbyMarketQuery): Promise<NearbyMarket> {
  const run = unstable_cache(
    async () => {
      return await nearbyMarket(getWebDb(), query);
    },
    [
      'nearby-market',
      `${query.near.lat.toFixed(6)},${query.near.lng.toFixed(6)}`,
      String(query.near.radiusKm),
      query.channel,
      query.bedrooms === undefined ? '' : String(query.bedrooms),
      query.propertyType ?? '',
      String(query.limit ?? ''),
    ],
    { tags: [LISTINGS_TAG], revalidate: 30 },
  );
  // The guide is told nothing was found rather than being handed an
  // exception mid-turn. dispatchTool turns a throw into a dead turn.
  return uncached(run, { listings: [], bySuburb: [], unpriced: 0 } satisfies NearbyMarket, 'nearby-market');
}

/**
 * The Find agents page (ADR 0099). Five minutes, like the market reads: who is
 * selling in a suburb does not change by the second, and the listings tag
 * clears it when something is published or sold.
 */
/** The Agency tab of /agents (ADR 0123). Same cache rules as the agents beside it. */
export async function cachedLocalAgencies(
  scope: Parameters<typeof findLocalAgencies>[1],
): Promise<{ agencies: PublicLocalAgency[]; down: boolean }> {
  const run = unstable_cache(
    async () => ({ agencies: await findLocalAgencies(getWebDb(), scope), down: false }),
    ['local-agencies', JSON.stringify(scope)],
    { tags: [LISTINGS_TAG], revalidate: 300 },
  );
  return uncached(run, { agencies: [], down: true }, 'local-agencies');
}

export async function cachedLocalAgents(
  scope: Parameters<typeof findLocalAgents>[1],
): Promise<{ agents: PublicLocalAgent[]; down: boolean }> {
  const run = unstable_cache(
    async () => ({ agents: await findLocalAgents(getWebDb(), scope), down: false }),
    ['local-agents', JSON.stringify(scope)],
    // Reviews too: the minimum-rating filter reads them.
    { tags: [LISTINGS_TAG, REVIEWS_TAG], revalidate: 300 },
  );
  try {
    return await run();
  } catch (err) {
    console.error('[agents] failed', err instanceof Error ? err.message : err);
    return { agents: [], down: true };
  }
}

/** Reviews' tag: a review written, edited or deleted on this site clears it (ADR 0128). */
export const REVIEWS_TAG = 'reviews';

/**
 * Stars for these agents and agencies (ADR 0128), one statement, five minutes behind the reviews tag. Maps do not
 * survive the cache, so entries go in as pairs.
 */
export async function cachedRatings(ids: { agents?: string[]; agencies?: string[] }): Promise<{ agents: Map<string, Rating>; agencies: Map<string, Rating> }> {
  const agents = [...new Set(ids.agents ?? [])].sort();
  const agencies = [...new Set(ids.agencies ?? [])].sort();
  const run = unstable_cache(
    async () => {
      const r = await ratings(getWebDb(), { agents, agencies });
      return { agents: [...r.agents], agencies: [...r.agencies] };
    },
    ['ratings', agents.join(','), agencies.join(',')],
    { tags: [REVIEWS_TAG], revalidate: 300 },
  );
  const r = await uncached(run, { agents: [], agencies: [] } as { agents: [string, Rating][]; agencies: [string, Rating][] }, 'ratings');
  return { agents: new Map(r.agents), agencies: new Map(r.agencies) };
}

/** The agency and agent pages (DETAIL-PAGES-PLAN step 6): a minute behind the listings tag, like the listing page. */
export async function cachedAgencyPage(slug: string): Promise<AgencyPage | null> {
  const run = unstable_cache(async () => agencyPage(getWebDb(), slug), ['agency-page', slug], { tags: [LISTINGS_TAG], revalidate: 60 });
  return uncached(run, null, 'agency-page');
}

export async function cachedAgentPage(slug: string): Promise<AgentPage | null> {
  const run = unstable_cache(async () => agentPage(getWebDb(), slug), ['agent-page', slug], { tags: [LISTINGS_TAG], revalidate: 60 });
  return uncached(run, null, 'agent-page');
}

export async function cachedDirectoryListings(scope: { agencyId: string } | { agentUserId: string }, kind: DirectoryKind, limit = 12): Promise<DirectoryListing[]> {
  const key = 'agencyId' in scope ? `agency:${scope.agencyId}` : `agent:${scope.agentUserId}`;
  const run = unstable_cache(async () => directoryListings(getWebDb(), scope, kind, limit), ['directory-listings', key, kind, String(limit)], { tags: [LISTINGS_TAG], revalidate: 60 });
  const rows = await uncached(run, [] as DirectoryListing[], 'directory-listings');
  return rows.map((r) => ({ ...r, publishedAt: reviveDate(r.publishedAt), soldDate: reviveDate(r.soldDate), auctionAt: reviveDate(r.auctionAt), nextOpenAt: reviveDate(r.nextOpenAt) }));
}
