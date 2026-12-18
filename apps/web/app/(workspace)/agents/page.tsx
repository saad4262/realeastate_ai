import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatLoc, parseLoc, type PlaceRef } from '@repo/core/listings/url';
import { MAX_SEARCH_PLACES } from '@repo/core/listings/schema';
import { WebShell } from '../../../components/web-shell';
import { ListingMedia } from '../../../components/listing-card';
import { initials, stripStyle } from '../../../components/result-row';
import { cachedLocalAgencies, cachedLocalAgents } from '../../../lib/cached';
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
                <Card key={a.agencyId} strip={a.name} color={a.color}>
                  <div className="grid gap-md p-md md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.2fr)]">
                    <div>
                      <h2 className="text-title-sm font-semibold text-ink">{a.name}</h2>
                      <p className="text-body-sm text-ink-soft">
                        {a.forSale} for sale · {a.forRent} for rent now
                      </p>
                    </div>
                    <Stats
                      title="Sales performance"
                      items={[
                        [String(a.soldLastYear), where ? `Properties sold in ${where}` : 'Properties sold'],
                        [a.soldMedianDays === null ? '—' : String(a.soldMedianDays), 'Median days advertised'],
                      ]}
                    />
                    <Stats
                      title="Rent performance"
                      items={[
                        [String(a.leasedLastYear), where ? `Properties leased in ${where}` : 'Properties leased'],
                        [a.leasedMedianDays === null ? '—' : String(a.leasedMedianDays), 'Median days advertised'],
                      ]}
                    />
                  </div>
                  <Footer photos={a.recentSoldPhotos} where={where}>
                    <Soon outline>Enquire</Soon>
                    <Soon>Request a free appraisal</Soon>
                  </Footer>
                </Card>
              ))
            ) : (
              agentsResult.agents.map((a) => (
                <Card key={a.userId} strip={a.agencyName} color={a.agencyColor}>
                  <div className="grid gap-md p-md md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_auto]">
                    <div className="flex items-start gap-sm">
                      <span
                        aria-hidden
                        className="grid size-14 flex-none place-items-center rounded-full bg-sunken font-semibold text-ink-soft"
                      >
                        {initials(a.name)}
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-title-sm font-semibold text-ink">{a.name}</h2>
                        <p className="text-body-sm text-ink-soft">at {a.agencyName}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-lg">
                      <Stats
                        title={where || 'Last 12 months'}
                        items={[
                          [String(a.soldLastYear), 'Properties sold'],
                          [money(a.medianSoldPrice), 'Median sold price'],
                          [a.medianDaysOnMarket === null ? '—' : String(a.medianDaysOnMarket), 'Median days advertised'],
                        ]}
                      />
                      {where ? <Stats title="All suburbs" items={[[String(a.soldEverywhere), 'Properties sold']]} /> : null}
                    </div>
                    <div>
                      <Soon>Request a free appraisal</Soon>
                    </div>
                  </div>
                  <Footer photos={a.recentSoldPhotos} where={where} />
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

function Card({ strip, color, children }: { strip: string; color: string | null; children: ReactNode }) {
  const style = stripStyle(color);
  return (
    <article className="overflow-hidden rounded-md border border-line-subtle bg-card shadow-card">
      <div
        style={style}
        className={`px-md py-1.5 text-label-md font-semibold ${style ? '' : 'border-b border-line-subtle text-ink'}`}
      >
        {strip}
      </div>
      {children}
    </article>
  );
}

/** A titled row of figures, each a number over its label. */
function Stats({ title, items }: { title: string; items: [string, string][] }) {
  return (
    <div>
      <p className="text-body-sm text-ink-soft">{title}</p>
      <dl className="mt-1 flex gap-lg">
        {items.map(([value, label]) => (
          <div key={label} className="flex max-w-28 flex-col-reverse">
            <dt className="text-[11px] leading-tight text-ink-soft">{label}</dt>
            <dd className="text-headline-md font-semibold text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The latest sales as small photos, then the card's buttons. */
function Footer({ photos, where, children }: { photos: (string | null)[]; where: string; children?: ReactNode }) {
  if (!photos.length && !children) return null;
  return (
    <div className="flex flex-wrap items-end justify-between gap-sm px-md pb-md">
      {photos.length ? (
        <div>
          <p className="mb-1 text-body-sm text-ink-soft">Recently sold{where ? ` in ${where}` : ''}</p>
          <div className="flex gap-1.5">
            {photos.map((key, i) => (
              <ListingMedia
                key={`${key ?? 'none'}-${i}`}
                listing={{ id: key ?? `sold-${i}`, mainPhotoKey: key, address: 'A recent sale', suburb: where }}
                className="h-10 w-16 overflow-hidden rounded-sm"
                sizes="64px"
              />
            ))}
          </div>
        </div>
      ) : (
        <span />
      )}
      {children ? <div className="flex flex-wrap gap-sm">{children}</div> : null}
    </div>
  );
}

/** A button the design draws whose screen is not built yet (agent and agency pages come next): shown, marked, inert. */
function Soon({ children, outline = false }: { children: ReactNode; outline?: boolean }) {
  return (
    <span
      aria-disabled="true"
      title="Coming soon"
      className={`inline-flex cursor-not-allowed items-center gap-1.5 whitespace-nowrap rounded-full px-md py-2 text-body-sm font-semibold opacity-70 ${
        outline ? 'border border-line text-ink' : 'bg-brand text-brand-ink'
      }`}
    >
      {children}
      <span className="rounded-sm bg-black/10 px-1 text-[10px] uppercase">Soon</span>
    </span>
  );
}
