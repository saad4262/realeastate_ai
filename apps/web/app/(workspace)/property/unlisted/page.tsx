import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { WebShell } from '../../../../components/web-shell';
import { looksSignedIn } from '../../../../lib/session';
import { ListingMap } from '../../../../components/listing-map';
import { ListingGallery } from '../../../../components/listing-gallery';
import { SitePlanSection, sitePlanHref } from '../../../../components/site-plan';
import { DetailSection } from '../../../../components/listing-detail';
import { BackToResults, ShareButton } from '../../../../components/listing-detail-client';
import { ResultsSearch } from '../../../../components/results-search';
import { SearchBarSkeleton } from '../../../../components/skeletons';
import { Icon, type IconName } from '../../../../components/icons';
import { suburbPath } from '../../../../lib/suburb-slug';
import { portalFonts } from '../../../portal-fonts';
import { parseAddress } from '../../../../lib/address-params';

/**
 * An address we hold no record of (the home page's Address tab, via /address).
 *
 * The /listing/[id] layout, so the visitor sees the one detail page the site has: the address and its pin are the only
 * facts, both from the place the visitor picked, and every field a listing would fill says "Not defined". Nothing we
 * hold is read (the site plan reads only the state's lot and public building outlines, ADR 0149), so this page can
 * reveal nothing — a draft or under-offer address lands here like an unknown one.
 */
export const dynamic = 'force-dynamic';

// Not indexed: the page is built from its URL, so a crawler could mint one for any address.
export const metadata: Metadata = { title: 'Property — Property Platform', robots: { index: false, follow: false } };

const NOT_DEFINED = 'Not defined';
const BUY = '/search?channel=sale';

