import { cache, Suspense, type ReactNode } from 'react';
import { drawSitePlan, hasSitePlanSource, type SitePlan } from '@repo/core/development';
import { Icon } from './icons';
import { SitePlanViews } from './site-plan-views';
import { cachedSitePlan } from '../lib/cached';

/** Every address with a map point can have one: the lot where the state publishes it, else the building alone. */
function sitePlanHref(lat: number | null, lng: number | null): string | null {
  return lat !== null && lng !== null ? '#site-plan' : null;
}

const NONE = 'No lot or building outline is on record at this map point.';
const UNAVAILABLE = 'The land records did not answer just now. Try again later.';

/** One ask per request: the gallery tile and the section read the same answer. */
const planAt = cache((state: string, lat: number, lng: number) => cachedSitePlan(state, { lat, lng }));

const SIZE = 600;
const TILE = 'relative flex h-[88px] flex-col items-center justify-center overflow-hidden bg-success-soft text-success';

function IconTile() {
  return (
    <span className={TILE}>
      <Icon name="land" className="size-6" />
      <span className="mt-0.5 text-[10px] font-medium">Site plan</span>
    </span>
  );
}

/** The gallery's Site plan tile: the drawn lot and house as a picture beside the photos (ADR 0149). */
async function PlanTile({ state, lat, lng }: { state: string; lat: number; lng: number }) {
  const answer = await planAt(state, lat, lng);
  if (answer?.status !== 'found') return <IconTile />;
  const d = drawSitePlan(answer.plan, 200, 14);
  return (
    <span className={TILE}>
      <svg viewBox="0 0 200 200" aria-hidden className="h-full w-full">
        {answer.plan.source ? <path d={d.lot} fill="#cfe6bf" stroke="#2f3a2a" strokeWidth={2} fillRule="evenodd" /> : null}
        {d.buildings.map((b, i) => (
          <path key={i} d={b} fill={answer.plan.source ? '#ffffff' : '#e3e7ec'} stroke="#111111" strokeWidth={3} strokeLinejoin="round" fillRule="evenodd" />
        ))}
      </svg>
      <span className="absolute bottom-1 left-1 rounded-sm bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">Site plan</span>
    </span>
  );
}

/** The site plan as the photo viewer's last slide: the full drawing, or why there is none. */
async function PlanSlide({ state, lat, lng }: { state: string; lat: number; lng: number }) {
  const answer = await planAt(state, lat, lng);
  if (answer?.status === 'found') return <PlanFigure plan={answer.plan} className="block h-full w-full rounded-lg bg-card" />;
  return (
    <p className="m-0 grid h-full place-items-center p-6 text-center text-body-md text-ink-soft">
      {answer?.status === 'none_here' ? NONE : UNAVAILABLE}
    </p>
  );
}

/** ListingGallery's tile and viewer slide, or null when the address can have no site plan (so the gallery keeps its columns). */
export function sitePlanTile(state: string, lat: number | null, lng: number | null): { tile: ReactNode; slide: ReactNode } | null {
  if (!sitePlanHref(lat, lng)) return null;
  return {
    tile: (
      <Suspense fallback={<IconTile />}>
        <PlanTile state={state} lat={lat!} lng={lng!} />
      </Suspense>
    ),
    slide: (
      <Suspense fallback={<p className="m-0 grid h-full place-items-center text-body-md text-ink-soft">Loading the site plan…</p>}>
        <PlanSlide state={state} lat={lat!} lng={lng!} />
      </Suspense>
    ),
  };
}

/** DetailSection's frame, drawn here: importing listing-detail put its client islands on /property/[id]. */
function Frame({ first, children }: { first: boolean; children: ReactNode }) {
  return (
    <section id="site-plan" className={`scroll-mt-[calc(var(--frame-bar)+1.5rem)] ${first ? '' : 'border-t border-line pt-4'}`}>
      <h2 className="m-0 text-[15px] font-bold text-ink">Site plan</h2>
      <p className="mt-1 text-body-sm text-ink-soft">From public land and building records. Indicative, not a survey.</p>
      {children}
    </section>
  );
}

