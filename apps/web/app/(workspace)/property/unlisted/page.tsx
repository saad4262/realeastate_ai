import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { WebShell } from '../../../../components/web-shell';
import { looksSignedIn } from '../../../../lib/session';
import { ListingMap } from '../../../../components/listing-map';
import { Card, Chip, DueDiligence, NotConnected, SpecBar, type SpecTile } from '../../../../components/listing-sections';
import { BeforeYouBuy } from '../../../../components/before-you-buy';
import { ListingMedia } from '../../../../components/listing-card';
import { Icon } from '../../../../components/icons';
import { portalFonts } from '../../../portal-fonts';
import { parseAddress } from '../../../../lib/address-params';

/**
 * An address we hold no record of (the home page's Address tab, via /address).
 *
 * The /property/[id] layout, so the visitor sees one detail page: the address and its pin are the only facts, both from
 * the place the visitor picked, and every field our records would fill says "Not defined". Nothing is read from the
 * database, so this page can reveal nothing — a draft or under-offer address lands here exactly like an unknown one.
 */
export const dynamic = 'force-dynamic';

// Not indexed: the page is built from its URL, so a crawler could mint one for any address.
export const metadata: Metadata = { title: 'Property — Property Platform', robots: { index: false, follow: false } };

const NOT_DEFINED = 'Not defined';

