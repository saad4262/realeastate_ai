import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatLoc, parseLoc, type PlaceRef } from '@repo/core/listings/url';
import { MAX_SEARCH_PLACES } from '@repo/core/listings/schema';
import { WebShell } from '../../../components/web-shell';
import { ListingMedia } from '../../../components/listing-card';
import { initials, stripStyle } from '../../../components/result-row';
import { AgentLeadButton } from '../../../components/agent-lead-button';
import { mediaUrl } from '@repo/core/media/url';
import { cachedLocalAgencies, cachedLocalAgents, cachedRatings } from '../../../lib/cached';
import { Stars } from '../../../components/stars';
import { looksSignedIn } from '../../../lib/session';
import { portalFonts } from '../../portal-fonts';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Find a local agent — Property Platform',
};

/** "$710k", "$1.2m": a median from SQL, only shortened here (#4). */
const COMPACT = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', notation: 'compact', maximumFractionDigits: 1 });
const money = (n: number | null) => (n === null ? '—' : COMPACT.format(n).toLowerCase());

/**
 * Find agents (ADR 0099), with an Agency tab (ADR 0123): who is selling in these suburbs, or by name.
 *
 * Every figure is a count or a median from SQL (`findLocalAgents`, `findLocalAgencies`), never a score or a rank
 * someone could pay for — the order is most sold, then most for sale. `?view=agency` is the Agency tab; the
 * suburbs and name stay in the URL across the switch, so it is the same search asked of agencies.
 */