/** The drawn plan, north up, each side's length: the section's figure and the viewer's slide. */
function PlanFigure({ plan: p, className }: { plan: SitePlan; className: string }) {
  const d = drawSitePlan(p, SIZE);
  return (
    <svg
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="img"
      aria-label={`Site plan${p.ref ? ` of ${p.ref}` : ''}: ${p.landSqm !== null ? `land ${p.landSqm}` : `building ${p.buildingSqm}`} square metres`}
      className={className}
    >
      {p.source ? <path d={d.lot} fill="#cfe6bf" stroke="#2f3a2a" strokeWidth={2} fillRule="evenodd" /> : null}
      {d.buildings.map((b, i) => (
        <path key={i} d={b} fill={p.source ? '#ffffff' : '#e3e7ec'} stroke="#111111" strokeWidth={4} strokeLinejoin="round" fillRule="evenodd" />
      ))}
      {d.labels.map((l, i) => (
        <g key={i}>
          <rect x={l.x - 30} y={l.y - 11} width={60} height={22} rx={4} fill="#ffffff" stroke="#c9ccd0" />
          <text x={l.x} y={l.y + 4.5} textAnchor="middle" fontSize={13} fontWeight={600} fill="#1a1d21">{l.text}</text>
        </g>
      ))}
      <g transform={`translate(${SIZE - 36},40)`} aria-hidden>
        <path d="M0,-24 L10,8 L0,2 L-10,8 Z" fill="#1a1d21" />
        <text y={26} textAnchor="middle" fontSize={14} fontWeight={700} fill="#1a1d21">N</text>
      </g>
    </svg>
  );
}

/**
 * The site plan (ADR 0149): the lot from the state's cadastre and the house outline, drawn north up with each side's
 * length, beside the satellite photo. Every number is PostGIS's; nothing here is written by a model. Async behind the
 * page's <Suspense>, so a slow state service never holds the page.
 */
export async function SitePlanSection({ state, lat, lng, first = false }: { state: string; lat: number | null; lng: number | null; first?: boolean }) {
  if (!sitePlanHref(lat, lng)) return null;
  const answer = await planAt(state, lat!, lng!);

  if (answer.status !== 'found') {
    return (
      <Frame first={first}>
        <p className="mt-3 text-body-sm text-ink-faint">
          {answer.status === 'none_here' ? NONE : UNAVAILABLE}
        </p>
      </Frame>
    );
  }

  const p = answer.plan;
  const figure = <PlanFigure plan={p} className="mx-auto block w-full max-w-[420px] rounded-lg border border-line bg-card" />;
  const fact = (label: string, value: string) => (
    <div className="flex flex-col">
      <dt className="text-label-sm text-ink-soft">{label}</dt>
      <dd className="m-0 text-body-md font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );

  return (
    <Frame first={first}>
      <dl className="m-0 mt-3 flex flex-wrap gap-x-8 gap-y-2">
        {p.landSqm !== null ? fact('Land area', `≈ ${p.landSqm.toLocaleString('en-AU')} m²`) : null}
        {p.buildingSqm !== null ? fact('Building footprint', `≈ ${p.buildingSqm.toLocaleString('en-AU')} m²`) : null}
        {p.coveragePct !== null ? fact('Site coverage', `≈ ${p.coveragePct}%`) : null}
        {p.ref ? fact('Lot / plan', p.ref) : null}
      </dl>
      <SitePlanViews plan={figure} satellite={{ lot: p.source ? p.geometry : null, buildings: p.buildings, sides: p.sides }} />
      <p className="mt-3 text-label-sm text-ink-faint">
        {p.source ? (
          <>
            Boundary: <a href={p.source.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{p.source.name}</a> ({p.source.licence}).
          </>
        ) : hasSitePlanSource(state) ? (
          'The state’s records show no lot at this map point, so only the building is drawn.'
        ) : (
          `${state} publishes no lot boundary we may reuse yet, so only the building is drawn.`
        )}{' '}
        {p.buildings.length ? (
          <>
            House outline: <a href={p.footprintSource.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{p.footprintSource.name}</a> ({p.footprintSource.licence}), traced by machine from aerial imagery.
          </>
        ) : (
          'No house outline is loaded for this lot yet.'
        )}{' '}
        Rooms and room sizes come from the agent&rsquo;s floorplan.
      </p>
    </Frame>
  );
}
