import type { Metadata } from 'next';
import { saleHistoryPath } from '@repo/core/listings/format';
import { Suspense } from 'react';
import Link from 'next/link';
import type { SoldCard } from '@repo/ai/chat-events';
import { nearSchema } from '@repo/core/geo/schema';
import { WebShell } from '../../../components/web-shell';
import { SoldResultRow } from '../../../components/sold-row';
import { FullMap } from '../../../components/results-map';
import { ViewTabs, viewOf, type SearchView } from '../../../components/search-views';
import { ActivityBeacon } from '../../../components/activity-beacon';
import { Panel, SuburbProfilePanel } from '../search/sidebar';
import { ResultsSearch } from '../../../components/results-search';
import { formatLoc, normalisePlaces, parseLoc, placesPhrase, type PlaceRef } from '@repo/core/listings/url';
import { PROPERTY_TYPES } from '@repo/core/listings/schema';
import { SearchBarSkeleton } from '../../../components/skeletons';
import { BackToResults } from '../../../components/listing-detail-client';
import { Refreshing, SortBar, SortingProvider } from '../search/sorting';
import type { RecentSalesSort } from '@repo/core/listings';
import { looksSignedIn } from '../../../lib/session';
import { cachedPlace, cachedRecentSalesPage } from '../../../lib/cached';
import { portalFonts } from '../../portal-fonts';

export const dynamic = 'force-dynamic';

/** A page people scroll rather than abandon, matching /search. */
const PAGE_SIZE = 24;
const DEFAULT_MONTHS = 24;

/**
 * What has sold, browsable.
 *
 * The counterpart to `/search`, and built to the same shape on purpose: the
 * same card frame, the same page size, the same pager. A visitor should not
 * have to learn a second results page.
 *
 * ## Not indexed
 *
 * `noindex`, like `/property/[id]`. The pages are reachable by anyone with the
 * link and are deliberately not advertised — a crawlable index of
 * recently-sold addresses is a directory this platform did not set out to
 * publish, and the decision to make sold data browsable from the guide did not
 * change that. See docs/adr/0012.
 */
export const metadata: Metadata = {
  title: 'Recently sold — Property Platform',
  robots: { index: false, follow: false },
};

function intParam(raw: string | string[] | undefined, fallback: number): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function sortOf(raw: string | string[] | undefined): RecentSalesSort | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === 'price_asc' || value === 'price_desc' || value === 'newest' ? value : undefined;
}

function strParam(raw: string | string[] | undefined): string | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value?.trim() ? value.trim() : undefined;
}

