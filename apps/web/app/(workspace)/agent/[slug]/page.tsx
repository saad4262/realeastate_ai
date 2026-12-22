import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { DirectoryKind, TypeRow } from '@repo/core/listings';
import { WebShell } from '../../../../components/web-shell';
import { looksSignedIn } from '../../../../lib/session';
import { portalFonts } from '../../../portal-fonts';
import { cachedAgentPage, cachedDirectoryListings, cachedRatings } from '../../../../lib/cached';
import { Box, compact, ContactButtons, ContactCard, Cover, KindTabs, ListingsMapAndList, NotSet, Portrait, Socials, Strip } from '../../../../components/directory-page';
import { ReviewsSection } from '../../../../components/site-reviews';
import { ReadMore, ShareButton } from '../../../../components/listing-detail-client';
import { Stars } from '../../../../components/stars';
import { Icon } from '../../../../components/icons';

export const dynamic = 'force-dynamic';

const KINDS: { key: DirectoryKind; label: string; sold: boolean; empty: string }[] = [
  { key: 'sold', label: 'Sold', sold: true, empty: 'No sales on this site in the last 12 months.' },
  { key: 'for_sale', label: 'For sale', sold: false, empty: 'Nothing for sale right now.' },
];

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = await cachedAgentPage((await params).slug);
  return { title: a ? `${a.name}, ${a.agency.name} — Property Platform` : 'Agent not found — Property Platform' };
}

