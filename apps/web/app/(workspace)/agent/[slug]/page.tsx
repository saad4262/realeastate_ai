import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { DirectoryKind, TypeRow } from '@repo/core/listings';
import { WebShell } from '../../../../components/web-shell';
import { looksSignedIn } from '../../../../lib/session';
import { portalFonts } from '../../../portal-fonts';
import { cachedAgentPage, cachedDirectoryListings, cachedRatings } from '../../../../lib/cached';
import { Box, CARD, compact, ContactButtons, ContactCard, Cover, KindMenu, ListingsMapAndList, NotSet, Portrait, ReviewTags, Socials, StarsLine, Strip } from '../../../../components/directory-page';
import { ReviewsSection } from '../../../../components/site-reviews';
import { BackToResults, ReadMore, ShareButton } from '../../../../components/listing-detail-client';
import { Glyph } from '../../../../components/icons';

export const dynamic = 'force-dynamic';

const KINDS: { key: DirectoryKind; label: string; sold: boolean; noun: string; empty: string }[] = [
  { key: 'sold', label: 'Sold', sold: true, noun: 'sold', empty: 'No sales on this site in the last 12 months.' },
  { key: 'for_sale', label: 'For sale', sold: false, noun: 'for sale', empty: 'Nothing for sale right now.' },
];

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = await cachedAgentPage((await params).slug);
  return { title: a ? `${a.name}, ${a.agency.name} — Property Platform` : 'Agent not found — Property Platform' };
}

const years = (n: number) => `${n} ${n === 1 ? 'year' : 'years'} experience`;

/**
 * An agent's page, drawn to Stitch "Browse Pakenham (1, v5)". Public for an agent with a profile who is an active
 * member of a not-suspended agency and is named on a public listing or a sale in 12 months. Photo, bio, specialties and
 * experience show only from a public profile. Every figure is SQL over this site's last 12 months.
 */
