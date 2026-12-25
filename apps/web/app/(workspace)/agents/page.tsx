import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatLoc, parseLoc, type PlaceRef } from '@repo/core/listings/url';
import { MAX_SEARCH_PLACES } from '@repo/core/listings/schema';
import { AGENTS_PAGE, agentFiltersSchema } from '@repo/core/listings';
import { WebShell } from '../../../components/web-shell';
import { AgentLeadButton } from '../../../components/agent-lead-button';
import { NotSet, ReviewLines, ReviewTags, SoldTiles, stripOrYellow } from '../../../components/directory-page';
import { BackToResults } from '../../../components/listing-detail-client';
import { Glyph, Icon } from '../../../components/icons';
import { mediaUrl } from '@repo/core/media/url';
import { cachedLocalAgencies, cachedLocalAgents, cachedRatings } from '../../../lib/cached';
import { looksSignedIn } from '../../../lib/session';
import { portalFonts } from '../../portal-fonts';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Find a local agent — Property Platform',
};

/** "$710k", "$1.2m": a median from SQL, only shortened here (#4). */
const COMPACT = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', notation: 'compact', maximumFractionDigits: 1 });
const money = (n: number | null) => (n === null ? '—' : COMPACT.format(n).toLowerCase());

/** "Pakenham, VIC 3810" */
const placeLabel = (p: PlaceRef) => [p.suburb, [p.state, p.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ');

/**
 * Find agents (ADR 0099), with an Agency tab (ADR 0123), drawn to Stitch "Browse Pakenham (2, v5)" (agents) and
 * "(4, v5)" (agencies): who is selling in these suburbs, or by name.
 *
 * Every figure is a count or a median from SQL (`findLocalAgents`, `findLocalAgencies`), never a score or a rank
 * someone could pay for — the order is most sold, then most for sale. `?view=agency` is the Agency tab; the
 * suburbs and name stay in the URL across the switch, so it is the same search asked of agencies. `?page=` is 1-based.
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
  // Core clamps the page too; here it only has to be a whole number for the cache key and the links.
  const page = Math.max(1, Math.trunc(Number(list(params.page)[0])) || 1);
  // The Agent tab's Filters (2026-12-25); core drops anything malformed.
  const filters = agencyView
    ? {}
    : agentFiltersSchema.parse({ language: list(params.language)[0], specialty: list(params.specialty)[0], minRating: list(params.rating)[0] });
  const filterCount = [filters.language, filters.specialty, filters.minRating].filter(Boolean).length;

  const [agentsResult, agenciesResult, signedIn] = await Promise.all([
    asked && !agencyView ? cachedLocalAgents({ places, name, page: page - 1, filters }) : { agents: [], down: false },
    asked && agencyView ? cachedLocalAgencies({ places, name, page: page - 1 }) : { agencies: [], down: false },
    looksSignedIn(),
  ]);
  const down = agentsResult.down || agenciesResult.down;
  // ADR 0128: this site's stars for the people and agencies on this page, one statement.
  const stars = await cachedRatings({ agents: agentsResult.agents.map((a) => a.userId), agencies: agenciesResult.agencies.map((a) => a.agencyId) });
  const count = agencyView ? agenciesResult.agencies.length : agentsResult.agents.length;
  const total = (agencyView ? agenciesResult.agencies[0]?.total : agentsResult.agents[0]?.total) ?? 0;
  const from = (page - 1) * AGENTS_PAGE + 1;
  // "Top Agent": the most sales in the one searched suburb over 12 months (SQL counts; the list is sorted by them, so
  // page 1 holds them). Ties all get it; none when nobody sold.
  const topSold = places.length === 1 && page === 1 && !agencyView ? (agentsResult.agents[0]?.soldLastYear ?? 0) : 0;
  const isTop = (sold: number) => topSold > 0 && sold === topSold;

  const where = places.map((p) => p.suburb).join(', ');
  const noun = agencyView ? 'agencies' : 'agents';
  const heading = places.length
    ? `Real Estate ${agencyView ? 'Agencies' : 'Agents'} in ${places.length === 1 ? placeLabel(places[0]!) : where}`
    : name
      ? `${agencyView ? 'Agencies' : 'Agents'} matching “${name}”`
      : `Find a local ${agencyView ? 'agency' : 'agent'}`;

  /** This search with one thing changed: the tab, a suburb taken out, the page, or the filters cleared. */
  const href = (change: { agency?: boolean; drop?: PlaceRef; page?: number; clearFilters?: boolean }) => {
    const q = new URLSearchParams();
    if (change.agency ?? agencyView) q.set('view', 'agency');
    for (const p of places) if (p !== change.drop) q.append('loc', formatLoc(p));
    if (name) q.set('q', name);
    if (!(change.agency ?? agencyView) && !change.clearFilters) {
      if (filters.language) q.set('language', filters.language);
      if (filters.specialty) q.set('specialty', filters.specialty);
      if (filters.minRating) q.set('rating', String(filters.minRating));
    }
    if (change.page && change.page > 1) q.set('page', String(change.page));
    const s = q.toString();
    return s ? `/agents?${s}` : '/agents';
  };

  return (
    // In the workspace with the sidebar, like /search (ADR 0123); `looksSignedIn` only picks which links to draw.
    <WebShell bare account={{ signedIn }}>
      <div data-skin="portal" data-page="agents" className={`${portalFonts} min-h-screen bg-canvas`}>
        <div className="relative mx-auto w-full max-w-[968px] px-6 py-lg">
          <div className="mb-2.5 lg:absolute lg:left-[-16px] lg:top-[3.4rem] lg:mb-0">
            <BackToResults fallback="/" round />
          </div>
          <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1.5 text-[11px] text-ink-soft">
            <Link href={agencyView ? '/agents?view=agency' : '/agents'} className="text-ink-soft hover:text-ink">
              Find {agencyView ? 'Agency' : 'Agent'}
            </Link>
            {where ? (
              <>
                <span aria-hidden>›</span>
                <span className="font-medium text-ink">{where}</span>
              </>
            ) : null}
          </nav>

          <form
            action="/agents"
            method="get"
            role="search"
            className="flex flex-wrap items-center gap-2.5 rounded-xl border border-line bg-card px-3.5 py-2.5 shadow-card"
          >
            <div className="flex rounded-full border border-line-strong bg-sunken p-0.5" role="group" aria-label="Search for">
              {[
                { on: !agencyView, label: 'Agent', to: href({ agency: false }) },
                { on: agencyView, label: 'Agency', to: href({ agency: true }) },
              ].map((t) => (
                <Link
                  key={t.label}
                  href={t.to}
                  aria-current={t.on ? 'page' : undefined}
                  className={`rounded-full px-3.5 py-1 text-[12px] ${t.on ? 'border border-ink/15 bg-card font-semibold text-ink shadow-card' : 'font-medium text-ink-soft hover:text-ink'}`}
                >
                  {t.label}
                </Link>
              ))}
            </div>
            {agencyView ? <input type="hidden" name="view" value="agency" /> : null}
            <div className="flex min-w-[200px] flex-1 flex-wrap items-center gap-2 rounded-full border border-line-strong bg-card px-3 py-1.5">
              {/* The design's magnifier is the submit: Enter in the box does the same. */}
              <button type="submit" aria-label="Search" className="grid cursor-pointer place-items-center border-0 bg-transparent p-0 text-ink-soft hover:text-ink">
                <Icon name="search" className="size-4" />
              </button>
              {places.map((p) => (
                <span key={formatLoc(p)} className="flex items-center gap-1 text-[12px] text-ink">
                  <input type="hidden" name="loc" value={formatLoc(p)} />
                  {placeLabel(p)}
                  <Link
                    href={href({ drop: p })}
                    aria-label={`Remove ${p.suburb}`}
                    className="grid size-5 place-items-center rounded-full text-ink-soft hover:bg-sunken hover:text-ink"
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
                className="min-w-32 flex-1 border-0 bg-transparent p-0 text-[12px] text-ink outline-none"
              />
            </div>
            {/* Every figure on the page is the last 12 months; there is no other period to pick. */}
            <span className="rounded-full border border-line-strong bg-card px-3 py-1.5 text-[12px] font-medium text-ink">12 months</span>
            {/* The design's Filters: a native disclosure inside this GET form, so Apply (or Enter anywhere) searches with them. */}
            {agencyView ? null : (
              <details className="relative shrink-0">
                <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-full border border-line-strong bg-card px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-sunken [&::-webkit-details-marker]:hidden">
                  <Glyph name="tune" className="size-[15px]" />
                  Filters
                  {filterCount ? (
                    <span className="grid size-4 place-items-center rounded-full bg-brand text-[10px] font-bold leading-none text-white">
                      {filterCount}
                    </span>
                  ) : null}
                </summary>
                <div className="absolute right-0 z-20 mt-2 grid w-64 gap-3 rounded-xl border border-line bg-card p-4 shadow-float">
                  <label className="grid gap-1 text-[12px] font-medium text-ink">
                    Language
                    <input name="language" defaultValue={filters.language ?? ''} maxLength={40} placeholder="e.g. Mandarin" className="rounded-lg border border-line-strong bg-card px-2.5 py-1.5 text-[12px] font-normal text-ink outline-none focus:border-brand" />
                  </label>
                  <label className="grid gap-1 text-[12px] font-medium text-ink">
                    Specialty
                    <input name="specialty" defaultValue={filters.specialty ?? ''} maxLength={40} placeholder="e.g. Apartments" className="rounded-lg border border-line-strong bg-card px-2.5 py-1.5 text-[12px] font-normal text-ink outline-none focus:border-brand" />
                  </label>
                  <label className="grid gap-1 text-[12px] font-medium text-ink">
                    Minimum rating
                    <select name="rating" defaultValue={filters.minRating ? String(filters.minRating) : ''} className="rounded-lg border border-line-strong bg-card px-2 py-1.5 text-[12px] font-normal text-ink">
                      <option value="">Any rating</option>
                      <option value="3">3.0 and up</option>
                      <option value="4">4.0 and up</option>
                      <option value="4.5">4.5 and up</option>
                    </select>
                  </label>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    {filterCount ? (
                      <Link href={href({ clearFilters: true })} className="text-[12px] font-semibold text-ink-soft hover:text-ink">
                        Clear
                      </Link>
                    ) : (
                      <span />
                    )}
                    <button type="submit" className="cursor-pointer rounded-lg bg-brand px-3.5 py-1.5 text-[12px] font-semibold text-brand-ink hover:bg-brand-deep">
                      Apply
                    </button>
                  </div>
                </div>
              </details>
            )}
          </form>

          <h1 className="m-0 mt-5 text-[20px] font-bold tracking-tight text-ink">{heading}</h1>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-soft">
            <span>
              {!asked
                ? 'Search a suburb from the home page (Agents tab), or by name above.'
                : down
                  ? ''
                  : count
                    ? `Showing ${from} – ${from + count - 1} of ${total} ${total === 1 ? 'result' : 'results'}`
                    : 'Showing 0 results'}
            </span>
            {asked ? (
              <span>
                <span className="font-semibold text-ink">Sorted by:</span> Suburb sales &amp; performance
              </span>
            ) : null}
          </div>

          <div className="mt-4 grid gap-4">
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
                        <Link href={`/agency/${a.slug}`} data-card-link className="text-ink after:absolute after:inset-0 after:z-[1] hover:underline">{a.name}</Link>
                      </h2>
                      <p className="m-0 mt-0.5 text-[11px] text-ink-soft">{a.address ?? <NotSet what="Office address" />}</p>
                      <ReviewLines rating={stars.agencies.get(a.agencyId)} />
                      <ReviewTags />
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
                      <SoldTiles sales={a.recentSold} label={where ? 'Recently sold in this area' : 'Recently sold'} />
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
                    <div className="flex shrink-0 items-start gap-3.5 md:w-[270px]">
                      <Portrait name={a.name} photoKey={a.photoKey} photoUrl={a.photoUrl} top={isTop(a.soldLastYear)} />
                      <div className="min-w-0">
                        <h2 className="m-0 text-[15px] font-bold leading-snug text-ink">
                          <Link href={`/agent/${a.profileSlug}`} data-card-link className="text-ink after:absolute after:inset-0 after:z-[1] hover:underline">{a.name}</Link>
                        </h2>
                        <p className="m-0 text-[11px] text-ink/70">{a.jobTitle ?? <NotSet what="Job title" />}</p>
                        <p className="m-0 text-[11px] text-ink-soft">at {a.agencyName}</p>
                        {isTop(a.soldLastYear) ? (
                          <div title="Most properties sold here in the last 12 months" className="mt-1.5 inline-flex items-center gap-1 rounded-sm bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold text-[#92400E]">
                            <Glyph name="emoji_events" className="size-3" />
                            <span>Top Agent in {places[0]!.suburb}</span>
                          </div>
                        ) : null}
                        <ReviewLines rating={stars.agents.get(a.userId)} />
                        <ReviewTags />
                      </div>
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-4 lg:flex-nowrap">
                        <div className="flex flex-wrap items-start gap-4 lg:flex-nowrap">
                          <Stats
                            title={places[0]?.suburb ?? 'Last 12 months'}
                            items={[
                              [String(a.soldLastYear), 'Properties sold (as lead agent)'],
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
                        <div className="shrink-0 [&>button]:whitespace-nowrap">
                          <AgentLeadButton target={{ agentUserId: a.userId }} to={a.name} kind="appraisal" suburb={places[0]?.suburb} state={places[0]?.state} className="px-3.5 py-2 text-[12px] font-semibold" />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-start gap-4">
                        <div>
                          <p className="m-0 mb-1.5 text-[10px] font-semibold text-ink-soft">Agent video</p>
                          <div className="grid h-12 w-20 place-items-center rounded-md bg-sunken px-1 text-center leading-none">
                            <NotSet className="text-[9px]" />
                          </div>
                        </div>
                        <SoldTiles sales={a.recentSold} label="Recently sold" />
                      </div>
                    </div>
                  </div>
                </Card>
              ))
            )}
            {asked && !down && count === 0 ? (
              <p className="text-body-md text-ink-soft">
                {page > 1 ? (
                  'No more results.'
                ) : filterCount ? (
                  <>
                    No agents match these filters.{' '}
                    <Link href={href({ clearFilters: true })} className="font-semibold text-brand-text hover:underline">
                      Clear filters
                    </Link>
                  </>
                ) : (
                  `No ${noun} have listed or sold ${where ? `in ${where}` : 'under that name'} on this site in the last 12 months.`
                )}
              </p>
            ) : null}
          </div>

          {asked && !down && (page > 1 || from + count - 1 < total) ? (
            <nav aria-label="Pages" className="mt-5 flex items-center justify-center gap-3 text-body-sm">
              {page > 1 ? (
                <Link href={href({ page: page - 1 })} className="rounded-full border border-line-strong bg-card px-4 py-1.5 font-semibold text-ink hover:bg-sunken">
                  Previous
                </Link>
              ) : null}
              <span className="text-ink-soft">Page {page} of {Math.max(1, Math.ceil(total / AGENTS_PAGE))}</span>
              {from + count - 1 < total ? (
                <Link href={href({ page: page + 1 })} className="rounded-full border border-line-strong bg-card px-4 py-1.5 font-semibold text-ink hover:bg-sunken">
                  Next
                </Link>
              ) : null}
            </nav>
          ) : null}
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

/** A result card; its name's link covers the whole card (`after:inset-0`), the lead buttons sit above it. */
function Card({ strip, color, logo, children }: { strip: string; color: string | null; logo?: string | null; children: ReactNode }) {
  return (
    <article className="relative overflow-hidden rounded-xl border border-line bg-card shadow-card transition-colors has-[a[data-card-link]:hover]:border-line-strong">
      <div style={stripOrYellow(color)} className="flex h-7 items-center px-4">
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
      <dl className="m-0 flex items-start gap-4">
        {items.map(([value, label]) => (
          <div key={label} className="flex max-w-[78px] flex-col-reverse">
            <dt className="text-[10px] leading-tight text-ink-soft">{label}</dt>
            <dd className="m-0 text-[15px] font-bold tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The agent's portrait when their profile is public, else the design's grey circle with a person; ★ for a top agent. */
function Portrait({ name, photoKey, photoUrl, top }: { name: string; photoKey: string | null; photoUrl: string | null; top: boolean }) {
  const src = mediaUrl(photoKey) ?? photoUrl;
  return (
    <div className="relative shrink-0">
      {src ? (
        /* eslint-disable-next-line @next/next/no-img-element -- an upload or a pasted link; same rule as the listing page */
        <img src={src} alt="" width={64} height={64} className="size-16 rounded-full border-2 border-card object-cover shadow-[0_1px_2px_rgba(0,0,0,0.05)]" />
      ) : (
        <span aria-hidden title={name} className="flex size-16 items-center justify-center overflow-hidden rounded-full border-2 border-card bg-line text-ink-soft shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
          <Glyph name="person" className="size-[34px]" />
        </span>
      )}
      {top ? (
        <span aria-label="Top agent" className="absolute bottom-0 right-0 flex size-4 items-center justify-center rounded-full border-2 border-card bg-brand text-[8px] font-bold text-white">★</span>
      ) : null}
    </div>
  );
}