/**
 * An agent's page (DETAIL-PAGES-PLAN step 6, Stitch screen 10). Public only for an agent with a profile who is an active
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

  return (
    <WebShell bare account={{ signedIn }}>
      <main data-skin="portal" data-page="agent-page" className={`${portalFonts} min-h-screen bg-canvas`}>
        <div className="mx-auto w-full max-w-[1000px] px-gutter py-lg">
          <section className="overflow-hidden rounded-xl border border-line bg-card shadow-card">
            <Strip name={a.agency.name} color={a.agency.color} logoUrl={a.agency.logoUrl} tall />
            <Cover />
            <div className="flex flex-col gap-4 p-5 md:flex-row md:items-start md:justify-between">
              <div className="flex min-w-0 items-start gap-4">
                <Portrait name={a.name} photoKey={a.photoKey} photoUrl={a.photoUrl} size="lg" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="m-0 text-[22px] font-bold tracking-tight text-ink">{a.name}</h1>
                    <ShareButton title={a.name} />
                  </div>
                  <p className="m-0 mt-0.5"><NotSet what="Job title" /></p>
                  <p className="m-0 mt-0.5 text-body-sm text-ink-soft">
                    at <Link href={`/agency/${a.agency.slug}`} className="text-ink-soft underline hover:text-ink">{a.agency.name}</Link>
                  </p>
                  <p className="m-0 mt-1.5 flex flex-wrap items-center gap-3 text-body-sm text-ink-soft">
                    {a.yearsExperience ? <span className="inline-flex items-center gap-1"><Icon name="verified" className="size-4" />{a.yearsExperience} {a.yearsExperience === 1 ? 'year' : 'years'} experience</span> : <NotSet what="Experience" />}
                    <Stars rating={rating} size="md" />
                  </p>
                </div>
              </div>
              <ContactButtons target={target} to={a.name} phone={a.phone} callLabel="Call" />
            </div>
          </section>

          <div className="mt-5 grid grid-cols-1 items-start gap-5 lg:grid-cols-[1fr_290px]">
            <div className="flex min-w-0 flex-col gap-5">
              <Box id="performance" title={`${first}'s performance snapshot`} note="Performance in the last 12 months on this site.">
                <dl className="m-0 mt-4 grid grid-cols-2 gap-4 rounded-xl bg-sunken/60 p-4 text-center sm:grid-cols-4">
                  {[
                    [compact(a.medianPrice), 'Median sold price'],
                    [a.medianDays === null ? '—' : String(a.medianDays), 'Median days advertised'],
                    [String(a.soldAsLead), 'Properties sold (as lead agent)'],
                    [String(a.soldAsSecondary), 'Properties sold (as secondary agent)'],
                  ].map(([value, label]) => (
                    <div key={label} className="flex flex-col-reverse">
                      <dt className="text-label-sm text-ink-soft">{label}</dt>
                      <dd className="m-0 text-[20px] font-bold tabular-nums text-ink">{value}</dd>
                    </div>
                  ))}
                </dl>
              </Box>

              <Box id="properties" title={`${first}'s properties`} note={show.sold ? `Properties sold by ${first} in the last 12 months.` : `Properties ${first} has for sale now.`}>
                <KindTabs options={KINDS} current={show.key} hrefFor={(k) => `/agent/${a.slug}${k === 'sold' ? '' : `?show=${k}`}#properties`} />
                <ListingsMapAndList listings={listings} sold={show.sold} empty={show.empty} />
              </Box>

              <Box title={`${first}'s performance`} note={`In the last 12 months ${a.name} sold ${total} ${total === 1 ? 'property' : 'properties'} on this site${a.medianPrice !== null ? `, at a median of ${compact(a.medianPrice)}` : ''}.`}>
                {[
                  ['Properties sold', String(total), (t: TypeRow) => `${t.sold} sold`],
                  ['Median sold price', compact(a.medianPrice), (t: TypeRow) => compact(t.medianPrice)],
                  ['Median days advertised', a.medianDays === null ? '—' : `${a.medianDays} days`, (t: TypeRow) => (t.medianDays === null ? '—' : `${t.medianDays} days`)],
                ].map(([label, value, per]) => (
                  <div key={label as string} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-[180px_1fr]">
                    <div>
                      <p className="m-0 text-body-sm font-semibold text-ink">{label as string}</p>
                      <p className="m-0 text-[24px] font-bold tabular-nums text-ink">{value as string}</p>
                    </div>
                    <dl className="m-0 grid gap-1">
                      {a.byType.map((t) => (
                        <div key={t.type} className="flex justify-between text-body-sm">
                          <dt className="text-ink-soft">{t.type}</dt>
                          <dd className="m-0 font-semibold tabular-nums text-ink">{(per as (t: TypeRow) => string)(t)}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
                <p className="m-0 mt-4 border-t border-line pt-3 text-label-sm text-ink-faint">Properties sold may include other property types not listed here. From this site&rsquo;s sold listings in the last 12 months.</p>
              </Box>

              <Box id="about" title={`About ${first}`} note={a.yearsExperience ? `${a.yearsExperience} ${a.yearsExperience === 1 ? 'year' : 'years'} experience` : undefined}>
                <div className="mt-3 text-body-md leading-relaxed text-ink-soft">
                  {!a.bio ? (
                    <NotSet what="About" />
                  ) : a.bio.length > 400 ? (
                    <ReadMore>{a.bio.split(/\n{2,}/).map((p, i) => <p key={i} className="mb-2">{p}</p>)}</ReadMore>
                  ) : (
                    a.bio.split(/\n{2,}/).map((p, i) => <p key={i} className="mb-2">{p}</p>)
                  )}
                </div>
                <h3 className="m-0 mt-5 text-body-md font-bold text-ink">Specialties</h3>
                {a.specialties.length ? (
                  <ul className="m-0 mt-2 grid list-none gap-1 p-0 text-body-sm text-ink-soft">
                    {a.specialties.map((s) => <li key={s}>- {s}</li>)}
                  </ul>
                ) : <p className="m-0 mt-2"><NotSet what="Specialties" /></p>}
                <h3 className="m-0 mt-5 text-body-md font-bold text-ink">Awards</h3>
                <p className="m-0 mt-2"><NotSet what="Awards" /></p>
                <h3 className="m-0 mt-5 text-body-md font-bold text-ink">Community involvement</h3>
                <p className="m-0 mt-2"><NotSet what="Community involvement" /></p>
                <div className="mt-5 flex items-center gap-3 border-t border-line pt-4">
                  <span className="text-label-sm font-semibold uppercase tracking-wide text-ink-soft">View other profiles</span>
                  <Socials />
                </div>
              </Box>

              <div className="rounded-xl border border-line bg-card p-5 shadow-card">
                <ReviewsSection target={target} name={a.name} rating={rating} first />
              </div>
            </div>

            <aside className="lg:sticky lg:top-[calc(var(--frame-bar)+1.5rem)]">
              <ContactCard name={a.name} stripName={a.agency.name} color={a.agency.color} logoUrl={a.agency.logoUrl} rating={rating} portrait={<Portrait name={a.name} photoKey={a.photoKey} photoUrl={a.photoUrl} />} share={<ShareButton title={a.name} />}>
                <ContactButtons target={target} to={a.name} phone={a.phone} callLabel="Call" stacked />
              </ContactCard>
            </aside>
          </div>
        </div>
      </main>
    </WebShell>
  );
}
