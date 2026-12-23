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
import { Box, CARD, compact, ContactButtons, ContactCard, Cover, KindTabs, ListingsMapAndList, NotSet, Portrait, ReviewTags, Rooms, Socials, StarsLine, Strip, stripOrYellow, Tile } from '../../../../components/directory-page';
import { ListingMedia } from '../../../../components/listing-card';
import { ReviewsSection } from '../../../../components/site-reviews';
import { BackToResults, ShareButton } from '../../../../components/listing-detail-client';

export const dynamic = 'force-dynamic';

const KINDS: { key: DirectoryKind; label: string; sold: boolean; noun: string; empty: string }[] = [
  { key: 'sold', label: 'Sold', sold: true, noun: 'sold', empty: 'No sales on this site in the last 12 months.' },
  { key: 'for_sale', label: 'For sale', sold: false, noun: 'for sale', empty: 'Nothing for sale right now.' },
  { key: 'leased', label: 'Leased', sold: true, noun: 'leased', empty: 'No leases on this site in the last 12 months.' },
  { key: 'for_rent', label: 'For rent', sold: false, noun: 'for rent', empty: 'Nothing for rent right now.' },
];

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = await cachedAgencyPage((await params).slug);
  return { title: a ? `${a.name} — real estate agency — Property Platform` : 'Agency not found — Property Platform' };
}

const SOURCE = 'Counted from this site’s listings in the last 12 months.';

