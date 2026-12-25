import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import type { ListingChannel, PublicSearchQuery, SearchSort } from '@repo/core/listings';
import { nearSchema } from '@repo/core/geo/schema';
import { WebShell } from '../../../components/web-shell';
import { ResultsSearch } from '../../../components/results-search';
import { SearchBarSkeleton, ResultListSkeleton, PanelSkeleton } from '../../../components/skeletons';
import { ResultsList, ResultsSummary } from './results';
import { Refreshing, SortBar, SortingProvider, TabLinks } from './sorting';
import {
  formatLoc,
  normalisePlaces,
  placesPhrase,
  parseLoc,
  parseSearchParams,
  savedQueryToPath,
  type PlaceRef,
} from '@repo/core/listings/url';
import type { SearchPlace } from '@repo/core/listings';
import { PROPERTY_TYPES } from '@repo/core/listings/schema';
import { SaveSearch } from '../../../components/save-search';
import { BackToResults } from '../../../components/listing-detail-client';
import { ActivityBeacon } from '../../../components/activity-beacon';
import { looksSignedIn } from '../../../lib/session';
import { cachedPlace, cachedSuburbsNamed } from '../../../lib/cached';
import { portalFonts } from '../../portal-fonts';
import { suburbPath } from '../../../lib/suburb-slug';
import { ViewTabs, viewOf, type SearchView } from '../../../components/search-views';
import { MapResults, OpenTimes } from './views';
import { stateTimeZone } from '@repo/core/inspections/plan';
import { openHomeLongDay } from '@repo/core/inspections/open-home-rules';
import { instantToLocalInput, localDateTimeToInstant } from '@repo/core/time';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Search — Property Platform',
};

/**
 * Results per page.
 *
 * Was a hard limit of 48 with nothing after it — result 49 of a search was
 * unreachable, on a portal whose whole job is showing what is for sale. 24 is
 * a page people scroll rather than abandon, and the count beside it says how
 * many there are in total.
 */
const PAGE_SIZE = 24;

