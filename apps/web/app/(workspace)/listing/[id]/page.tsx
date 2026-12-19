import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { addressLines, isLandType, listingLook, specLine, type ListingLook } from '@repo/core/listings/format';
import { stateTimeZone } from '@repo/core/inspections/plan';
import { WebShell } from '../../../../components/web-shell';
import { looksSignedIn } from '../../../../lib/session';
import { ActivityBeacon } from '../../../../components/activity-beacon';
import { ListingMap } from '../../../../components/listing-map';
import { EnquiryForm } from '../../../../components/enquiry-form';
import { CostsToBuy } from '../../../../components/costs-to-buy';
import { PlanRenovationLink } from '../../../../components/plan-renovation-link';
import { ShortlistHeart } from '../../../../components/shortlist-heart';
import { WatchButton } from '../../../../components/watch-button';
import { ExplainHome } from '../../../../components/explain-home';
import { SimilarHomes } from '../../../../components/similar-homes';
import { Immersive } from '../../../../components/immersive';
import { LookLikeThis } from '../../../../components/look-like-this';
import { suburbPath } from '../../../../lib/suburb-slug';
import { BeforeYouBuy } from '../../../../components/before-you-buy';
import { LandAndZoningSection } from '../../../../components/land-and-zoning';
import { ListingReviews } from '../../../../components/listing-reviews';
import { DwellBeacon } from '../../../../components/dwell-beacon';
import { ResultsSearch } from '../../../../components/results-search';
import { SearchBarSkeleton } from '../../../../components/skeletons';
import { Timeline, DueDiligence } from '../../../../components/listing-sections';
import { Icon } from '../../../../components/icons';
import { ListingMedia } from '../../../../components/listing-card';
import {
  AgencyBar,
  AgencyCard,
  AuctionBlock,
  DetailSection,
  FactsLine,
  FeaturesSection,
  InspectionTimes,
  PriceBlock,
  whenPhrase,
} from '../../../../components/listing-detail';
import { BackToResults, ReadMore, ShareButton } from '../../../../components/listing-detail-client';
import { portalFonts } from '../../../portal-fonts';
import {
  cachedAgentCards,
  cachedComparables,
  cachedSimilarHomes,
  cachedListingExtras,
  cachedDueDiligence,
  cachedInspections,
  cachedListingPage,
  cachedFormerListingDestination,
  cachedListingPhotos,
  cachedTimeline,
  cachedRatings,
} from '../../../../lib/cached';

/**
 * Rendered per request. Caching the page works (a publish revalidates it), but this route answers notFound() with
 * HTTP 200 once the shell has streamed, and a cached soft 404 would stick; see git history for the measurements.
 * cachedListingPage holds the row for 60 s behind the listing's tag, so a request costs a render, not a round trip.
 */
export const dynamic = 'force-dynamic';

/** Where the breadcrumb's first step and "Back to results" go, by look. */
const SEARCH_OF: Record<ListingLook, { label: string; href: string }> = {
  buy: { label: 'Buy', href: '/search?channel=sale' },
  rent: { label: 'Rent', href: '/search?channel=rent' },
  build: { label: 'Build', href: '/search?channel=sale&new=1' },
  sold: { label: 'Sold', href: '/sold' },
};

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const listing = await cachedListingPage((await params).id);
  if (!listing) return { title: 'Listing not found — Property Platform' };
  return {
    title: `${listing.status === 'sold' ? 'Sold: ' : ''}${listing.address} — Property Platform`,
    description: listing.headline ?? `${specLine(listing)} in ${listing.suburb}.`,
  };
}