export default async function AgentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);
  const places = list(params.loc)
    .map(parseLoc)
    .filter((p): p is PlaceRef => p !== null)
    .slice(0, MAX_SEARCH_PLACES);
  const name = list(params.q)[0]?.trim().slice(0, 80) || undefined;
  const agencyView = list(params.view)[0] === 'agency';
  const asked = places.length > 0 || Boolean(name);

  const [agentsResult, agenciesResult, signedIn] = await Promise.all([
    asked && !agencyView ? cachedLocalAgents({ places, name }) : { agents: [], down: false },
    asked && agencyView ? cachedLocalAgencies({ places, name }) : { agencies: [], down: false },
    looksSignedIn(),
  ]);
  const down = agentsResult.down || agenciesResult.down;
  // ADR 0126: this site's stars for the people and agencies on this page, one statement.
  const stars = await cachedRatings({ agents: agentsResult.agents.map((a) => a.userId), agencies: agenciesResult.agencies.map((a) => a.agencyId) });
  const count = agencyView ? agenciesResult.agencies.length : agentsResult.agents.length;

  const where = places.map((p) => p.suburb).join(', ');
  const noun = agencyView ? 'agencies' : 'agents';
  const heading = where
    ? `Real estate ${noun} in ${where}`
    : name
      ? `${agencyView ? 'Agencies' : 'Agents'} matching “${name}”`
      : `Find a local ${agencyView ? 'agency' : 'agent'}`;

  /** This search with one thing changed: the tab, or a suburb taken out. */
  const href = (change: { agency?: boolean; drop?: PlaceRef }) => {
    const q = new URLSearchParams();
    if (change.agency ?? agencyView) q.set('view', 'agency');
    for (const p of places) if (p !== change.drop) q.append('loc', formatLoc(p));
    if (name) q.set('q', name);
    const s = q.toString();
    return s ? `/agents?${s}` : '/agents';
  };

  return (
    // In the workspace with the sidebar, like /search (ADR 0123); `looksSignedIn` only picks which links to draw.
    <WebShell bare account={{ signedIn }}>
      <div data-skin="portal" data-page="agents" className={`${portalFonts} min-h-screen bg-canvas`}>
        <div className="mx-auto w-full max-w-[1000px] px-gutter py-xl">
          <form
            action="/agents"
            method="get"
            role="search"
            className="flex flex-wrap items-center gap-sm rounded-lg border border-line-subtle bg-card p-sm shadow-card"
          >
            <div className="flex rounded-full bg-sunken p-1" role="group" aria-label="Search for">
              {[
                { on: !agencyView, label: 'Agent', to: href({ agency: false }) },
                { on: agencyView, label: 'Agency', to: href({ agency: true }) },
              ].map((t) => (
                <Link
                  key={t.label}
                  href={t.to}
                  aria-current={t.on ? 'page' : undefined}
                  className={`rounded-full px-md py-1.5 text-body-sm font-semibold ${t.on ? 'bg-card text-ink shadow-card' : 'text-ink-soft hover:text-ink'}`}
                >
                  {t.label}
                </Link>
              ))}
            </div>
            {agencyView ? <input type="hidden" name="view" value="agency" /> : null}
            {places.map((p) => (
              <span key={formatLoc(p)} className="flex items-center gap-1 rounded-full bg-sunken py-1 pl-3 pr-1 text-body-sm text-ink">
                <input type="hidden" name="loc" value={formatLoc(p)} />
                {[p.suburb, [p.state, p.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
                <Link
                  href={href({ drop: p })}
                  aria-label={`Remove ${p.suburb}`}
                  className="grid size-6 place-items-center rounded-full text-ink-soft hover:bg-card hover:text-ink"
                >
                  ×
                </Link>
              </span>
            ))}
            <input
              name="q"
              defaultValue={name ?? ''}
              maxLength={80}
              placeholder={agencyView ? "An agency's name" : "An agent's or agency's name"}
              aria-label={`Search ${noun} by name`}
              className="min-w-40 flex-1 border-0 bg-transparent px-sm py-1.5 text-body-md text-ink outline-none"
            />
            <button type="submit" className="rounded-full bg-brand px-lg py-2 text-body-sm font-semibold text-brand-ink hover:bg-brand-deep">
              Search
            </button>
          </form>

          <h1 className="pt-lg text-headline-xl font-display text-ink">{heading}</h1>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-sm text-body-sm text-ink-soft">
            <span>
              {!asked
                ? 'Search a suburb from the home page (Agents tab), or by name above.'
                : down
                  ? ''
                  : `Showing ${count} ${count === 1 ? 'result' : 'results'}`}
            </span>
            {asked ? (
              <span>
                Sorted by: <span className="font-semibold text-ink">properties sold in the last 12 months</span>
              </span>
            ) : null}
          </div>

          <div className="mt-md grid gap-md">
            {down ? (
              <p className="text-body-md text-ink-soft">
                {agencyView ? 'Agencies' : 'Agents'} are temporarily unavailable. Please try again shortly.
              </p>
            ) : agencyView ? (
              agenciesResult.agencies.map((a) => (
                <Card key={a.agencyId} strip={a.name} color={a.color} logo={a.logoUrl}>
                  <div className="flex flex-col gap-5 p-4 sm:p-5 md:flex-row">
                    <div className="shrink-0 md:w-[290px]">
                      <h2 className="m-0 text-[15px] font-bold leading-snug text-ink">
                        <Link href={`/agency/${a.slug}`} className="text-ink hover:underline">{a.name}</Link>
                      </h2>
                      {a.address ? <p className="m-0 mt-0.5 text-label-sm text-ink-soft">{a.address}</p> : null}
                      <div className="mt-1.5"><Stars rating={stars.agencies.get(a.agencyId)} /></div>
                      <p className="m-0 mt-1.5 text-label-sm text-ink-soft">
                        {a.forSale} for sale · {a.forRent} for rent now
                      </p>
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-3.5">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Stats
                          title="Sales performance"
                          items={[
                            [String(a.soldLastYear), where ? `Properties sold in ${where}` : 'Properties sold'],
                            [a.soldMedianDays === null ? '—' : String(a.soldMedianDays), 'Median days advertised'],
                          ]}
                        />
                        <div className="sm:border-l sm:border-line sm:pl-4">
                          <Stats
                            title="Rent performance"
                            items={[
                              [String(a.leasedLastYear), where ? `Properties leased in ${where}` : 'Properties leased'],
                              [a.leasedMedianDays === null ? '—' : String(a.leasedMedianDays), 'Median days advertised'],
                            ]}
                          />
                        </div>
                      </div>
                      <RecentlySold photos={a.recentSoldPhotos} where={where} />
                      <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                        <AgentLeadButton target={{ agencyId: a.agencyId }} to={a.name} kind="enquiry" suburb={places[0]?.suburb} state={places[0]?.state} />
                        <AgentLeadButton target={{ agencyId: a.agencyId }} to={a.name} kind="appraisal" suburb={places[0]?.suburb} state={places[0]?.state} />
                      </div>
                    </div>
                  </div>
                </Card>
              ))
            ) : (
              agentsResult.agents.map((a) => (
                <Card key={a.userId} strip={a.agencyName} color={a.agencyColor}>
                  <div className="flex flex-col gap-5 p-4 sm:p-5 md:flex-row">
                    <div className="flex shrink-0 items-start gap-4 md:w-[290px]">
                      <Portrait name={a.name} photoKey={a.photoKey} photoUrl={a.photoUrl} />
                      <div className="min-w-0">
                        <h2 className="m-0 text-[15px] font-bold leading-snug text-ink">
                          {a.profileSlug ? <Link href={`/agent/${a.profileSlug}`} className="text-ink hover:underline">{a.name}</Link> : a.name}
                        </h2>
                        <p className="m-0 mt-0.5 text-label-sm text-ink-soft">at {a.agencyName}</p>
                        <div className="mt-1.5"><Stars rating={stars.agents.get(a.userId)} /></div>
                      </div>
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex flex-wrap items-start gap-4">
                          <Stats
                            title={places[0]?.suburb ?? 'Last 12 months'}
                            items={[
                              [String(a.soldLastYear), 'Properties sold'],
                              [money(a.medianSoldPrice), 'Median sold price'],
                              [a.medianDaysOnMarket === null ? '—' : String(a.medianDaysOnMarket), 'Median days advertised'],
                            ]}
                          />
                          {where ? (
                            <div className="border-l border-line pl-4">
                              <Stats title="All suburbs" items={[[String(a.soldEverywhere), 'Properties sold']]} />
                            </div>
                          ) : null}
                        </div>
                        <AgentLeadButton target={{ agentUserId: a.userId }} to={a.name} kind="appraisal" suburb={places[0]?.suburb} state={places[0]?.state} />
                      </div>
                      <RecentlySold photos={a.recentSoldPhotos} where="" />
                    </div>
                  </div>
                </Card>
              ))
            )}
            {asked && !down && count === 0 ? (
              <p className="text-body-md text-ink-soft">
                No {noun} have listed or sold {where ? `in ${where}` : 'under that name'} on this site in the last 12 months.
              </p>
            ) : null}
          </div>
          {asked ? (
            <p className="mt-md text-body-sm text-ink-faint">
              Counts are from listings on this site: sold or leased in the last 12 months, and on the market now.
            </p>
          ) : null}
        </div>
      </div>
    </WebShell>
  );
}

function Card({ strip, color, logo, children }: { strip: string; color: string | null; logo?: string | null; children: ReactNode }) {
  const style = stripStyle(color);
  return (
    <article className="overflow-hidden rounded-xl border border-line bg-card shadow-card">
      <div style={style} className={`flex h-7 items-center px-4 ${style ? '' : 'border-b border-line bg-sunken text-ink'}`}>
        {logo ? (
          /* eslint-disable-next-line @next/next/no-img-element -- an agency's own logo link, any host */
          <img src={logo} alt={strip} className="max-h-5" />
        ) : (
          <span className="truncate text-[13px] font-extrabold italic tracking-tight">{strip}</span>
        )}
      </div>
      {children}
    </article>
  );
}

/** A titled row of figures, each a number over its label. Every one of them is a count or a median from SQL. */
function Stats({ title, items }: { title: string; items: [string, string][] }) {
  return (
    <div>
      <p className="m-0 mb-1 text-[10px] font-medium text-ink-soft">{title}</p>
      <dl className="m-0 flex items-start gap-6">
        {items.map(([value, label]) => (
          <div key={label} className="flex max-w-28 flex-col-reverse">
            <dt className="text-[10px] leading-tight text-ink-soft">{label}</dt>
            <dd className="m-0 text-[15px] font-bold tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The agent's portrait when their profile is public, else their initials. */
function Portrait({ name, photoKey, photoUrl }: { name: string; photoKey: string | null; photoUrl: string | null }) {
  const src = mediaUrl(photoKey) ?? photoUrl;
  return src ? (
    /* eslint-disable-next-line @next/next/no-img-element -- an upload or a pasted link; same rule as the listing page */
    <img src={src} alt="" width={56} height={56} className="size-14 flex-none rounded-full object-cover" />
  ) : (
    <span aria-hidden className="grid size-14 flex-none place-items-center rounded-full bg-sunken font-semibold text-ink-soft">
      {initials(name)}
    </span>
  );
}

/** The latest sales as small photos. */
function RecentlySold({ photos, where }: { photos: (string | null)[]; where: string }) {
  if (!photos.length) return null;
  return (
    <div>
      <p className="m-0 mb-1.5 text-[10px] font-semibold text-ink-soft">Recently sold{where ? ` in ${where}` : ''}</p>
      <div className="flex flex-wrap gap-2">
        {photos.map((key, i) => (
          <ListingMedia
            key={`${key ?? 'none'}-${i}`}
            listing={{ id: key ?? `sold-${i}`, mainPhotoKey: key, address: 'A recent sale', suburb: where }}
            className="h-12 w-20 overflow-hidden rounded-md"
            sizes="80px"
          />
        ))}
      </div>
    </div>
  );
}