/** Query params are user input: anything unrecognised is dropped, not trusted. */
function num(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function channelOf(value: string | undefined): ListingChannel | undefined {
  return value === 'sale' || value === 'rent' ? value : undefined;
}

function sortOf(value: string | undefined): SearchSort | undefined {
  return value === 'price_asc' || value === 'price_desc' || value === 'newest' ? value : undefined;
}

/**
 * The searched circle, if the URL asks for one.
 *
 * All three parts are required. A radius with no centre is meaningless, and a
 * centre with no radius means the visitor asked for the suburb itself — so an
 * absent radius widens nothing rather than quietly defaulting to 5 km.
 *
 * Parsed through the same zod schema the rest of the system uses, so a
 * hand-edited ?lat=999 is dropped rather than handed to PostGIS.
 */
/** Days the Inspections view offers: today and the six after it, as YYYY-MM-DD in the searched state's time. */
const OPEN_DAYS = 7;

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function nearOf(lat: string | undefined, lng: string | undefined, radius: string | undefined) {
  if (!lat || !lng || !radius) return undefined;
  const parsed = nearSchema.safeParse({ lat, lng, radiusKm: radius });
  return parsed.success ? parsed.data : undefined;
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const one = (k: string) => {
    const v = params[k];
    return Array.isArray(v) ? v[0] : v;
  };

  /*
   * There is no cachedFacets() call here any more.
   *
   * It existed to fill the beds, price, baths, parking and type dropdowns, and
   * every one of those controls has moved into the property guide. The read is
   * still made by / and /chat; this page simply no longer needs it, which is
   * one fewer database round trip on the most-visited URL on the site.
   *
   * The smoke check "no filter option the search box offers can return zero
   * results" still runs against searchFacets directly. It is now guarding the
   * options the GUIDE offers rather than the ones a dropdown did, which is the
   * same rule about the same data.
   */

  /**
   * The same URL, read back as a saved search.
   *
   * Parsed rather than rebuilt from the local variables below, so the thing
   * offered for saving is provably the thing in the address bar — one
   * vocabulary, both directions. `looksSignedIn` is a cookie sniff and
   * decides nothing; the Server Action reads the real session.
   */
  // Every value of a repeated key (`loc`, `type`), not just the first (ADR 0099).
  const allParams = new URLSearchParams(
    Object.entries(params).flatMap(([key, value]) =>
      value === undefined
        ? []
        : (Array.isArray(value) ? value : [value]).map((v) => [key, v] as [string, string]),
    ),
  );
  /*
   * A typed word that is exactly a suburb with live listings ("pakenham", not picked from the list) is that
   * suburb, not a keyword anywhere in Australia, which put pins in Perth and Brisbane (the user, 2026-12-21).
   * A redirect, so the box shows the chip and the heading, list, map and a saved search all use the suburb.
   */
  const typedWord = one('q')?.trim();
  if (typedWord && !one('suburb') && !allParams.has('loc') && !one('lat')) {
    const named = await cachedSuburbsNamed(typedWord);
    if (named.length) {
      const next = new URLSearchParams([...allParams].filter(([k]) => k !== 'q' && k !== 'page'));
      for (const p of named) next.append('loc', formatLoc(p));
      redirect(`/search?${next}`);
    }
  }

  const savedQuery = parseSearchParams(allParams);
  const signedIn = await looksSignedIn();

  /*
   * Several suburbs (ADR 0099). normalisePlaces turns ONE `loc` into the plain
   * suburb/state/postcode below, so a one-place search runs exactly as before.
   */
  const located = normalisePlaces({
    suburb: one('suburb')?.trim() || undefined,
    state: one('state')?.trim() || undefined,
    postcode: one('postcode')?.trim() || undefined,
    places: allParams
      .getAll('loc')
      .map(parseLoc)
      .filter((p): p is PlaceRef => p !== null),
  });
  const { suburb, state, postcode } = located;
  // A place's own distance (its `loc`'s fourth part) wins over the shared radius.
  const radiusParam = located.km ? String(located.km) : one('radius');

  let near = nearOf(one('lat'), one('lng'), radiusParam);

  /**
   * When a suburb is named, the server works out the centre itself.
   *
   * The coordinates in the URL come from the browser, and a browser that sends
   * the wrong ones produces a search that is confidently wrong: a radius drawn
   * around Melbourne while the page says "within 50 km of Pakenham", with
   * nothing on screen to show the centre is not where it claims. It was
   * reported exactly that way, twice, and neither of us could see it.
   *
   * A named suburb has one correct centre and the server can look it up — from
   * place_cache, so it costs nothing for anywhere already searched. The URL's
   * coordinates are only trusted when there is no suburb to check them against,
   * which is the case where the visitor picked a street address.
   */
  if (radiusParam && suburb) {
    const km = Number(radiusParam);
    if (Number.isFinite(km) && km > 0) {
      try {
        const centre = await cachedPlace(
          [suburb, state, postcode, 'Australia'].filter(Boolean).join(', '),
        );
        if (centre) {
          const parsed = nearSchema.safeParse({
            lat: centre.latitude,
            lng: centre.longitude,
            radiusKm: km,
          });
          if (parsed.success) near = parsed.data;
        }
      } catch {
        // Fall back to whatever the URL carried. A geocoder outage should cost
        // the radius, not the search.
      }
    }
  }

  /**
   * Which page, 1-based.
   *
   * Anything that is not a whole number above zero is page one — a hand-edited
   * ?page=-3 should show the first page, not an error.
   */
  const pageParam = Number(one('page'));
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;

  const typed = one('q')?.trim() || undefined;

  /**
   * Each extra place's centre, from place_cache like the single suburb's above
   * and in parallel. One that cannot be found keeps its name match.
   */
  const radiusKm = Number(radiusParam);
  const places: SearchPlace[] | undefined = located.places
    ? await Promise.all(
        located.places.map(async ({ km: ownKm, ...p }): Promise<SearchPlace> => {
          // Each place at its own distance, or the shared radius.
          const km = ownKm ?? (radiusKm > 0 ? radiusKm : undefined);
          if (!km) return p;
          try {
            const centre = await cachedPlace(
              [p.suburb, p.state, p.postcode, 'Australia'].filter(Boolean).join(', '),
            );
            const parsed = centre
              ? nearSchema.safeParse({ lat: centre.latitude, lng: centre.longitude, radiusKm: km })
              : null;
            return parsed?.success ? { ...p, near: parsed.data } : p;
          } catch {
            return p;
          }
        }),
      )
    : undefined;

  /** Any of several types, from the Filters panel; one type stays `propertyType`. */
  const types = [...new Set(allParams.getAll('type').map((t) => t.trim().toLowerCase()))].filter(
    (t): t is (typeof PROPERTY_TYPES)[number] => (PROPERTY_TYPES as readonly string[]).includes(t),
  );

  /**
   * The keyword, once the place's own name has been discounted.
   *
   * A picked suburb leaves its name in the search box, and that name used to
   * travel as `q` as well. The text filter is ANDed over everything else, so
   *   (in Pakenham OR within 50 km) AND ("pakenham" appears somewhere)
   * deleted every neighbouring suburb the radius had just added — a distance
   * filter that looked broken and was not.
   *
   * The form no longer sends it, but links already shared carry it, so the
   * redundancy is discounted here too. A real keyword next to a suburb —
   * "Pakenham" plus "pool" — still filters, because only the place's own name
   * is treated as a label rather than a term.
   */
  const placeWords = [suburb, state, postcode, ...(places ?? []).map((p) => p.suburb)]
    .filter(Boolean)
    .map((v) => (v as string).trim().toLowerCase());
  const text =
    typed && placeWords.length && placeWords.includes(typed.toLowerCase()) ? undefined : typed;

  /** ADR 0123: which view of these results. Rent has no auctions; anything a kind lacks is the list. */
  const view = viewOf(one('view'), channelOf(one('channel')) === 'rent' ? 'rent' : 'sale');

  const query: PublicSearchQuery = {
    auctionOnly: view === 'auctions' || undefined,
    text,
    // Smart search's keywords (ADR 0101): each must be in the listing's own words.
    mustMention: allParams.getAll('kw').map((k) => k.trim().slice(0, 40)).filter(Boolean).slice(0, 3),
    channel: channelOf(one('channel')),
    newBuild: one('new') === '1' || undefined,
    bedrooms: num(one('beds')),
    bathrooms: num(one('baths')),
    carSpaces: num(one('cars')),
    propertyType: types.length === 1 ? types[0] : undefined,
    propertyTypes: types.length > 1 ? types : undefined,
    priceFrom: num(one('priceFrom')),
    priceTo: num(one('priceTo')),
    sort: sortOf(one('sort')),
    near,
    // Always passed. With no radius it is an exact suburb search; with one it
    // is the suburb PLUS its surrounds — searchPublicListings unions them.
    suburb,
    state,
    postcode,
    places,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  };

  /** "Pakenham, Berwick or Officer" when several were picked (ADR 0099). */
  const placeList = [
    ...(suburb ? [{ suburb, km: near?.radiusKm }] : []),
    ...(places ?? []).map((p) => ({ suburb: p.suburb, km: p.near?.radiusKm })),
  ];
  const severalPlaces = placeList.length > 1 ? placesPhrase(placeList) : null;
  const place = severalPlaces ?? [suburb, state, postcode].filter(Boolean).join(' ');

  /** A link to another page of this same search, keeping every other filter. */
  const pageHref = (n: number) => {
    const next = new URLSearchParams();
    for (const [k, v] of allParams) if (v && k !== 'page') next.append(k, v);
    if (n > 1) next.set('page', String(n));
    const qs = next.toString();
    return qs ? `/search?${qs}` : '/search';
  };

  /** The same link, with one parameter replaced and the page reset to one. */
  const withParam = (key: string, value: string) => {
    const next = new URLSearchParams();
    // `page` is dropped: changing the sort of a 20-page search and landing
    // on page 7 of the new order is a different search with the old
    // scroll position, which reads as results that will not settle.
    for (const [k, v] of allParams) if (v && k !== 'page' && k !== key) next.append(k, v);
    if (value) next.set(key, value);
    const qs = next.toString();
    return qs ? `/search?${qs}` : '/search';
  };

  /**
   * The heading a portal puts above its results.
   *
   * Built from the search rather than fixed, because it is the page's <h1> and
   * the thing a search engine indexes this URL by — "Real estate & property for
   * sale in Pakenham, VIC 3810" is the query, written out. The old <h1> was
   * `sr-only` and said "Search properties" on every search there has ever been.
   */
  const kindLabel =
    view === 'auctions' ? 'for auction' : query.channel === 'rent' ? 'for rent' : 'for sale';
  /**
   * Punctuated as an address, not as `place`.
   *
   * `place` is a space-joined "Pakenham VIC 3810" and it is load-bearing in
   * the summary sentence below, so it is left alone. A heading is prose and
   * wants the comma an address is written with.
   */
  const headingPlace = severalPlaces
    ? severalPlaces
    : suburb
    ? [suburb, [state, postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ')
    : place;
  // A typed word that is not a place is a keyword: the heading says so rather than "across Australia".
  const whereLabel = near ? 'in the area you searched' : text ? `matching “${text}”` : 'across Australia';
  // One suburb with a distance says it, as several places already do (placesPhrase).
  const searched = headingPlace
    ? `${headingPlace}${!severalPlaces && suburb && near ? ` and within ${near.radiusKm} km` : ''}`
    : '';
  const placeLabel = searched ? `in ${searched}` : whereLabel;

  /**
   * The Inspections view's day, in the searched state's own time (VIC's, with no state): a day is a local
   * thing, and "Saturday" in Perth starts three hours after Saturday in Sydney. Only today and the six days
   * after it; a hand-edited day outside that is today.
   */
  const timeZone = stateTimeZone(state ?? places?.[0]?.state ?? 'VIC');
  const today = instantToLocalInput(new Date(), timeZone).slice(0, 10);
  const days = Array.from({ length: OPEN_DAYS }, (_, i) => addDays(today, i));
  const day = days.includes(one('day') ?? '') ? (one('day') as string) : today;
  const dayStart = localDateTimeToInstant(day, '00:00', timeZone) ?? new Date();
  const openWindow = { from: dayStart, to: localDateTimeToInstant(addDays(day, 1), '00:00', timeZone) ?? dayStart };
  const dayLabel = openHomeLongDay(dayStart, timeZone);

  const heading =
    view === 'inspections'
      ? `${query.newBuild ? 'New homes and land' : 'Homes'} open for inspection on ${dayLabel} ${placeLabel}`
      : `${query.newBuild ? 'New homes and land' : 'Real estate & property'} ${kindLabel} ${placeLabel}`;

  /**
   * Sort as links, not as a select.
   *
   * It is the last filter with a control on this page, and it keeps one for
   * the reason the others lost theirs: it is a single tap, it is instantly
   * reversible, and it is pure SQL — asking the guide to re-order a list costs
   * a model round trip to produce an ORDER BY.
   *
   * Links, because the href IS the search: middle-click opens the other order
   * in a tab, and with no JavaScript the plain navigation still works. SortBar
   * intercepts the ordinary click to run it as a transition — see sorting.tsx.
   */
  const currentSort = sortOf(one('sort')) ?? '';
  /** The same search in another view; the list is the plain URL (ADR 0123). */
  const viewHref = (v: SearchView) => withParam('view', v === 'list' ? '' : v);
  const dayTabs = days.map((d, i) => ({
    key: d,
    label: i === 0 ? 'Today' : new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`)),
    href: withParam('day', d === today ? '' : d),
  }));
  const sorts = [
    { value: '', label: near ? 'Nearest' : 'Featured' },
    { value: 'newest', label: 'Newest' },
    { value: 'price_asc', label: 'Price: Low to High' },
    { value: 'price_desc', label: 'Price: High to Low' },
  ].map((s) => ({ ...s, href: withParam('sort', s.value) }));

  // Several places: no single suburb to split "in X" from "nearby" by, so the
  // summary reads the whole set as one area (`place` already says "of each").
  const shared = severalPlaces
    ? { query, suburb: undefined, place, near: undefined, page, pageSize: PAGE_SIZE, pageHref }
    : { query, suburb, place, near, page, pageSize: PAGE_SIZE, pageHref };

  /**
   * Changes whenever the SEARCH does, which is what makes the spinner appear.
   *
   * A Suspense boundary keeps showing its old children through an update unless
   * its key changes — good for a filter that refines the same list, wrong here,
   * where the visitor has asked a different question and is owed a sign that it
   * is being answered.
   *
   * Keyed on the query this page actually runs rather than on the raw search
   * string, so a parameter that changes nothing — a utm_source on a shared
   * link, a stray key — no longer throws the results away and re-fetches them
   * to show the same answer.
   *
   * `sort` is left out on purpose, and it is the one exception the paragraph
   * above describes rather than a hole in it. Re-ordering is not a different
   * question: the same listings come back in another order, so throwing them
   * away for a skeleton and rebuilding is the flicker that made a sort read as
   * a page reload. With the key unchanged the old rows stay on screen for the
   * whole transition and `Refreshing` shims over them instead.
   *
   * JSON.stringify drops undefined properties, so this is the query minus one
   * key rather than the query with a null in it.
   */
  const searchKey = JSON.stringify({ ...query, sort: undefined });

  return (
    // Outside the middleware matcher, so this is `looksSignedIn()` — a cookie
    // sniff, good enough to choose which of two links to draw and never
    // trusted for anything else. Both destinations re-check on the server.
    <WebShell bare account={{ signedIn }}>
      {/* Counted after render, off this page's path (ADR 0051). The first page only: paging is not a new search. */}
      {page === 1 ? (
        <ActivityBeacon
          kind="search"
          query={{
            text: query.text,
            suburb,
            state,
            postcode,
            channel: query.channel,
            priceFrom: query.priceFrom,
            priceTo: query.priceTo,
            bedrooms: query.bedrooms,
            bathrooms: query.bathrooms,
            carSpaces: query.carSpaces,
            propertyType: query.propertyType,
            radiusKm: near?.radiusKm,
          }}
        />
      ) : null}
      {/*
        The portal skin.

        One attribute. Every token inside this element is redefined by the
        [data-skin='portal'] block in tailwind.css — white cards on grey,
        crimson as the brand, no serif — so the utilities and the CSS Modules
        below both change together without a single class being renamed.

        It is here rather than on <body> because the sidebar beside it is
        shared with / and /chat, which draw their own.
      */}
      <SortingProvider>
        <main
          data-skin="portal"
          /* Marks THIS element as the page's own wrapper.

           loading.tsx carries the skin too — it has to, or the page changes
           colour when it arrives — and its shell is streamed into the same
           HTML document. So "is data-skin anywhere in the response" is a
           question the skeleton alone can answer yes to, and it did: removing
           the attribute from this element left the smoke check passing.

           The check now looks for both attributes on one tag, which only this
           element has. */
          data-page="search-results"
          className={`${portalFonts} min-h-screen bg-canvas`}
        >
          <div className="relative mx-auto w-full max-w-[920px] px-6 pb-20 pt-5">
            {/*
            The search box first, the heading and count under it — a portal's
            order, and the reverse of what this page did. The box is what a
            visitor came to use; the sentence is the answer to it.

            NOT sticky: the workspace's menu bar already is, on a phone. One
            sticky element, and it is the one with the menu in it.
          */}
            <div className="mb-2.5 lg:absolute lg:left-[-16px] lg:top-[1.6rem] lg:mb-0">
              <BackToResults fallback="/home" round />
            </div>
            <div>
              {/* Inside a boundary: the box reads useSearchParams, which requires one. */}
              <Suspense fallback={<SearchBarSkeleton />}>
                <ResultsSearch />
              </Suspense>
            </div>

            {/*
              One grid for the page under the search box (Stitch "Sold search v4-2"): the heading, Save and Sort sit
              over the listings, and the 290px ads column starts level with the first card.
              `items-start` is what lets the ads stick: a stretched grid item never has anywhere to stick to.
            */}
            <div className="grid items-start gap-x-5 lg:grid-cols-[1fr_290px]">
              <div className="lg:col-start-1">
                <h1 className="m-0 mt-6 text-[22px] font-bold tracking-tight text-ink">{heading}</h1>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                  {/*
                  The one line that depends on the answer, streaming in beside a
                  search box that never leaves the screen.

                  Its wording is load-bearing beyond this page: packages/smoke reads
                  the result count straight out of this rendered HTML with
                  /([0-9]+) results?\s+—/, and five checks depend on it. The layout
                  around it changed twice now; the sentence deliberately did not.
                */}
                  {view === 'list' || view === 'auctions' ? (
                    <Suspense
                      key={`s-${searchKey}`}
                      fallback={<p className="text-[12px] text-ink-soft">Searching…</p>}
                    >
                      <ResultsSummary {...shared} />
                    </Suspense>
                  ) : (
                    <span />
                  )}

                  {/*
                  Save this search.

                  It is handed the path rather than the parsed filters: the server
                  re-parses it with the same vocabulary this page just used, so what
                  gets saved is exactly what produced the results above (§ 9). The
                  signed-in flag is a display hint only — see looksSignedIn().
                */}
                  <div className="flex flex-wrap items-center gap-sm">
                    <SaveSearch
                      searchPath={savedQueryToPath(savedQuery)}
                      signedIn={signedIn}
                      hasFilters={Object.keys(savedQuery).length > 0}
                      // Saved under what was searched (the user, 2026-12-21): the place, else the keyword.
                      name={searched || text || heading}
                    />
                    {/* Suburb AI's door from a search. */}
                    {suburb && state && !severalPlaces ? (
                      <Link
                        href={suburbPath(state, suburb)}
                        className="rounded-full border border-line bg-card px-3.5 py-1.5 text-[12px] font-medium text-ink hover:bg-sunken"
                      >
                        About {suburb} →
                      </Link>
                    ) : null}
                  </div>
                </div>

                {/* ADR 0123: List | Map | Inspections | Auctions, and sort where there is a list to sort. */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <ViewTabs kind={query.channel === 'rent' ? 'rent' : 'sale'} current={view} hrefFor={viewHref} />
                  {view === 'list' || view === 'auctions' ? (
                    <SortBar options={sorts} current={currentSort} />
                  ) : null}
                </div>
              </div>

            {view === 'map' ? (
              /* The map is the page: full width, no sidebar, every pin of the search. */
              <div className="pt-4 lg:col-span-2">
                <Refreshing>
                  <Suspense key={`m-${searchKey}`} fallback={<PanelSkeleton rows={8} />}>
                    <MapResults query={query} />
                  </Suspense>
                </Refreshing>
              </div>
            ) : (
            <>
              <section className="pt-4 lg:col-start-1">
                {/*
                Two loading states, for two different events, and they never
                both run.

                The skeleton is for a NEW search — the key changed, there is
                nothing on screen worth keeping, and a stack of card shapes
                stops the page jumping from nothing to full height.

                `Refreshing` is for a re-order — the key did not change, the
                rows are still right, and they are dimmed in place until the
                new order arrives.
              */}
                <Refreshing>
                  {view === 'inspections' ? (
                    <>
                      <h2 className="text-body-md font-semibold text-ink">Inspections this week</h2>
                      <TabLinks label="Inspection day" options={dayTabs} current={day} className="mb-4 mt-2" />
                      <Suspense key={`i-${searchKey}-${day}`} fallback={<ResultListSkeleton count={3} />}>
                        <OpenTimes query={query} window={openWindow} timeZone={timeZone} dayLabel={dayLabel} />
                      </Suspense>
                    </>
                  ) : (
                    <Suspense key={`r-${searchKey}`} fallback={<ResultListSkeleton count={4} />}>
                      <ResultsList {...shared} />
                    </Suspense>
                  )}
                </Refreshing>
              </section>

              {/* shortcut: three empty ad slots (the user, 2026-12-21: ads only, nothing else for now); wire an ad
                  source when ads are sold. The suggestion panels in ./sidebar.tsx are kept, not rendered. */}
              <aside aria-label="Advertisements" className="grid gap-4 pt-4 lg:sticky lg:top-5 lg:col-start-2 lg:row-start-2">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    data-ad-slot={n}
                    className="grid h-[86px] place-items-center rounded-xl border border-line bg-card text-[12px] font-semibold text-ink-soft"
                  >
                    AD {n}
                  </div>
                ))}
              </aside>
            </>
            )}
            </div>
          </div>
        </main>
      </SortingProvider>
    </WebShell>
  );
}