export default async function UnlistedAddressPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const a = parseAddress(
    Object.entries(await searchParams).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v] as [string, string]] : [])),
  );
  if (a.lat === undefined || a.lng === undefined || !a.number || !a.street || !a.suburb || !a.state) notFound();

  const street = `${a.unit ? `${a.unit}/` : ''}${a.number} ${a.street}`;
  const locality = [`${a.suburb},`, a.state, a.postcode].filter(Boolean).join(' ');
  const address = `${street}, ${locality}`;
  const signedIn = await looksSignedIn();

  const specs: SpecTile[] = [
    { icon: 'bed', value: NOT_DEFINED, label: 'Bedrooms' },
    { icon: 'bath', value: NOT_DEFINED, label: 'Bathrooms' },
    { icon: 'car', value: NOT_DEFINED, label: 'Car spaces' },
    { icon: 'ruler', value: NOT_DEFINED, label: 'Land size' },
    { icon: 'home', value: NOT_DEFINED, label: 'Type' },
  ];
  const tabs = [
    { href: '#overview', label: 'Overview' },
    { href: '#history', label: 'Property history' },
    { href: '#map', label: 'Location' },
  ];
  // No listing row: the gallery draws its placeholder house for this address.
  const media = { id: 'unlisted', mainPhotoKey: null, address, suburb: a.suburb };

  return (
    <WebShell bare account={{ signedIn }}>
      <main data-skin="portal" data-page="property-detail" data-look="unlisted" className={`${portalFonts} min-h-screen bg-canvas`}>
        <div className="mx-auto w-full max-w-[1200px] px-gutter pb-xl">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-x-2 gap-y-1 py-md text-body-sm text-ink-soft">
            <Link href="/home" className="text-ink-soft hover:text-brand">
              Home
            </Link>
            <span aria-hidden className="text-ink-faint">/</span>
            <Link href={`/search?state=${encodeURIComponent(a.state)}`} className="text-ink-soft hover:text-brand">
              {a.state}
            </Link>
            <span aria-hidden className="text-ink-faint">/</span>
            <Link
              href={`/search?suburb=${encodeURIComponent(a.suburb)}&state=${encodeURIComponent(a.state)}`}
              className="text-ink-soft hover:text-brand"
            >
              {a.suburb} {a.postcode}
            </Link>
            <span aria-hidden className="text-ink-faint">/</span>
            <span className="truncate text-ink">{street}</span>
          </nav>

          <div className="grid gap-2 overflow-hidden rounded-xl sm:grid-cols-3 sm:grid-rows-2">
            <ListingMedia
              listing={media}
              photoKey={null}
              alt={`${street}, ${a.suburb}`}
              sizes="(max-width: 640px) 100vw, 66vw"
              priority
              className="aspect-[16/10] sm:col-span-2 sm:row-span-2 sm:aspect-auto sm:h-full sm:min-h-[22rem]"
            >
              <div className="absolute left-md top-md flex flex-wrap gap-1.5">
                <span className="rounded-sm bg-black/70 px-2 py-1 text-label-sm uppercase text-white backdrop-blur-sm">
                  Off market
                </span>
              </div>
            </ListingMedia>
            <ListingMedia listing={media} photoKey={null} alt={`${street} — photo 2`} sizes="(max-width: 640px) 100vw, 33vw" className="hidden aspect-[4/3] sm:block" />
            <ListingMedia listing={media} photoKey={null} alt={`${street} — photo 3`} sizes="(max-width: 640px) 100vw, 33vw" className="hidden aspect-[4/3] sm:block">
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-sunken text-center text-ink-faint">
                <Icon name="gallery" className="size-6" />
                <span className="font-display text-headline-md leading-none">0</span>
                <span className="text-label-sm uppercase tracking-wide">photos</span>
              </div>
            </ListingMedia>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-sm py-sm">
            <div className="flex flex-wrap items-center gap-sm">
              <Chip icon="verified" tone="neutral">
                Not currently on the market
              </Chip>
              <a href="#map" className="text-body-sm text-ink-soft hover:text-brand">
                <Chip icon="pin">On the map</Chip>
              </a>
            </div>
          </div>

          <div className="sticky top-(--frame-bar) z-30 -mx-gutter mb-lg border-y border-line-subtle bg-card px-gutter shadow-card">
            <nav aria-label="On this page" className="flex h-12 items-center gap-lg overflow-x-auto whitespace-nowrap">
              {tabs.map((t) => (
                <a key={t.href} href={t.href} className="flex h-full items-center text-body-sm text-ink-soft transition-colors hover:text-ink">
                  {t.label}
                </a>
              ))}
            </nav>
          </div>

          <div className="grid items-start gap-lg xl:grid-cols-12">
            <div className="grid gap-lg xl:col-span-8">
              <section
                id="overview"
                className="scroll-mt-[calc(var(--frame-bar)+4rem)] rounded-xl border border-line-subtle bg-card p-lg shadow-card sm:p-margin"
              >
                <div className="flex flex-wrap items-start justify-between gap-sm">
                  <div>
                    <p className="text-label-sm uppercase tracking-wide text-brand">Not on the market</p>
                    <h1 className="font-display text-headline-xl text-ink">{street}</h1>
                  </div>
                  <Chip tone="neutral">Off market</Chip>
                </div>
                <div className="mt-sm">
                  <h2 className="font-display text-headline-md text-ink">{street}</h2>
                  <p className="text-body-md text-ink-soft">{locality}</p>
                </div>
                <div className="mt-md">
                  <SpecBar specs={specs} />
                </div>
                <p className="mt-md text-body-sm text-ink-soft">This address is not in our records yet. Only its location is shown.</p>
              </section>

              <Card id="history" eyebrow="Property telemetry" title="Property history">
                <p className="text-body-md text-ink-soft">{NOT_DEFINED}</p>
              </Card>

              <Card id="map" eyebrow="Local neighbourhood" title={locality}>
                <ListingMap latitude={a.lat} longitude={a.lng} label={address} />
              </Card>

              <Card
                eyebrow="Not connected"
                title="What this page cannot show yet"
                note="Listed so it is clear what is missing, rather than left out or filled in."
              >
                <div className="grid gap-sm">
                  <NotConnected title="Market insights" what="no market data source is connected" />
                  <NotConnected title="Estimated value" what="this platform does not estimate values" />
                  <NotConnected title="Schools & catchment" what="no schools data source is connected" />
                </div>
              </Card>

              <Card id="land" eyebrow="Property Development AI" title="Land and zoning">
                <p className="text-body-md text-ink-soft">{NOT_DEFINED}</p>
              </Card>

              {/* facts [] shows "Nothing in our records" and never draws the AI button, so `subject` is never sent. */}
              <BeforeYouBuy state={a.state} facts={[]} scope={`address:${a.lat},${a.lng}`} subject={{ propertyId: '' }} />

              <DueDiligence state={a.state} />
            </div>

            <aside className="grid gap-lg xl:sticky xl:top-[calc(var(--frame-bar)+4rem)] xl:col-span-4">
              <Card eyebrow="Agent" title="Agency">
                <p className="text-body-md text-ink-soft">{NOT_DEFINED}</p>
              </Card>
              <Card eyebrow="Private offer" title="Make an offer">
                <p className="text-body-md text-ink-soft">{NOT_DEFINED}</p>
              </Card>
            </aside>
          </div>
        </div>
      </main>
    </WebShell>
  );
}