/**
 * An agency's page, drawn to Stitch "Browse Pakenham (3, v5)". Public only while the agency is not suspended and has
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
  const plural = (n: number) => (n === 1 ? 'property' : 'properties');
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
        <div className="w-full px-6 pb-20 pt-5">
          <div className="relative mx-auto max-w-[920px]">
            <div className="mb-2.5 lg:absolute lg:-left-10 lg:top-3.5 lg:mb-0">
              <BackToResults fallback="/agents?view=agency" round />
            </div>

            <section id="overview" className={`overflow-hidden ${CARD}`}>
              <Strip name={a.name} color={a.color} logoUrl={a.logoUrl} size="lg" />
              <Cover />
              <div className="flex flex-col justify-between gap-4 px-5 pb-3 pt-4 md:flex-row md:items-start">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="m-0 text-[20px] font-bold leading-tight tracking-tight text-ink">{a.name}</h1>
                    <ShareButton title={a.name} iconOnly />
                  </div>
                  <p className="m-0 mt-0.5 text-[12px] text-ink/70">{a.address ?? <NotSet what="Office address" />}</p>
                  <div className="mt-1"><StarsLine rating={rating} href="#reviews" /></div>
                  {a.team.length ? (
                    <div className="mt-2.5 flex items-center gap-2.5">
                      <span className="flex items-center -space-x-2">
                        {a.team.slice(0, 3).map((t) => <Portrait key={t.userId} name={t.name} photoKey={t.photoKey} photoUrl={t.photoUrl} className="size-8 border-2 border-card" />)}
                      </span>
                      <span className="text-[12px] text-ink/70">{a.people} {a.people === 1 ? 'person works' : 'people work'} here</span>
                    </div>
                  ) : null}
                  <ReviewTags size="md" />
                </div>
                <ContactButtons target={target} to={a.name} phone={a.phone} callLabel="Call agency" width="md:w-[236px]" />
              </div>
              <nav aria-label="On this page" className="flex items-center gap-6 overflow-x-auto border-t border-line px-5 text-[12px]">
                {tabs.map(([href, label], i) => (
                  // In-page links, not tabs: the design underlines the first, where the page opens.
                  <a key={href} href={href} className={`whitespace-nowrap border-b-2 py-3 hover:text-ink ${i === 0 ? 'border-ink font-semibold text-ink' : 'border-transparent font-medium text-ink-soft'}`}>
                    {label}
                  </a>
                ))}
              </nav>
            </section>

            <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              <div className="flex min-w-0 flex-col gap-5 lg:col-span-8">
                <Box id="performance" title="Market performance snapshot" info={SOURCE} note={`In the last 12 months ${a.name} has sold ${a.sales.closed} ${plural(a.sales.closed)} and leased ${a.rent.closed} ${plural(a.rent.closed)} on this site.`}>
                  <div className="mt-4">
                    <p className="m-0 mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Sales performance</p>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <Tile icon="monetization_on" value={compact(a.sales.medianPrice)} label="Median sold price" />
                      <Tile icon="schedule" value={a.sales.medianDays === null ? '—' : String(a.sales.medianDays)} label="Median days advertised" />
                      <Tile icon="sell" value={String(a.sales.closed)} label="Properties sold" />
                      <Tile icon="home" value={String(a.sales.onMarket)} label="Properties for sale" />
                    </div>
                  </div>
                  <div className="mt-4">
                    <p className="m-0 mb-2 text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Rent performance</p>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <Tile icon="monetization_on" value={compact(a.rent.medianPrice, 'pw')} label="Median leased price" />
                      <Tile icon="schedule" value={a.rent.medianDays === null ? '—' : String(a.rent.medianDays)} label="Median days advertised" />
                      <Tile icon="home" value={String(a.rent.closed)} label="Properties leased" />
                      <Tile icon="real_estate_agent" value={String(a.rent.onMarket)} label="Properties for rent" />
                    </div>
                  </div>
                </Box>

                {spotlight.length ? (
                  <Box title="Property spotlight" note={`${a.name}'s featured properties`}>
                    {/* Two at a time, the rest a swipe or scroll away (the design's ›). */}
                    <ul className="m-0 mt-3.5 grid list-none snap-x auto-cols-[100%] grid-flow-col gap-3.5 overflow-x-auto p-0 sm:auto-cols-[calc(50%-7px)]">
                      {spotlight.map((l) => {
                        const agent = l.agents[0];
                        return (
                          <li key={l.id} className="relative flex snap-start flex-col overflow-hidden rounded-lg border border-line bg-card shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
                            <Strip name={l.agencyName} color={l.agencyColor} logoUrl={a.logoUrl} size="sm" />
                            <ListingMedia listing={l} sizes="320px" className="h-[155px] w-full bg-[#1E293B]" />
                            <div className="flex-1 p-3.5">
                              <p className="m-0 text-[14px] font-bold text-ink">{priceLabel(l)}</p>
                              <Link href={`/listing/${l.id}`} prefetch={false} className="mt-0.5 block text-[12px] text-ink/80 after:absolute after:inset-0 hover:text-ink">{addressLines(l).street}, {l.suburb}</Link>
                              <Rooms listing={l} gap="gap-2.5" />
                              {l.nextOpenAt ? <p className="m-0 mt-2 text-[11px] text-ink-soft">Open {new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: stateTimeZone(l.state) }).format(l.nextOpenAt)}</p> : null}
                            </div>
                            <div style={stripOrYellow(l.agencyColor)} className="relative flex h-7 items-center justify-end px-3">
                              {agent ? (
                                <>
                                  <span className="absolute -top-5 left-2.5"><Portrait name={agent} photoKey={null} photoUrl={null} className="size-11 border-2 border-card" /></span>
                                  <span className="text-[11px] font-medium">{agent}</span>
                                </>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </Box>
                ) : null}

                <Box id="properties" title="Our properties" info={SOURCE} note={`${a.name} sold ${a.sales.closed} and leased ${a.rent.closed} ${plural(a.rent.closed)} in the last 12 months on this site, and have ${a.sales.onMarket} ${plural(a.sales.onMarket)} for sale and ${a.rent.onMarket} for rent.`}>
                  <KindTabs options={KINDS} current={show.key} hrefFor={(k) => `/agency/${a.slug}${k === 'sold' ? '' : `?show=${k}`}#properties`} />
                  <ListingsMapAndList listings={listings} sold={show.sold} empty={show.empty} noun={show.noun} mapHeight={255} />
                </Box>

                <Box id="about" title={`About ${a.name}`}>
                  {a.address ? <p className="m-0 mt-1 text-[12px] text-ink/80">{a.address}</p> : null}
                  {a.team.length ? (
                    <>
                      <p className="m-0 mb-2 mt-4 text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Our people</p>
                      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
                        {a.team.map((t) => (
                          <li key={t.userId} className="flex items-center gap-3">
                            <Portrait name={t.name} photoKey={t.photoKey} photoUrl={t.photoUrl} className="size-10 border border-line" />
                            <div className="min-w-0">
                              {t.slug ? <Link href={`/agent/${t.slug}`} className="text-[13px] font-semibold text-ink hover:underline">{t.name}</Link> : <span className="text-[13px] font-semibold text-ink">{t.name}</span>}
                              <div><StarsLine rating={stars.agents.get(t.userId)} className="text-[11px]" /></div>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </Box>

                <div className={`p-5 ${CARD}`}>
                  <ReviewsSection target={target} name={a.name} rating={rating} first />
                </div>
              </div>

              <aside className="lg:sticky lg:top-[calc(var(--frame-bar)+1.5rem)] lg:col-span-4">
                <ContactCard
                  stripName={a.name}
                  color={a.color}
                  logoUrl={a.logoUrl}
                  head={
                    <>
                      <p className="m-0 text-[14px] font-bold leading-snug text-ink">{a.name}</p>
                      <div className="mt-1"><StarsLine rating={rating} className="text-[11px]" /></div>
                    </>
                  }
                  buttons={<ContactButtons target={target} to={a.name} phone={a.phone} callLabel="Call agency" stacked />}
                  socials={
                    <Socials marks={['facebook']}>
                      <ShareButton title={a.name} iconOnly />
                    </Socials>
                  }
                />
              </aside>
            </div>
          </div>
        </div>
      </main>
    </WebShell>
  );
}