export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const listing = await cachedListingPage(id);

  // A live ad, or a sold one (its Sold look). Under offer or withdrawn sends an old bookmark on to wherever the
  // address lives now; a sold ad whose home is back on the market goes to the new ad. A draft or a bad id is a 404.
  if (!listing) {
    const destination = await cachedFormerListingDestination(id);
    if (destination) redirect(destination);
    notFound();
  }
  if (listing.status === 'sold') {
    const destination = await cachedFormerListingDestination(id);
    if (destination?.startsWith('/listing/')) redirect(destination);
  }

  const look = listingLook(listing);
  const sold = look === 'sold';
  const [inspections, agents, photos, signedIn, timeline, facts, comps, similar, extras, requestHeaders] = await Promise.all([
    sold ? Promise.resolve([]) : cachedInspections(listing.id),
    cachedAgentCards(listing.id),
    cachedListingPhotos(listing.id),
    // A cookie sniff, not a session: only decides whether the visit is counted and which save link to draw.
    looksSignedIn(),
    cachedTimeline(listing.propertyId),
    cachedDueDiligence(listing.propertyId, listing.id),
    sold ? Promise.resolve(null) : cachedComparables(listing.id),
    cachedSimilarHomes(listing.id),
    cachedListingExtras(listing.id),
    headers(),
  ]);

  // ADR 0128: the agents' stars from this site's reviews, after the agents are known.
  const stars = await cachedRatings({ agents: agents.map((a) => a.userId) });
  const { street } = addressLines(listing);
  const timeZone = stateTimeZone(listing.state);
  const now = new Date();
  const hasMap = listing.latitude !== null && listing.longitude !== null;
  const plot = isLandType(listing.propertyType);
  const nextOpen = inspections.find((i) => i.kind === 'open' || i.kind === 'private');
  // Rent has no auction block (DETAIL-PAGES-PLAN step 2); a sold home has neither.
  const auctionAt = look === 'buy' || look === 'build' ? listing.auctionAt : null;
  const host = requestHeaders.get('host');
  const pageUrl = host ? `https://${host}/listing/${listing.id}` : `/listing/${listing.id}`;

  const search = SEARCH_OF[look];
  const loc = `loc=${encodeURIComponent(`${listing.suburb}|${listing.state}|${listing.postcode}`)}`;
  const join = (base: string, q: string) => `${base}${base.includes('?') ? '&' : '?'}${q}`;
  const crumbs = [
    { label: search.label, href: search.href },
    { label: listing.state, href: join(search.href, `state=${encodeURIComponent(listing.state)}`) },
    { label: listing.suburb, href: join(search.href, loc) },
    ...(listing.propertyType
      ? [{ label: listing.propertyType.replace(/^./, (c) => c.toUpperCase()), href: join(search.href, `${loc}&type=${encodeURIComponent(listing.propertyType.toLowerCase())}`) }]
      : []),
  ];

  // The gallery's three small tiles: the floorplan first when there is one (the design's amber tile), then photos.
  const floorplan = extras?.floorplans[0] ?? null;
  const thumbs = photos.slice(1, floorplan ? 3 : 4);
  const shown = 1 + thumbs.length;
  const more = photos.length - shown;

  const landAndZoning = (
    <Suspense fallback={null}>
      <LandAndZoningSection propertyId={listing.propertyId} listingId={listing.id} />
    </Suspense>
  );

  return (
    <WebShell bare account={{ signedIn }}>
      {/* Counted after render, off this page's path (ADR 0051, 0114). */}
      <ActivityBeacon kind="listing_view" listingId={listing.id} />
      <DwellBeacon listingId={listing.id} />
      <main data-skin="portal" data-page="listing-detail" data-look={look} className={`${portalFonts} min-h-screen bg-canvas`}>
        <div className="mx-auto w-full max-w-[920px] px-gutter pb-xl">
          <div className="py-md">
            <Suspense fallback={<SearchBarSkeleton />}>
              <ResultsSearch />
            </Suspense>
          </div>

          <nav aria-label="Breadcrumb" className="mt-1 flex flex-wrap items-center gap-2 text-label-sm text-ink-soft">
            <BackToResults fallback={search.href} />
            <span aria-hidden className="text-line-strong">|</span>
            {crumbs.map((c) => (
              <span key={c.href} className="inline-flex items-center gap-2">
                <Link href={c.href} className="text-ink-soft hover:text-ink">{c.label}</Link>
                <span aria-hidden>&gt;</span>
              </span>
            ))}
            <span className="font-medium text-ink">{street}</span>
          </nav>

          {/* The hero: the agency's strip, the facts on the left, the photos on the right. */}
          <section className="mt-3 overflow-hidden rounded-xl border border-line bg-card shadow-card">
            <AgencyBar listing={listing} size="hero" />
            <div className="grid grid-cols-1 md:grid-cols-[300px_1fr]">
              <div className="flex flex-col justify-between border-b border-line p-5 md:border-r md:border-b-0">
                <div>
                  <div className="flex items-center justify-end gap-4">
                    <ShareButton title={listing.address} />
                    {sold ? null : <ShortlistHeart listingId={listing.id} look="stack" address={street} />}
                  </div>
                  <h1 className="mt-3 text-[20px] font-bold leading-snug tracking-tight text-ink">{listing.address}</h1>
                  <FactsLine listing={listing} look={look} />
                  <PriceBlock listing={listing} look={look} timeZone={timeZone} now={now} />
                </div>
                {!sold && (nextOpen || auctionAt) ? (
                  <div className="mt-6 flex flex-col gap-1.5 border-t border-line-subtle pt-3 text-label-sm text-ink">
                    {nextOpen ? (
                      <div className="flex items-center gap-1.5">
                        <span>Inspection {whenPhrase(nextOpen.startsAt, now, timeZone)}</span>
                        <a href="#inspections" className="font-semibold text-info hover:underline">View all</a>
                      </div>
                    ) : null}
                    {auctionAt ? (
                      <div className="flex items-center gap-1.5">
                        <span className="inline-grid size-4 shrink-0 place-items-center rounded-sm bg-brand text-brand-ink">
                          <Icon name="gavel" className="size-[11px]" />
                        </span>
                        <span>Auction {whenPhrase(auctionAt, now, timeZone).replace(/ (\d)/, ' at $1')}</span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="flex flex-col bg-sunken">
                <ListingMedia
                  listing={listing}
                  photoKey={photos[0]?.storageKey ?? null}
                  alt={photos[0]?.caption ?? `${street}, ${listing.suburb}`}
                  sizes="(max-width: 768px) 100vw, 620px"
                  priority
                  // With nothing for the small tiles, the photo takes their row too rather than leaving it empty.
                  className={`${floorplan || thumbs.length ? 'h-[260px]' : 'h-[260px] md:h-full md:min-h-[348px]'} w-full`}
                />
                {floorplan || thumbs.length ? (
                <div className="grid grid-cols-3 gap-0.5 border-t border-card bg-card">
                  {floorplan ? (
                    <a href="#floorplan" className="flex h-[88px] flex-col items-center justify-center bg-notice-soft text-notice">
                      <Icon name="floorplan" className="size-6" />
                      <span className="mt-0.5 text-[10px] font-medium">Floorplan</span>
                    </a>
                  ) : null}
                  {thumbs.map((p, i) => (
                    <ListingMedia
                      key={p.storageKey}
                      listing={listing}
                      photoKey={p.storageKey}
                      alt={p.caption ?? `${street} — photo ${i + 2}`}
                      sizes="210px"
                      className="h-[88px] w-full"
                    >
                      {i === thumbs.length - 1 && more > 0 ? (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/55">
                          <span className="text-[16px] font-bold text-white">+{more}</span>
                        </div>
                      ) : null}
                    </ListingMedia>
                  ))}
                </div>
                ) : null}
              </div>
            </div>
          </section>

          <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_270px]">
            <div className="flex min-w-0 flex-col gap-6">
              <div>
                {hasMap ? (
                  <div className="overflow-hidden rounded-xl border border-line shadow-card">
                    <ListingMap latitude={listing.latitude} longitude={listing.longitude} label={listing.address} height={220} />
                  </div>
                ) : null}
                {/* Suburb AI (ADR 0080, C5) stays one click from every listing. */}
                <Link
                  href={suburbPath(listing.state, listing.suburb)}
                  className={`${hasMap ? 'mt-3 ' : ''}inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-card px-3.5 py-1.5 text-body-sm font-medium text-ink hover:bg-sunken`}
                >
                  <Icon name="sparkle" className="size-[15px] text-info" />
                  Explore nearby
                </Link>
              </div>

              {/* A plot's planning facts matter more than its description (DETAIL-PAGES-PLAN step 2). */}
              {look === 'build' && plot ? landAndZoning : null}

              {listing.headline || listing.description ? (
                <DetailSection id="about" title={listing.headline ?? 'About this property'}>
                  <p className="mt-1.5 text-label-sm font-semibold uppercase tracking-wide text-ink-faint">{street}, {listing.suburb}</p>
                  {listing.description ? (
                    <div className="mt-3 text-body-md leading-relaxed text-ink-soft">
                      <ReadMore>
                        {listing.description.split(/\n{2,}/).map((para, i) => (
                          <p key={i} className="mb-2">{para}</p>
                        ))}
                      </ReadMore>
                    </div>
                  ) : null}
                </DetailSection>
              ) : null}

              <FeaturesSection listing={listing} />

              {sold ? <SimilarHomes homes={similar} /> : null}

              {sold ? null : <InspectionTimes listing={listing} inspections={inspections} street={street} now={now} timeZone={timeZone} />}

              {auctionAt ? <AuctionBlock listing={listing} at={auctionAt} now={now} timeZone={timeZone} url={pageUrl} /> : null}

              <Immersive extras={extras} />

              {/* What the page had before the redesign, below the design's sections (DETAIL-PAGES-PLAN step 2). */}
              <Timeline entries={timeline} currentListingId={listing.id} />
              {sold ? null : (
                <>
                  <CostsToBuy channel={listing.channel} state={listing.state} priceFrom={listing.priceFrom} priceTo={listing.priceTo} />
                  <ExplainHome listingId={listing.id} comparables={comps} suburb={listing.suburb} suburbHref={suburbPath(listing.state, listing.suburb)} />
                  <SimilarHomes homes={similar} />
                </>
              )}
              <LookLikeThis photoId={photos[0]?.id ?? null} />
              {sold ? null : <PlanRenovationLink listingId={listing.id} channel={listing.channel} />}
              {look === 'build' && plot ? null : landAndZoning}
              <ListingReviews listingId={listing.id} />
              {sold ? null : (
                <>
                  <BeforeYouBuy state={listing.state} facts={facts} scope={`listing:${listing.id}`} subject={{ listingId: listing.id }} />
                  <DueDiligence state={listing.state} />
                </>
              )}
            </div>

            <aside className="grid gap-4 lg:sticky lg:top-[calc(var(--frame-bar)+1.5rem)]">
              <AgencyCard
                listing={listing}
                agents={agents}
                look={look}
                ratings={stars.agents}
                save={
                  <>
                    {sold ? null : <ShortlistHeart listingId={listing.id} look="block" address={street} />}
                    <WatchButton propertyId={listing.propertyId} returnTo={`/listing/${listing.id}`} />
                  </>
                }
              />
              <EnquiryForm
                listingId={listing.id}
                agencyName={listing.agencyName}
                title={sold ? 'Ask about a similar home' : 'Get in touch'}
                initialMessage={sold ? "I'm looking for a home like this one. Do you have anything similar for sale?" : undefined}
              />
            </aside>
          </div>
        </div>
      </main>
    </WebShell>
  );
}
