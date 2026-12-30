import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { addressLines, isLandType, listingLook, specLine, type ListingLook } from '@repo/core/listings/format';
import { stateTimeZone } from '@repo/core/inspections/plan';
import { propertyTypeLabel } from '@repo/core/listings/schema';
import { WebShell } from '../../../../components/web-shell';
import { looksSignedIn } from '../../../../lib/session';
import { ActivityBeacon } from '../../../../components/activity-beacon';
import { ListingMap } from '../../../../components/listing-map';
import { EnquiryForm } from '../../../../components/enquiry-form';
import { PrivateOfferForm } from '../../../../components/private-offer-form';
import { WatchButton } from '../../../../components/watch-button';
import { ShortlistHeart } from '../../../../components/shortlist-heart';
import { SimilarHomes } from '../../../../components/similar-homes';
import { Immersive } from '../../../../components/immersive';
import { suburbPath } from '../../../../lib/suburb-slug';
import { LandAndZoningSection } from '../../../../components/land-and-zoning';
import { SitePlanSection, sitePlanHref } from '../../../../components/site-plan';
import { DwellBeacon } from '../../../../components/dwell-beacon';
import { ResultsSearch } from '../../../../components/results-search';
import { SearchBarSkeleton } from '../../../../components/skeletons';
import { Timeline } from '../../../../components/listing-sections';
import { Icon } from '../../../../components/icons';
import { ListingGallery } from '../../../../components/listing-gallery';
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
  cachedSimilarHomes,
  cachedListingExtras,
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
  const [inspections, agents, photos, signedIn, timeline, similar, extras, requestHeaders] = await Promise.all([
    sold ? Promise.resolve([]) : cachedInspections(listing.id),
    cachedAgentCards(listing.id),
    cachedListingPhotos(listing.id),
    // A cookie sniff, not a session: only decides whether the visit is counted and which save link to draw.
    looksSignedIn(),
    // The history is drawn only on the Sold look (ADR 0138), so a live ad does not read it.
    sold ? cachedTimeline(listing.propertyId) : Promise.resolve([]),
    cachedSimilarHomes(listing.id),
    cachedListingExtras(listing.id),
    headers(),
  ]);

  // ADR 0128: the agents' stars from this site's reviews, after the agents are known.
  const stars = await cachedRatings({ agents: agents.map((a) => a.userId) });
  const { street } = addressLines(listing);
  // The address's latest sale, by the order createPrivateOffer routes on: only its page takes an offer, so the agency
  // on screen is the one that receives it (ADR 0012). Under offer elsewhere at the address, the server refuses offers.
  const lastSale = sold && timeline.find((e) => e.status === 'sold')?.listingId === listing.id;
  const offer = lastSale && !timeline.some((e) => e.status === 'under_offer');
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
      ? [{ label: propertyTypeLabel(listing.propertyType), href: join(search.href, `${loc}&type=${encodeURIComponent(listing.propertyType.toLowerCase())}`) }]
      : []),
  ];

  // The gallery's amber Floorplan tile, when there is one (ListingGallery draws the rest).
  const floorplan = extras?.floorplans[0] ?? null;

  const landAndZoning = (
    <Suspense fallback={null}>
      <LandAndZoningSection propertyId={listing.propertyId} listingId={listing.id} />
    </Suspense>
  );

  // The design's AI buttons are questions for the property guide (the skills answer there), not sections on the page.
  const ask = (q: string) => `/chat?ask=${encodeURIComponent(q)}`;
  const pill = 'inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-card px-3.5 py-1.5 text-body-sm font-medium text-ink hover:bg-sunken';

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
                    {sold ? (
                      <WatchButton propertyId={listing.propertyId} returnTo={`/listing/${listing.id}`} />
                    ) : (
                      <ShortlistHeart listingId={listing.id} look="stack" address={street} />
                    )}
                  </div>
                  <h1 className="mt-3 text-[20px] font-bold leading-snug tracking-tight text-ink">{listing.address}</h1>
                  <FactsLine listing={listing} look={look} />
                  <PriceBlock listing={listing} look={look} timeZone={timeZone} now={now} lastSale={lastSale} />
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

              <ListingGallery
                listing={listing}
                photos={photos.map((p) => ({ key: p.storageKey, caption: p.caption }))}
                floorplanHref={floorplan ? '#floorplan' : null}
                sitePlanHref={sitePlanHref(listing.state, listing.latitude, listing.longitude)}
                alt={`${street}, ${listing.suburb}`}
              />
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
                <div className={`${hasMap ? 'mt-3 ' : ''}flex flex-wrap gap-2`}>
                  <Link href={suburbPath(listing.state, listing.suburb)} className={pill}>
                    <Icon name="sparkle" className="size-[15px] text-info" />
                    Explore nearby
                  </Link>
                </div>
              </div>

              {/* ADR 0149: the lot and house outline from the state's land records; its tile sits beside the photos. */}
              <Suspense fallback={null}>
                <SitePlanSection state={listing.state} lat={listing.latitude} lng={listing.longitude} />
              </Suspense>

              {/* ADR 0129: the agency's own highlights, written by a person in the console (AGENTS.md #7). */}
              <DetailSection id="highlights" title="Property highlights">
                <Link href={ask(`What is the lifestyle like around ${listing.address}? Cafes, parks, transport and schools nearby.`)} className={`mt-3 ${pill}`}>
                  <Icon name="sparkle" className="size-[15px] text-info" />
                  Discover lifestyle
                </Link>
                {listing.highlights.length ? (
                  <ul className="m-0 mt-4 grid list-none gap-3 p-0">
                    {listing.highlights.map((h, i) => (
                      <li key={i} className="flex items-start gap-3">
                        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full border border-line bg-card text-ink-soft">
                          <Icon name={i === 0 ? 'home' : i === 1 ? 'outdoor' : 'pin'} className="size-[18px]" />
                        </span>
                        <span>
                          <span className="block text-body-sm font-semibold text-ink">{h.title}</span>
                          {h.detail ? <span className="block text-label-sm text-ink-soft">{h.detail}</span> : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-body-sm text-ink-faint">Not added yet by the agency.</p>
                )}
              </DetailSection>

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
                  {sold ? null : (
                    <Link href={ask(`Is ${listing.address} a good fit for me?`)} className={`mt-3 ${pill}`}>
                      <Icon name="sparkle" className="size-[15px] text-info" />
                      See if it&rsquo;s a fit
                    </Link>
                  )}
                </DetailSection>
              ) : null}

              <FeaturesSection listing={listing} />

              {sold ? <SimilarHomes homes={similar} /> : null}

              {sold ? null : <InspectionTimes listing={listing} inspections={inspections} street={street} now={now} timeZone={timeZone} />}

              {/* Only when the agency set an auction in Open homes: a private sale has none, so no empty box. */}
              {auctionAt ? <AuctionBlock listing={listing} at={auctionAt} now={now} timeZone={timeZone} url={pageUrl} /> : null}

              <Immersive extras={extras} />

              {/* Every sale at this address, newest first, by agency and agent (ADR 0013). Only on the Sold look: a live ad shows none (ADR 0138). */}
              {sold ? <Timeline entries={timeline} /> : null}
              {/* Costs, AI explainers, similar homes, zoning, reviews and due diligence are parked: buyers ask the guide or the skill. */}
            </div>

            <aside className="grid gap-4 lg:sticky lg:top-[calc(var(--frame-bar)+1.5rem)]">
              <AgencyCard
                listing={listing}
                agents={agents}
                look={look}
                ratings={stars.agents}
                offer={offer}
                save={sold ? null : <ShortlistHeart listingId={listing.id} look="block" address={street} />}
              />
              {offer ? <PrivateOfferForm propertyId={listing.propertyId} propertyAddress={listing.address} signedIn={signedIn} /> : null}
              {/* As the design: only the card's two buttons show; "Get in touch" (or any #enquire link) opens the form. */}
              {offer ? null : <div className="hidden has-[:target]:block">
              <EnquiryForm
                listingId={listing.id}
                agencyName={listing.agencyName}
                title={sold ? 'Ask about a similar home' : 'Get in touch'}
                initialMessage={sold ? "I'm looking for a home like this one. Do you have anything similar for sale?" : undefined}
              />
              </div>}
            </aside>
          </div>
        </div>
      </main>
    </WebShell>
  );
}