export default async function UnlistedAddressPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const a = parseAddress(
    Object.entries(await searchParams).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v] as [string, string]] : [])),
  );
  if (a.lat === undefined || a.lng === undefined || !a.number || !a.street || !a.suburb || !a.state) notFound();

  const street = `${a.unit ? `${a.unit}/` : ''}${a.number} ${a.street}`;
  const address = `${street}, ${a.suburb}, ${[a.state, a.postcode].filter(Boolean).join(' ')}`;
  const signedIn = await looksSignedIn();
  const loc = `loc=${encodeURIComponent(`${a.suburb}|${a.state}|${a.postcode ?? ''}`)}`;
  const crumbs = [
    { label: 'Buy', href: BUY },
    { label: a.state, href: `${BUY}&state=${encodeURIComponent(a.state)}` },
    { label: a.suburb, href: `${BUY}&${loc}` },
  ];
  // No listing row: the gallery draws its placeholder house for this address.
  const media = { id: 'unlisted', mainPhotoKey: null, address, suburb: a.suburb };
  const ask = (q: string) => `/chat?ask=${encodeURIComponent(q)}`;
  const pill = 'inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-card px-3.5 py-1.5 text-body-sm font-medium text-ink hover:bg-sunken';
  const fact = (icon: IconName, label: string) => (
    <span className="inline-flex items-center gap-1" title={label}>
      <Icon name={icon} className="size-[15px]" />
      <span className="sr-only">{label}: </span>
      {NOT_DEFINED}
    </span>
  );
  // The agency strip in the design's yellow, as AgencyBar draws it for an agency with no colour of its own.
  const strip = (size: 'hero' | 'card') => (
    <div style={{ backgroundColor: '#FFE512', color: '#111827' }} className={`${size === 'hero' ? 'h-10' : 'h-8'} flex items-center justify-center gap-2 px-4`}>
      <span aria-hidden className={`shrink-0 rounded-[2px] bg-white ${size === 'hero' ? 'size-4' : 'size-3.5'}`} />
      <span className={`truncate font-extrabold italic tracking-tight ${size === 'hero' ? 'text-[16px]' : 'text-[14px]'}`}>{NOT_DEFINED}</span>
    </div>
  );

  return (
    <WebShell bare account={{ signedIn }}>
      <main data-skin="portal" data-page="listing-detail" data-look="unlisted" className={`${portalFonts} min-h-screen bg-canvas`}>
        <div className="mx-auto w-full max-w-[920px] px-gutter pb-xl">
          <div className="py-md">
            <Suspense fallback={<SearchBarSkeleton />}>
              <ResultsSearch />
            </Suspense>
          </div>

          <nav aria-label="Breadcrumb" className="mt-1 flex flex-wrap items-center gap-2 text-label-sm text-ink-soft">
            <BackToResults fallback={BUY} />
            <span aria-hidden className="text-line-strong">|</span>
            {crumbs.map((c) => (
              <span key={c.href} className="inline-flex items-center gap-2">
                <Link href={c.href} className="text-ink-soft hover:text-ink">{c.label}</Link>
                <span aria-hidden>&gt;</span>
              </span>
            ))}
            <span className="font-medium text-ink">{street}</span>
          </nav>

          <section className="mt-3 overflow-hidden rounded-xl border border-line bg-card shadow-card">
            {strip('hero')}
            <div className="grid grid-cols-1 md:grid-cols-[300px_1fr]">
              <div className="flex flex-col justify-between border-b border-line p-5 md:border-r md:border-b-0">
                <div>
                  <div className="flex items-center justify-end gap-4">
                    <ShareButton title={address} />
                  </div>
                  <h1 className="mt-3 text-[20px] font-bold leading-snug tracking-tight text-ink">{address}</h1>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2.5 text-body-sm text-ink-soft">
                    {fact('bed', 'Bedrooms')}
                    {fact('bath', 'Bathrooms')}
                    {fact('car', 'Car spaces')}
                  </div>
                  <div className="mt-4">
                    <p data-testid="listing-price" className="m-0 text-title-sm font-bold text-ink">{NOT_DEFINED}</p>
                  </div>
                </div>
              </div>
              <ListingGallery listing={media} photos={[]} floorplanHref={null} sitePlanHref={sitePlanHref(a.state, a.lat, a.lng)} alt={`${street}, ${a.suburb}`} />
            </div>
          </section>

          <div className="mt-6 grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_270px]">
            <div className="flex min-w-0 flex-col gap-6">
              <div>
                <div id="map" className="overflow-hidden rounded-xl border border-line shadow-card">
                  <ListingMap latitude={a.lat} longitude={a.lng} label={address} height={220} />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={suburbPath(a.state, a.suburb)} className={pill}>
                    <Icon name="sparkle" className="size-[15px] text-info" />
                    Explore nearby
                  </Link>
                </div>
              </div>

              {/* ADR 0149: public land records only, so this page still reveals nothing we hold. */}
              <Suspense fallback={null}>
                <SitePlanSection state={a.state} lat={a.lat} lng={a.lng} />
              </Suspense>

              <DetailSection id="highlights" title="Property highlights">
                <Link href={ask(`What is the lifestyle like around ${address}? Cafes, parks, transport and schools nearby.`)} className={`mt-3 ${pill}`}>
                  <Icon name="sparkle" className="size-[15px] text-info" />
                  Discover lifestyle
                </Link>
                <p className="mt-3 text-body-sm text-ink-faint">{NOT_DEFINED}</p>
              </DetailSection>

              <DetailSection id="about" title="About this property">
                <p className="mt-1.5 text-label-sm font-semibold uppercase tracking-wide text-ink-faint">{street}, {a.suburb}</p>
                <p className="mt-3 text-body-md leading-relaxed text-ink-soft">{NOT_DEFINED}</p>
              </DetailSection>

              <DetailSection id="features" title="Property features">
                <ul className="m-0 mt-3 grid list-none gap-2 p-0">
                  {(
                    [
                      ['ruler', 'Land size'],
                      ['home', 'Building size'],
                      ['car', 'Car spaces'],
                    ] as const
                  ).map(([icon, label]) => (
                    <li key={label} className="flex items-center gap-2.5 text-body-md text-ink">
                      <Icon name={icon} className="size-[18px] text-ink-soft" />
                      {label}: {NOT_DEFINED}
                    </li>
                  ))}
                </ul>
              </DetailSection>
            </div>

            <aside className="grid gap-4 lg:sticky lg:top-[calc(var(--frame-bar)+1.5rem)]">
              <div data-testid="agency-card" className="overflow-hidden rounded-xl border border-line bg-card shadow-card">
                {strip('card')}
                <div className="p-4">
                  <p className="m-0 text-body-sm font-semibold text-info">Agency: {NOT_DEFINED}</p>
                  <p className="mt-0.5 text-[10px] leading-snug text-ink-soft">Agent: {NOT_DEFINED}</p>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </main>
    </WebShell>
  );
}