export default async function SoldPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  /*
   * Several suburbs (ADR 0099), read the way /search reads them: one `loc`
   * becomes the plain suburb below, so a one-suburb page is unchanged.
   */
  const located = normalisePlaces({
    suburb: strParam(params.suburb),
    state: strParam(params.state),
    postcode: strParam(params.postcode),
    places: (Array.isArray(params.loc) ? params.loc : params.loc ? [params.loc] : [])
      .map(parseLoc)
      .filter((p): p is PlaceRef => p !== null),
  });
  const { suburb, state, postcode } = located;
  // `radius` is what the search box and /search write; `radiusKm` is what the
  // guide's links have always carried. Both mean the same circle.
  const radiusRaw = params.radius ?? params.radiusKm;
  // A place's own distance (its `loc`'s fourth part) wins over the shared radius.
  const radiusKm = located.km ?? (radiusRaw === undefined ? undefined : intParam(radiusRaw, 0));
  const sort = sortOf(params.sort);
  const months = intParam(params.months, DEFAULT_MONTHS);
  const page = intParam(params.page, 1);
  /** ADR 0123: a sold search is a list or a map. */
  const view = viewOf(strParam(params.view), 'sold');

  /*
   * The Filters panel, read as /search reads it: at least N beds, baths and
   * cars, any of several types, and a range on the RECORDED sale price.
   */
  const positive = (raw: string | string[] | undefined) => {
    const n = intParam(raw, 0);
    return n > 0 ? n : undefined;
  };
  const beds = positive(params.beds);
  const baths = positive(params.baths);
  const cars = positive(params.cars);
  const priceFrom = positive(params.priceFrom);
  const priceTo = positive(params.priceTo);
  const types = [
    ...new Set((Array.isArray(params.type) ? params.type : params.type ? [params.type] : []).map((t) => t.trim().toLowerCase())),
  ].filter((t) => (PROPERTY_TYPES as readonly string[]).includes(t));
  /** The filters on any link that must keep this search; `sold` adds the price, which only a sale has. */
  const withFilters = (q: URLSearchParams, sold: boolean) => {
    for (const t of types) q.append('type', t);
    if (beds) q.set('beds', String(beds));
    if (baths) q.set('baths', String(baths));
    if (cars) q.set('cars', String(cars));
    if (sold && priceFrom) q.set('priceFrom', String(priceFrom));
    if (sold && priceTo) q.set('priceTo', String(priceTo));
    return q;
  };

  /**
   * The radius is centred here, from the geocoder, exactly as the chat tool
   * does it — the URL names a place and never carries a coordinate, so a
   * forged lat/lng has nowhere to arrive.
   */
  let near: { lat: number; lng: number; radiusKm: number } | undefined;
  if (suburb && radiusKm) {
    const place = await cachedPlace([suburb, state, 'Australia'].filter(Boolean).join(', '));
    const parsed = place
      ? nearSchema.safeParse({ lat: place.latitude, lng: place.longitude, radiusKm })
      : null;
    if (parsed?.success) near = parsed.data;
  }

  /** Each extra suburb's centre, from place_cache like the one above. One that cannot be found keeps its name match. */
  const places = located.places
    ? await Promise.all(
        located.places.map(async ({ km: ownKm, ...p }) => {
          // Each place at its own distance, or the shared radius.
          const km = ownKm ?? radiusKm;
          if (!km) return p;
          try {
            const centre = await cachedPlace([p.suburb, p.state, 'Australia'].filter(Boolean).join(', '));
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
  /** Every place as `loc`, for the links below that must keep the whole search. */
  const locs = (located.places ?? []).map(formatLoc);
  const names = [suburb, ...(located.places ?? []).map((p) => p.suburb)].filter(Boolean) as string[];
  const several = names.length > 1;

  const since = new Date();
  since.setMonth(since.getMonth() - months);

  const [result, signedIn] = await Promise.all([
    cachedRecentSalesPage({
      ...(suburb ? { suburb } : {}),
      ...(state ? { state } : {}),
      ...(near ? { near } : {}),
      ...(places ? { places } : {}),
      since,
      ...(beds ? { bedrooms: beds } : {}),
      ...(baths ? { bathrooms: baths } : {}),
      ...(cars ? { carSpaces: cars } : {}),
      ...(types.length ? { propertyTypes: types } : {}),
      ...(priceFrom ? { priceFrom } : {}),
      ...(priceTo ? { priceTo } : {}),
      // Nearest is the default once there is ONE centre, as on /search; with
      // several, "nearest" would mean nearest to which.
      sort: sort ?? (near && !several ? 'nearest' : 'newest'),
      // shortcut: the map draws the first 48 sales (recentSalesPage's cap) and says "Showing 48 of N"; a pins-only read like /search's when areas pass that.
      limit: view === 'map' ? 48 : PAGE_SIZE,
      offset: view === 'map' ? 0 : (page - 1) * PAGE_SIZE,
    }),
    looksSignedIn(),
  ]);

  const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const hrefFor = (n: number) => {
    const q = new URLSearchParams();
    if (suburb) q.set('suburb', suburb);
    if (state) q.set('state', state);
    if (postcode) q.set('postcode', postcode);
    for (const l of locs) q.append('loc', l);
    if (radiusKm) q.set('radius', String(radiusKm));
    if (months !== DEFAULT_MONTHS) q.set('months', String(months));
    withFilters(q, true);
    if (sort) q.set('sort', sort);
    if (n > 1) q.set('page', String(n));
    const s = q.toString();
    return s ? `/sold?${s}` : '/sold';
  };

  // Formatted here, by the server, exactly as the chat frame formats them —
  // the row never does arithmetic (#4).
  const sales: SoldCard[] = result.rows.map((sale) => ({
    listingId: sale.listingId,
    propertyId: sale.propertyId,
    address: sale.address,
    suburb: sale.suburb,
    state: sale.state,
    postcode: sale.postcode,
    price: AUD.format(sale.soldPrice),
    soldOn: SOLD_ON.format(sale.soldDate),
    agencyName: sale.agencyName,
    agencyColor: sale.agencyColor,
    agentName: sale.agentName,
    agentPhotoKey: sale.agentPhotoKey,
    agentPhotoUrl: sale.agentPhotoUrl,
    bedrooms: sale.bedrooms,
    bathrooms: sale.bathrooms,
    carSpaces: sale.carSpaces,
    distance: sale.distanceKm === null ? null : `${sale.distanceKm.toFixed(1)} km`,
    mainPhotoKey: sale.mainPhotoKey,
    priceDisplay: sale.priceDisplay,
    latitude: sale.latitude,
    longitude: sale.longitude,
    historyPath: saleHistoryPath(sale),
        forSaleNow: sale.liveListingId !== null,
  }));

  const pins = sales
    .filter((s) => s.latitude !== null && s.longitude !== null)
    .map((s) => ({
      id: s.listingId,
      lat: s.latitude as number,
      lng: s.longitude as number,
      label: `${s.price} · ${s.address}`,
      href: s.historyPath ?? undefined,
    }));

  const place = several
    ? `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`
    : [suburb, state].filter(Boolean).join(' ');
  const where = several
    ? `in ${placesPhrase([
        ...(suburb ? [{ suburb, km: near?.radiusKm }] : []),
        ...(places ?? []).map((p) => ({ suburb: p.suburb, km: 'near' in p ? p.near?.radiusKm : undefined })),
      ])}`
    : suburb
    ? near
      ? `in ${place} and within ${near.radiusKm} km of it`
      : `in ${place}`
    : 'across the portal';

  /**
   * The same sentence shape /search uses: the count, then which half of a
   * suburb-plus-radius search each row came from, so a card marked "5.6 km
   * away" under "Pakenham" does not read as a broken filter.
   */
  const inSuburb = suburb
    ? sales.filter((s) => s.suburb.toLowerCase() === suburb.toLowerCase()).length
    : 0;
  const paged = result.total > sales.length;
  const from = (page - 1) * PAGE_SIZE + 1;
  const count = paged
    ? `${result.total} sales — showing ${from}–${from + sales.length - 1}`
    : `${result.total} ${result.total === 1 ? 'sale' : 'sales'}`;
  const money = (n: number) => (n >= 1_000_000 ? `$${n / 1_000_000}m` : `$${Math.round(n / 1000)}k`);
  const filtersText = [
    types.map((t) => t[0]!.toUpperCase() + t.slice(1)).join(' or '),
    beds ? `${beds}+ beds` : '',
    baths ? `${baths}+ baths` : '',
    cars ? `${cars}+ cars` : '',
    priceFrom && priceTo
      ? `sold ${money(priceFrom)}–${money(priceTo)}`
      : priceFrom
        ? `sold from ${money(priceFrom)}`
        : priceTo
          ? `sold up to ${money(priceTo)}`
          : '',
  ]
    .filter(Boolean)
    .join(' · ');
  /** The same search without its filters, for an empty filtered page. */
  const unfilteredHref = (() => {
    const q = new URLSearchParams();
    if (suburb) q.set('suburb', suburb);
    if (state) q.set('state', state);
    if (postcode) q.set('postcode', postcode);
    for (const l of locs) q.append('loc', l);
    if (radiusKm) q.set('radius', String(radiusKm));
    if (months !== DEFAULT_MONTHS) q.set('months', String(months));
    const qs = q.toString();
    return qs ? `/sold?${qs}` : '/sold';
  })();
  const summary =
    result.total === 0
      ? `No sales${filtersText ? ' matching these filters' : ''} recorded ${where} in the last ${months} months.`
      : near && suburb && !paged && !several
        ? `${count} — ${inSuburb} in ${place}, ${
            sales.length - inSuburb
              ? `and ${sales.length - inSuburb} more within ${near.radiusKm} km of it`
              : `and nothing else within ${near.radiusKm} km of it`
          }, in the last ${months} months.`
        : `${count} recorded ${where} in the last ${months} months.`;

  /** For sale in the same place — the question a sold record usually leads to. */
  const forSaleHref = (() => {
    const q = new URLSearchParams({ channel: 'sale' });
    if (suburb) q.set('suburb', suburb);
    if (state) q.set('state', state);
    for (const l of locs) q.append('loc', l);
    if (radiusKm) q.set('radius', String(radiusKm));
    // Asking prices are not sale prices, so the price range stays behind.
    withFilters(q, false);
    return `/search?${q.toString()}`;
  })();

  /** Sort as links, exactly as /search does — the href IS the ordering. */
  const sortHref = (value: string) => {
    const q = new URLSearchParams();
    if (suburb) q.set('suburb', suburb);
    if (state) q.set('state', state);
    if (postcode) q.set('postcode', postcode);
    for (const l of locs) q.append('loc', l);
    if (radiusKm) q.set('radius', String(radiusKm));
    if (months !== DEFAULT_MONTHS) q.set('months', String(months));
    withFilters(q, true);
    if (value) q.set('sort', value);
    const qs = q.toString();
    return qs ? `/sold?${qs}` : '/sold';
  };
  const sorts = [
    { value: '', label: near && !several ? 'Nearest' : 'Newest' },
    ...(near && !several ? [{ value: 'newest', label: 'Newest' }] : []),
    { value: 'price_asc', label: 'Price: Low to High' },
    { value: 'price_desc', label: 'Price: High to Low' },
  ].map((o) => ({ ...o, href: sortHref(o.value) }));
  const currentSort = sort === 'newest' && !(near && !several) ? '' : (sort ?? '');
  /** The same search as a list or a map; sort is kept, the page is not. */
  const viewHref = (v: SearchView) => {
    const href = sortHref(sort ?? '');
    return v === 'list' ? href : `${href}${href.includes('?') ? '&' : '?'}view=${v}`;
  };

  return (
    <WebShell bare account={{ signedIn }}>
      {/* ADR 0114: a sold-prices search is a seller's question too; counted after render, the first page only. */}
      {page === 1 && suburb ? <ActivityBeacon kind="search" query={{ channel: 'sold', suburb, ...(state ? { state } : {}), ...(postcode ? { postcode } : {}) }} /> : null}
      <SortingProvider>
      <main
        data-skin="portal"
        data-page="sold-index"
        className={`${portalFonts} min-h-screen bg-canvas`}
      >
        {/* Stitch "Browse Pakenham (2, v4)", the sold search: a 920px column, a round Back beside the box, a 290px side column. */}
        <div className="relative mx-auto w-full max-w-[920px] px-6 pb-20 pt-5">
          <div className="mb-2.5 lg:absolute lg:left-[-16px] lg:top-[1.6rem] lg:mb-0">
            <BackToResults fallback="/home" round />
          </div>

          {/* The same box /search has, searching sales instead of listings. */}
          <Suspense fallback={<SearchBarSkeleton />}>
            <ResultsSearch sold />
          </Suspense>

          <h1 className="m-0 mt-6 text-[22px] font-bold tracking-tight text-ink">
            Sold real estate &amp; property{' '}
            {several ? where : suburb ? `in ${[suburb, state].filter(Boolean).join(', ')}` : 'across Australia'}
          </h1>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="m-0 text-[12px] text-ink-soft">{summary}</p>
              {filtersText ? (
                <p className="m-0 mt-1 text-[12px] text-ink-soft">
                  Filters: <span className="text-ink">{filtersText}</span>{' '}
                  <Link href={unfilteredHref} className="text-brand hover:underline">
                    Clear
                  </Link>
                </p>
              ) : null}
            </div>
          </div>

          {/* ADR 0123: List | Map, with sort where there is a list. */}
          <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-b border-line-subtle">
            <ViewTabs kind="sold" current={view} hrefFor={viewHref} />
            {view === 'list' ? (
              <div className="pb-2">
                <SortBar options={sorts} current={currentSort} />
              </div>
            ) : null}
          </div>

          {view === 'map' && sales.length ? (
            <div className="pt-lg">
              <Refreshing>
                {pins.length ? (
                  <FullMap pins={pins} total={result.total} />
                ) : (
                  <p className="rounded-lg border border-dashed border-line px-lg py-xl text-center text-body-md text-ink-soft">
                    None of these sales has a map position yet. The List view shows them all.
                  </p>
                )}
              </Refreshing>
            </div>
          ) : (

          <div className="mt-4 grid items-start gap-5 lg:grid-cols-[1fr_290px]">
            <section className="min-w-0">
              <Refreshing>
              {sales.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line px-6 py-10 text-center">
                  <p className="m-0 text-[14px] font-semibold text-ink">
                    {filtersText ? 'No sales match these filters.' : 'Nothing to show here yet.'}
                  </p>
                  <p className="m-0 mt-1 text-[12px] text-ink-soft">
                    {filtersText ? (
                      <Link href={unfilteredHref} className="text-brand hover:underline">
                        See every sale here without filters
                      </Link>
                    ) : (
                      'A sale appears once an agency records one against an address.'
                    )}
                  </p>
                  <Link
                    href={forSaleHref}
                    className="mt-4 inline-flex items-center justify-center rounded-full bg-brand px-4 py-1.5 text-[12px] font-semibold text-brand-ink transition hover:bg-brand-deep"
                  >
                    See what is for sale now
                  </Link>
                </div>
              ) : (
                <>
                  <div className="grid gap-5">
                    {sales.map((sale) => (
                      <SoldResultRow key={sale.listingId} sale={sale} searchedSuburb={suburb} />
                    ))}
                  </div>

                  {pages > 1 ? (
                    <nav
                      aria-label="Pages"
                      className="mt-lg flex items-center justify-center gap-md text-body-sm"
                    >
                      {page > 1 ? (
                        <Link href={hrefFor(page - 1)} rel="prev" className="text-brand hover:underline">
                          ← Previous
                        </Link>
                      ) : (
                        <span className="text-ink-faint">← Previous</span>
                      )}
                      <span className="text-ink-soft">
                        Page {page} of {pages}
                      </span>
                      {page < pages ? (
                        <Link href={hrefFor(page + 1)} rel="next" className="text-brand hover:underline">
                          Next →
                        </Link>
                      ) : (
                        <span className="text-ink-faint">Next →</span>
                      )}
                    </nav>
                  ) : null}
                </>
              )}
              </Refreshing>
            </section>

            <aside className="grid gap-4 lg:sticky lg:top-5">
              <Panel title={suburb ? `Buying in ${suburb}?` : 'Buying?'}>
                <div className="grid gap-3 p-4">
                  <p className="m-0 text-[12px] leading-relaxed text-ink-soft">
                    These have sold and are not for sale. See what is on the market now
                    {suburb ? ` ${near ? `around ${suburb}` : `in ${suburb}`}` : ''}.
                  </p>
                  <Link
                    href={forSaleHref}
                    prefetch={false}
                    className="inline-flex items-center justify-center rounded-full bg-brand px-4 py-1.5 text-[12px] font-semibold text-brand-ink transition hover:bg-brand-deep"
                  >
                    Homes for sale
                  </Link>
                </div>
              </Panel>

              <Panel title="About these sales">
                <p className="m-0 p-4 text-[12px] leading-relaxed text-ink-soft">
                  This portal only knows the sales its own agencies recorded, so a quiet
                  list does not mean a quiet suburb. Prices are the recorded sale prices.
                </p>
              </Panel>

              <Suspense fallback={null}>
                <SuburbProfilePanel suburb={suburb} state={state} />
              </Suspense>
            </aside>
          </div>
          )}
        </div>
      </main>
      </SortingProvider>
    </WebShell>
  );
}

const AUD = new Intl.NumberFormat('en-AU', {
  style: 'currency',
  currency: 'AUD',
  maximumFractionDigits: 0,
});

const SOLD_ON = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