export default async function AgentPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const a = await cachedAgentPage((await params).slug);
  if (!a) notFound();
  const wanted = (await searchParams).show;
  const show = KINDS.find((k) => k.key === wanted) ?? KINDS[0]!;
  const [signedIn, stars, listings] = await Promise.all([
    looksSignedIn(),
    cachedRatings({ agents: [a.userId] }),
    cachedDirectoryListings({ agentUserId: a.userId }, show.key, 12),
  ]);
  const rating = stars.agents.get(a.userId);
  const target = { agentUserId: a.userId };
  const first = a.name.split(/\s+/)[0] ?? a.name;
  const total = a.soldAsLead + a.soldAsSecondary;
  const h3 = 'm-0 text-[13px] font-bold text-ink';

  return (
    <WebShell bare account={{ signedIn }}>
      <main data-skin="portal" data-page="agent-page" className={`${portalFonts} min-h-screen bg-canvas`}>
        <div className="w-full px-6 pb-20 pt-5">
          <div className="relative mx-auto max-w-[920px]">
            <div className="mb-2.5 lg:absolute lg:-left-10 lg:top-3.5 lg:mb-0">
              <BackToResults fallback="/agents" round />
            </div>

            <section className={`overflow-hidden ${CARD}`}>
              <Strip name={a.agency.name} color={a.agency.color} logoUrl={a.agency.logoUrl} size="lg" />
              <Cover />
              <div className="flex flex-col justify-between gap-4 px-5 py-4 md:flex-row md:items-center">
                <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="size-[88px] shrink-0 self-start rounded-full bg-linear-to-tr from-[#FEE500] via-[#F97316] to-[#D91643] p-[3px] sm:self-center">
                    <div className="size-full overflow-hidden rounded-full bg-card p-[2px]">
                      <Portrait name={a.name} photoKey={a.photoKey} photoUrl={a.photoUrl} className="size-full" />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h1 className="m-0 text-[20px] font-bold leading-tight tracking-tight text-ink">{a.name}</h1>
                      <ShareButton title={a.name} iconOnly />
                    </div>
                    <p className="m-0 mt-0.5 text-[12px] text-ink/70">
                      {a.jobTitle ?? <NotSet what="Job title" />} at{' '}
                      <Link href={`/agency/${a.agency.slug}`} className="text-ink/70 underline hover:text-ink">{a.agency.name}</Link>
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink/80">
                      <span className="inline-flex items-center gap-1">
                        <Glyph name="workspace_premium" className="size-[15px] text-ink-soft" />
                        {a.yearsExperience ? years(a.yearsExperience) : <NotSet what="Experience" />}
                      </span>
                      <StarsLine rating={rating} href="#reviews" />
                    </div>
                    <ReviewTags size="md" />
                  </div>
                </div>
                <ContactButtons target={target} to={a.name} phone={a.phone} callLabel="Call" />
              </div>
            </section>

            <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              <div className="flex min-w-0 flex-col gap-5 lg:col-span-8">
                <Box id="performance" title={`${first}'s performance snapshot`} note="Performance in the last 12 months on this site.">
                  <dl className="m-0 mt-4 grid grid-cols-2 gap-4 rounded-lg bg-canvas p-4 text-center sm:grid-cols-4">
                    {[
                      [compact(a.medianPrice), 'Median sold price'],
                      [a.medianDays === null ? '—' : String(a.medianDays), 'Median days advertised'],
                      [String(a.soldAsLead), 'Properties sold (as lead agent)'],
                      [String(a.soldAsSecondary), 'Properties sold (as secondary agent)'],
                    ].map(([value, label]) => (
                      <div key={label} className="flex flex-col-reverse">
                        <dt className="mt-0.5 text-[11px] leading-tight text-ink-soft">{label}</dt>
                        <dd className="m-0 text-[18px] font-bold tabular-nums text-ink">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </Box>

                <Box id="properties" title={`${first}'s properties`} note={show.sold ? `Properties recently sold by ${first} in the last 12 months.` : `Properties ${first} has for sale now.`}>
                  <KindMenu options={KINDS} current={show.key} hrefFor={(k) => `/agent/${a.slug}${k === 'sold' ? '' : `?show=${k}`}#properties`} />
                  <ListingsMapAndList listings={listings} sold={show.sold} empty={show.empty} noun={show.noun} mapHeight={230} />
                </Box>

                <Box title={`${first}'s performance`} note={`In the last 12 months ${a.name} has sold ${total} ${total === 1 ? 'property' : 'properties'}${a.medianPrice !== null ? ` with a median sold price of ${compact(a.medianPrice)}` : ''} on this site.`}>
                  <div className="mt-4 divide-y divide-line border-y border-line">
                    {[
                      ['Properties sold *', String(total), (t: TypeRow) => `${t.sold} sold`],
                      ['Median sold price', compact(a.medianPrice), (t: TypeRow) => compact(t.medianPrice)],
                      ['Median days advertised', a.medianDays === null ? '—' : `${a.medianDays} days`, (t: TypeRow) => (t.medianDays === null ? '—' : `${t.medianDays} days`)],
                    ].map(([label, value, per]) => (
                      <div key={label as string} className="grid grid-cols-1 items-center gap-4 py-4 sm:grid-cols-12">
                        <div className="sm:col-span-4">
                          <p className="m-0 text-[12px] font-semibold text-ink/80">{label as string}</p>
                          <p className="m-0 mt-0.5 text-[28px] font-bold leading-tight tabular-nums text-ink">{value as string}</p>
                        </div>
                        <dl className="m-0 flex flex-col gap-1.5 text-[12px] sm:col-span-8">
                          {a.byType.map((t) => (
                            <div key={t.type} className="flex items-center justify-between">
                              <dt className="text-ink-soft">{t.type}</dt>
                              <dd className="m-0 font-semibold tabular-nums text-ink">{(per as (t: TypeRow) => string)(t)}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 text-[11px] leading-relaxed text-ink-soft">
                    <p className="m-0">* Properties sold may include other property types not listed here.</p>
                    <p className="m-0">Statistics are based on this site&rsquo;s sold listings in the last 12 months.</p>
                  </div>
                </Box>

                <Box id="about" title={`About ${first}`} note={a.yearsExperience ? years(a.yearsExperience) : undefined}>
                  <div className="mt-3 text-[12px] leading-relaxed text-ink/80">
                    {!a.bio ? (
                      <NotSet what="About" />
                    ) : a.bio.length > 400 ? (
                      <ReadMore>{a.bio.split(/\n{2,}/).map((p, i) => <p key={i} className="m-0 mb-2">{p}</p>)}</ReadMore>
                    ) : (
                      a.bio.split(/\n{2,}/).map((p, i) => <p key={i} className="m-0 mb-2">{p}</p>)
                    )}
                  </div>
                  <div className="mt-5">
                    <h3 className={h3}>Specialties</h3>
                    {a.specialties.length ? (
                      <ul className="m-0 mt-1.5 list-none space-y-1 p-0 text-[12px] leading-relaxed text-ink/80">
                        {a.specialties.map((s) => <li key={s}>- {s}</li>)}
                      </ul>
                    ) : <p className="m-0 mt-1.5"><NotSet what="Specialties" /></p>}
                  </div>
                  <div className="mt-5">
                    <h3 className={h3}>Awards</h3>
                    <p className="m-0 mt-1.5"><NotSet what="Awards" /></p>
                  </div>
                  <div className="mt-5">
                    <h3 className={h3}>Community involvement</h3>
                    <p className="m-0 mt-1.5"><NotSet what="Community involvement" /></p>
                  </div>
                  <div className="mt-5 flex items-center gap-3 border-t border-line pt-4">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-soft">View other profiles</span>
                    <Socials marks={['instagram', 'facebook']} />
                  </div>
                </Box>

                <div className={`p-5 ${CARD}`}>
                  <ReviewsSection target={target} name={a.name} rating={rating} first />
                </div>
              </div>

              <aside className="lg:sticky lg:top-[calc(var(--frame-bar)+1.5rem)] lg:col-span-4">
                <ContactCard
                  stripName={a.agency.name}
                  color={a.agency.color}
                  logoUrl={a.agency.logoUrl}
                  head={
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-3">
                        <Portrait name={a.name} photoKey={a.photoKey} photoUrl={a.photoUrl} className="size-12 border border-line" />
                        <div className="min-w-0">
                          <p className="m-0 text-[14px] font-bold leading-snug text-ink">{a.name}</p>
                          <div className="mt-0.5"><StarsLine rating={rating} className="text-[11px]" /></div>
                        </div>
                      </div>
                      <span className="p-1"><ShareButton title={a.name} iconOnly className="size-[15px]" /></span>
                    </div>
                  }
                  buttons={<ContactButtons target={target} to={a.name} phone={a.phone} callLabel="Call" stacked />}
                  socials={<Socials marks={['instagram', 'facebook']} />}
                />
              </aside>
            </div>
          </div>
        </div>
      </main>
    </WebShell>
  );
}
