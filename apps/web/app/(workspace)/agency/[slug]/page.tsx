import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { DirectoryKind } from '@repo/core/listings';
import { addressLines, priceLabel } from '@repo/core/listings/format';
import { stateTimeZone } from '@repo/core/inspections/plan';
import { WebShell } from '../../../../components/web-shell';
import { looksSignedIn } from '../../../../lib/session';
import { portalFonts } from '../../../portal-fonts';
import { cachedAgencyPage, cachedDirectoryListings, cachedRatings } from '../../../../lib/cached';
import { Box, compact, ContactButtons, ContactCard, Cover, KindTabs, STRIP_YELLOW, ListingsMapAndList, NotSet, Portrait, Strip, Tile } from '../../../../components/directory-page';
import { ListingMedia } from '../../../../components/listing-card';
import { AgencyStrip } from '../../../../components/result-row';
import { ReviewsSection } from '../../../../components/site-reviews';
import { ShareButton } from '../../../../components/listing-detail-client';
import { Stars } from '../../../../components/stars';

export const dynamic = 'force-dynamic';

const KINDS: { key: DirectoryKind; label: string; sold: boolean; empty: string }[] = [
  { key: 'sold', label: 'Sold', sold: true, empty: 'No sales on this site in the last 12 months.' },
  { key: 'for_sale', label: 'For sale', sold: false, empty: 'Nothing for sale right now.' },
  { key: 'leased', label: 'Leased', sold: true, empty: 'No leases on this site in the last 12 months.' },
  { key: 'for_rent', label: 'For rent', sold: false, empty: 'Nothing for rent right now.' },
];

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = await cachedAgencyPage((await params).slug);
  return { title: a ? `${a.name} — real estate agency — Property Platform` : 'Agency not found — Property Platform' };
}

/**
 * An agency's page (DETAIL-PAGES-PLAN step 6, Stitch screen 9). Public only while the agency is not suspended and has
 * something public or sold in 12 months. Every figure is SQL over this site's last 12 months.
 */
export default async function AgencyPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const a = await cachedAgencyPage((await params).slug);
  if (!a) notFound();
  const wanted = (await searchParams).show;
  const show = KINDS.find((k) => k.key === wanted) ?? KINDS[0]!;
  const [signedIn, stars, listings, spotlight] = await Promise.all([
    looksSignedIn(),
    cachedRatings({ agencies: [a.id], agents: a.team.map((t) => t.userId) }),
    cachedDirectoryListings({ agencyId: a.id }, show.key, 12),
    cachedDirectoryListings({ agencyId: a.id }, 'spotlight', 4),
  ]);
  const rating = stars.agencies.get(a.id);
  const target = { agencyId: a.id };
  const tabs = [
    ['#overview', 'Overview'],
    ['#properties', 'Properties'],
    ['#performance', 'Performance'],
    ['#about', 'About'],
    ['#reviews', 'Reviews'],
    ['#contact', 'Contact'],
  ];

  return (
    <WebShell bare account={{ signedIn }}>
      <main data-skin="portal" data-page="agency-page" className={`${portalFonts} min-h-screen bg-canvas`}>
        <div className="mx-auto w-full max-w-[968px] px-6 py-lg">
          <section id="overview" className="overflow-hidden rounded-xl border border-line bg-card shadow-card">
            <Strip name={a.name} color={a.color} logoUrl={a.logoUrl} tall />
            <Cover />
            <div className="flex flex-col gap-4 p-5 md:flex-row md:items-start md:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="m-0 text-[22px] font-bold tracking-tight text-ink">{a.name}</h1>
                  <ShareButton title={a.name} />
                </div>
                <p className="m-0 mt-1 text-body-sm text-ink-soft">{a.address ?? <NotSet what="Office address" />}</p>
                <div className="mt-1.5"><Stars rating={rating} size="md" /></div>
                {a.team.length ? (
                  <div className="mt-3 flex items-center gap-3">
                    <span className="flex -space-x-2">
                      {a.team.slice(0, 5).map((t) => <Portrait key={t.userId} name={t.name} photoKey={t.photoKey} photoUrl={t.photoUrl} size="sm" />)}
                    </span>
                    <span className="text-body-sm text-ink-soft">{a.people} {a.people === 1 ? 'person works' : 'people work'} here</span>
                  </div>
                ) : null}
              </div>
              <ContactButtons target={target} to={a.name} phone={a.phone} callLabel="Call agency" />
            </div>
            <nav aria-label="On this page" className="flex gap-6 overflow-x-auto border-t border-line px-5">
              {tabs.map(([href, label], i) => (
                // In-page links, not tabs: the design underlines the first, where the page opens.
                <a key={href} href={href} className={`whitespace-nowrap border-b-2 py-3 text-body-sm hover:border-ink hover:text-ink ${i === 0 ? 'border-ink font-semibold text-ink' : 'border-transparent text-ink-soft'}`}>
                  {label}
                </a>
              ))}
            </nav>
          </section>

          <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-[1fr_290px]">
            <div className="flex min-w-0 flex-col gap-5">
              <Box id="performance" title="Market performance snapshot" note={`In the last 12 months ${a.name} has sold ${a.sales.closed} and leased ${a.rent.closed} ${a.rent.closed === 1 ? 'property' : 'properties'} on this site.`}>
                <p className="m-0 mt-4 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">Sales performance</p>
                <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Tile icon="chart" value={compact(a.sales.medianPrice)} label="Median sold price" />
                  <Tile icon="history" value={a.sales.medianDays === null ? '—' : String(a.sales.medianDays)} label="Median days advertised" />
                  <Tile icon="verified" value={String(a.sales.closed)} label="Properties sold" />
                  <Tile icon="home" value={String(a.sales.onMarket)} label="Properties for sale" />
                </div>
                <p className="m-0 mt-5 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">Rent performance</p>
                <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Tile icon="chart" value={compact(a.rent.medianPrice, 'pw')} label="Median leased price" />
                  <Tile icon="history" value={a.rent.medianDays === null ? '—' : String(a.rent.medianDays)} label="Median days advertised" />
                  <Tile icon="verified" value={String(a.rent.closed)} label="Properties leased" />
                  <Tile icon="home" value={String(a.rent.onMarket)} label="Properties for rent" />
                </div>
              </Box>

              {spotlight.length ? (
                <Box title="Property spotlight" note={`${a.name}'s homes with an open inspection coming up.`}>
                  <ul className="m-0 mt-4 grid list-none gap-3 p-0 sm:grid-cols-2">
                    {spotlight.map((l) => (
                      <li key={l.id} className="relative overflow-hidden rounded-xl border border-line bg-card">
                        <AgencyStrip listing={{ ...l, agencyColor: l.agencyColor ?? STRIP_YELLOW }} />
                        <ListingMedia listing={l} sizes="320px" className="h-40 w-full" />
                        <div className="grid gap-1 p-3">
                          <p className="m-0 text-[15px] font-bold text-ink">{priceLabel(l)}</p>
                          <Link href={`/listing/${l.id}`} prefetch={false} className="text-body-sm text-ink-soft after:absolute after:inset-0 hover:text-ink">{addressLines(l).street}, {l.suburb}</Link>
                          {l.nextOpenAt ? <p className="m-0 text-[11px] text-ink-faint">Open {new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: stateTimeZone(l.state) }).format(l.nextOpenAt)}</p> : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                </Box>
              ) : null}

              <Box id="properties" title="Our properties" note={`${a.sales.onMarket} for sale and ${a.rent.onMarket} for rent now; ${a.sales.closed} sold and ${a.rent.closed} leased in the last 12 months on this site.`}>
                <KindTabs options={KINDS} current={show.key} hrefFor={(k) => `/agency/${a.slug}${k === 'sold' ? '' : `?show=${k}`}#properties`} />
                <ListingsMapAndList listings={listings} sold={show.sold} empty={show.empty} />
              </Box>

              <Box id="about" title={`About ${a.name}`}>
                {a.address ? <p className="m-0 mt-2 text-body-md text-ink">{a.address}</p> : null}
                {a.team.length ? (
                  <>
                    <p className="m-0 mt-4 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">Our people</p>
                    <ul className="m-0 mt-2 grid list-none gap-3 p-0 sm:grid-cols-2">
                      {a.team.map((t) => (
                        <li key={t.userId} className="flex items-center gap-3">
                          <Portrait name={t.name} photoKey={t.photoKey} photoUrl={t.photoUrl} />
                          <div className="min-w-0">
                            {t.slug ? <Link href={`/agent/${t.slug}`} className="text-body-sm font-semibold text-info hover:underline">{t.name}</Link> : <span className="text-body-sm font-semibold text-ink">{t.name}</span>}
                            <Stars rating={stars.agents.get(t.userId)} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </Box>

              <div className="rounded-xl border border-line bg-card p-5 shadow-card">
                <ReviewsSection target={target} name={a.name} rating={rating} first />
              </div>
            </div>

            <aside className="lg:sticky lg:top-[calc(var(--frame-bar)+1.5rem)]">
              <ContactCard name={a.name} color={a.color} logoUrl={a.logoUrl} rating={rating} share={<ShareButton title={a.name} />}>
                <ContactButtons target={target} to={a.name} phone={a.phone} callLabel="Call agency" stacked />
              </ContactCard>
            </aside>
          </div>
        </div>
      </main>
    </WebShell>
  );
}
