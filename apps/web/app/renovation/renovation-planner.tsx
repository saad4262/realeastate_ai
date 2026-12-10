'use client';

import { useRef, useState, useTransition, type ReactNode } from 'react';
import { RENOVATION_CATEGORIES, TRIGGER_LABELS, type PermitTrigger, type RenovationCategoryKey } from '@repo/core/renovation/categories';
import {
  CONTINGENCY_HIGH_PERCENT,
  CONTINGENCY_LOW_PERCENT,
  ESTIMATES_CHECKED_ON,
  RENOVATION_ESTIMATES,
  estimateItem,
  estimateTotal,
  type CentsRange,
  type EstimateRow,
} from '@repo/core/renovation/estimates';
import { apiErrorMessage } from '@repo/core/http/api-error';
import { QuoteCompare } from './quote-compare';

type Card = { category: string; name: string; note: string; costDrivers: string[]; trades: string[] };
type Permit = { trigger: PermitTrigger; verified: true; note: string; source: { name: string; url: string; checkedOn: string } } | { trigger: PermitTrigger; verified: false };
type Plan = { state: string | null; cards: Card[]; permits: Permit[] };
/** The buyer's choice for one card: the finish and, for work priced by size, the size they typed. */
type Choice = { option: string; quantity: string };
type Priced = { card: Card; row: EstimateRow | undefined; item: CentsRange | null };

const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'] as const;
/** Shortcuts that add a phrase to the box — the model still reads the words, not the chip. */
const CHIPS = ['Kitchen', 'Bathroom', 'Open plan', 'Extension', 'Deck', 'Flooring', 'Painting', 'Re-roof', 'Electrical', 'Landscaping'];
const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
const range = (r: CentsRange) => `${AUD.format(r.lowCents / 100)} – ${AUD.format(r.highCents / 100)}`;
const rowFor = (category: string): EstimateRow | undefined => RENOVATION_ESTIMATES[category as RenovationCategoryKey];
const firstChoice = (row: EstimateRow): Choice => ({ option: (row.options.find((o) => o.key === 'standard') ?? row.options[0]!).key, quantity: '' });

/**
 * The plan (ADR 0080, C3, amended 2026-12-09). One page in three numbered steps — describe, plan and estimate,
 * compare quotes — so a first-time visitor sees all three without hunting. The kinds of work and permit notes come
 * back checked from /api/renovation; every dollar figure is the table in core times the size the buyer typed.
 */
export function RenovationPlanner({ listing, quoteScope, estimates }: { listing: { id: string; state: string | null; hasPhotos: boolean } | null; quoteScope: string; estimates: boolean }) {
  const [words, setWords] = useState('');
  const [state, setState] = useState(listing?.state ?? '');
  const [rooms, setRooms] = useState<{ room: string; photos: number }[] | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [readingPhotos, startPhotos] = useTransition();
  const results = useRef<HTMLDivElement>(null);

  async function post<T>(url: string, body: unknown): Promise<T | null> {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!res?.ok || !data) {
      setError(apiErrorMessage(data, 'That did not work. Try again in a moment.'));
      return null;
    }
    return data;
  }

  function readPhotos() {
    if (!listing) return;
    setError(null);
    startPhotos(async () => {
      const data = await post<{ rooms: { room: string; photos: number }[] }>('/api/renovation/rooms', { listingId: listing.id });
      if (data) setRooms(data.rooms);
    });
  }

  function makePlan() {
    setError(null);
    start(async () => {
      const data = await post<Plan>('/api/renovation', {
        request: words,
        ...(listing ? { listingId: listing.id } : state ? { state } : {}),
        ...(rooms?.length ? { rooms: rooms.map((r) => r.room) } : {}),
      });
      if (!data) return;
      setPlan(data);
      // A finish and size already typed survive a second "Make my plan".
      setChoices((old) => Object.fromEntries(data.cards.flatMap((c) => { const row = rowFor(c.category); return row ? [[c.category, old[c.category] ?? firstChoice(row)]] : []; })));
      // On a phone the plan lands below the form: bring it into view.
      if (window.matchMedia('(max-width: 1023px)').matches) results.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  // Each card's range, or why it has none — from the table in core, never from the model.
  const priced: Priced[] = (plan?.cards ?? []).map((c) => {
    const row = estimates ? rowFor(c.category) : undefined;
    const choice = choices[c.category];
    return { card: c, row, item: row && choice ? estimateItem(row, choice.option, Number(choice.quantity)) : null };
  });

  const field = 'mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink';
  return (
    <>
      <Steps done={plan ? 2 : 0} estimates={estimates} />
      <div className="mt-4 grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section id="describe" className="h-fit scroll-mt-36 lg:scroll-mt-20 rounded-2xl border border-line bg-card p-4 sm:p-5 lg:sticky lg:top-20">
          <StepTitle n={1} title="Describe the work" />
          {listing ? (
            <div className="mt-3 text-sm">
              {rooms ? (
                <p className="text-ink">
                  {rooms.length ? rooms.map((r) => r.room.replace('_', ' ')).join(', ') : 'No rooms recognised in the photos.'}{' '}
                  <span className="rounded-full bg-info-soft px-2 py-0.5 text-[11px] font-bold text-info">From the listing photos</span>
                </p>
              ) : listing.hasPhotos ? (
                <button type="button" onClick={readPhotos} disabled={readingPhotos} className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-60">
                  {readingPhotos ? 'Reading the photos…' : 'What rooms do the photos show?'}
                </button>
              ) : (
                <p className="text-ink-soft">This listing has no photos.</p>
              )}
              <p className="mt-1 text-xs text-ink-faint">Rooms only — the AI never judges condition.</p>
            </div>
          ) : (
            <label className="mt-3 block text-sm font-semibold text-ink">
              State
              <select value={state} onChange={(e) => setState(e.target.value)} className={field}>
                <option value="">Choose for permit notes…</option>
                {STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="mt-4 text-sm font-semibold text-ink">What would you change?</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {CHIPS.map((c) => (
              <button key={c} type="button" onClick={() => setWords((w) => (w.trim() ? `${w.trim()}, ${c.toLowerCase()}` : c))} className="rounded-full border border-line bg-white px-3 py-1 text-xs text-ink-soft hover:border-ink">
                {c}
              </button>
            ))}
          </div>
          <label className="mt-3 block text-sm font-semibold text-ink">
            In your words
            <textarea value={words} onChange={(e) => setWords(e.target.value)} maxLength={1000} rows={5} placeholder="New kitchen with an island, take out the wall to the dining room, a bigger deck…" className={field} />
          </label>
          <button type="button" onClick={makePlan} disabled={pending || words.trim().length < 3} className="mt-4 w-full rounded-full border-0 bg-brand px-4 py-2.5 text-sm font-semibold text-brand-ink disabled:opacity-60">
            {pending ? 'Making your plan…' : plan ? 'Make my plan again' : 'Make my plan'}
          </button>
          {error ? <p role="alert" className="mt-2 text-sm text-alert">{error}</p> : null}
        </section>

        <div ref={results} className="min-w-0 scroll-mt-36 lg:scroll-mt-20">
          <section id="plan" className="mb-4 scroll-mt-36 lg:scroll-mt-20 rounded-2xl border border-line bg-card p-4 sm:p-5">
            <StepTitle n={2} title={estimates ? 'Your plan and estimate' : 'Your plan'} />
            {plan ? (
              <>
                {estimates ? <EstimateSummary priced={priced} /> : <NoPrices />}
                <PlanCards priced={priced} choices={choices} onChoose={(category, choice) => setChoices((c) => ({ ...c, [category]: choice }))} />
                <Permits plan={plan} />
              </>
            ) : (
              <p className="mb-0 mt-2 text-sm text-ink-soft">
                Describe what you would change and press “Make my plan”. You will see the work involved (from {RENOVATION_CATEGORIES.length} kinds we cover), the trades you need, the permit notes for your state
                {estimates ? ', and a price range from Australian cost guides for the work that can be priced' : ''}.
              </p>
            )}
          </section>

          <section id="quotes" className="scroll-mt-36 lg:scroll-mt-20 rounded-2xl border border-line bg-card p-4 sm:p-5">
            <StepTitle n={3} title="Compare builders’ quotes" />
            <p className="mb-4 mt-2 text-sm text-ink-soft">
              The real price comes from a builder who has seen the home. Ask at least three for a written quote{plan ? ' for the work above' : ''}, then add each one here.
            </p>
            <QuoteCompare scope={quoteScope} />
          </section>
        </div>
      </div>
    </>
  );
}

/** The three steps, always in view at the top, each a link — "compare quotes" is never a hidden tab. */
function Steps({ done, estimates }: { done: number; estimates: boolean }) {
  const steps = [
    ['describe', 'Describe the work', 'Describe'],
    ['plan', estimates ? 'See the plan and estimate' : 'See the plan', estimates ? 'Estimate' : 'Plan'],
    ['quotes', 'Compare builders’ quotes', 'Quotes'],
  ] as const;
  return (
    <ol className="m-0 mt-5 grid list-none grid-cols-3 gap-2 p-0">
      {steps.map(([id, label, short], i) => (
        <li key={id}>
          <a href={`#${id}`} className="flex h-full items-center gap-2 rounded-xl border border-line bg-card px-2.5 py-2.5 text-xs font-semibold text-ink no-underline hover:border-line-strong sm:gap-3 sm:px-4 sm:py-3 sm:text-sm">
            <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${i < done ? 'bg-success-soft text-success' : 'bg-brand-soft text-brand'}`}>{i < done ? '✓' : i + 1}</span>
            {/* One row on a phone: the short word; the full step where there is room. */}
            <span className="sm:hidden">{short}</span>
            <span className="hidden sm:inline">{label}</span>
          </a>
        </li>
      ))}
    </ol>
  );
}

function StepTitle({ n, title }: { n: number; title: string }) {
  return (
    <h2 className="m-0 flex items-center gap-2 text-lg font-semibold text-ink">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand">{n}</span>
      {title}
    </h2>
  );
}

function EstimateSummary({ priced }: { priced: Priced[] }) {
  const items = priced.flatMap((p) => (p.item ? [p.item] : []));
  const needsSize = priced.filter((p) => p.row && !p.item).map((p) => p.card.name);
  const askBuilder = priced.filter((p) => !p.row).map((p) => p.card.name);
  const t = items.length ? estimateTotal(items) : null;
  return (
    <div className="mt-4 rounded-xl border border-line bg-sunken p-4">
      <p className="m-0 text-xs font-bold uppercase tracking-wider text-ink-soft">Estimated budget</p>
      {t ? (
        <>
          <p className="m-0 mt-1 font-display text-2xl font-semibold text-ink sm:text-3xl">{range(t.total)}</p>
          <p className="m-0 mt-1 text-sm text-ink-soft">
            {range(t.subtotal)} for the work, plus {range(t.contingency)} ({CONTINGENCY_LOW_PERCENT}–{CONTINGENCY_HIGH_PERCENT}%) set aside for surprises.
          </p>
        </>
      ) : (
        <p className="m-0 mt-1 text-sm text-ink-soft">{needsSize.length ? 'Enter the sizes below to see a range.' : 'None of this work can be priced from a description — a builder needs to see it.'}</p>
      )}
      {needsSize.length || askBuilder.length ? (
        <ul className="m-0 mt-2 list-none p-0 text-sm text-ink-soft">
          {needsSize.length ? <li>Not added yet, needs a size: {needsSize.join(', ')}.</li> : null}
          {askBuilder.length ? <li>Not included, ask a builder: {askBuilder.join(', ')}.</li> : null}
        </ul>
      ) : null}
      <p className="m-0 mt-3 rounded-lg border-l-4 border-notice bg-notice-soft px-3 py-2 text-sm text-ink">
        <b className="font-semibold">An estimate, not a quote.</b> These ranges come from public Australian cost guides (checked {ESTIMATES_CHECKED_ON}), not from a builder who has seen your home. The real price can be lower or higher. Get at least three written quotes before you decide.
      </p>
      <a href="#quotes" className="mt-3 inline-block rounded-full bg-brand px-4 py-2 text-sm font-semibold text-brand-ink no-underline">
        Next: compare builders’ quotes ↓
      </a>
    </div>
  );
}

function NoPrices() {
  return (
    <p className="mb-0 mt-4 rounded-lg border-l-4 border-info bg-info-soft px-3 py-2 text-sm text-ink">
      We do not show prices for renovation work yet. Get at least three written quotes for each part, and compare them in step 3.
    </p>
  );
}

function PlanCards({ priced, choices, onChoose }: { priced: Priced[]; choices: Record<string, Choice>; onChoose: (category: string, choice: Choice) => void }) {
  if (!priced.length) return <p className="mb-0 mt-4 text-sm text-ink-soft">Nothing in that matched the kinds of work we cover. Try describing it differently.</p>;
  const input = 'mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm font-normal text-ink';
  return (
    <div className="mt-5">
      <p className="m-0 text-xs font-bold uppercase tracking-wider text-ink-soft">
        The work <span className="ml-1 rounded-full bg-info-soft px-2 py-0.5 text-[11px] normal-case tracking-normal text-info">Chosen by the property guide</span>
      </p>
      {priced.map(({ card: c, row, item }, i) => {
        const choice = choices[c.category];
        return (
          <article key={c.category} className={`py-4 ${i ? 'border-t border-line-subtle' : ''}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="m-0 text-base font-semibold text-ink">{c.name}</h3>
              {row ? (
                item ? <span className="text-sm font-semibold text-ink">{range(item)}</span> : <span className="text-sm text-ink-faint">Enter a size</span>
              ) : (
                <span className="rounded-full bg-sunken px-2 py-0.5 text-xs font-semibold text-ink-soft">Ask a builder for a price</span>
              )}
            </div>
            <p className="m-0 text-sm text-ink-soft">“{c.note}”</p>
            {row && choice ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-ink-soft">
                  Finish
                  <select value={choice.option} onChange={(e) => onChoose(c.category, { ...choice, option: e.target.value })} className={input}>
                    {row.options.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                {row.unit !== 'job' ? (
                  <label className="block text-xs font-semibold text-ink-soft">
                    {row.quantityLabel}
                    <input type="number" inputMode="decimal" min={0} step="any" value={choice.quantity} onChange={(e) => onChoose(c.category, { ...choice, quantity: e.target.value })} placeholder="e.g. 20" className={input} />
                  </label>
                ) : null}
              </div>
            ) : null}
            {row ? (
              <p className="mb-0 mt-2 text-xs text-ink-faint">
                Not included: {row.excludes} Sources:{' '}
                {row.sources.map((s, j) => (
                  <span key={s.url}>
                    {j ? ', ' : ''}
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">
                      {s.name}
                    </a>
                  </span>
                ))}
                .
              </p>
            ) : null}
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-xs font-semibold text-ink-soft">What drives the cost, and who does it</summary>
              <ul className="m-0 ml-4 mt-2 list-disc text-ink-soft">
                {c.costDrivers.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {c.trades.map((t) => (
                  <span key={t} className="rounded-full bg-sunken px-2 py-0.5 text-[11px] font-semibold text-ink-soft">
                    {t.replace(/_/g, ' ')}
                  </span>
                ))}
              </div>
            </details>
          </article>
        );
      })}
    </div>
  );
}

/** Verified rules in full, with their source; the rest named once, together, instead of one identical note each. */
function Permits({ plan }: { plan: Plan }) {
  const wrap = (body: ReactNode) => (
    <div className="mt-2 border-t border-line pt-4">
      <p className="m-0 text-xs font-bold uppercase tracking-wider text-ink-soft">Permits{plan.state ? ` in ${plan.state}` : ''}</p>
      {body}
    </div>
  );
  if (!plan.state) return wrap(<p className="mb-0 mt-1 text-sm text-ink-soft">Choose a state in step 1 to see the permit notes.</p>);
  if (!plan.permits.length) return wrap(<p className="mb-0 mt-1 text-sm text-ink-soft">Nothing in this plan usually needs a permit in {plan.state}. A building surveyor or the council can confirm.</p>);
  const verified = plan.permits.filter((p): p is Extract<Permit, { verified: true }> => p.verified);
  const unverified = plan.permits.filter((p) => !p.verified);
  return wrap(
    <>
      {verified.map((p) => (
        <div key={p.trigger} className="mt-2 text-sm">
          <p className="m-0 font-semibold text-ink">{TRIGGER_LABELS[p.trigger]}</p>
          <p className="m-0 text-ink-soft">{p.note}</p>
          <a href={p.source.url} target="_blank" rel="noopener noreferrer" className="text-xs text-ink-faint underline">
            {p.source.name}, checked {p.source.checkedOn}
          </a>
        </div>
      ))}
      {unverified.length ? (
        <p className="mb-0 mt-3 rounded-lg bg-notice-soft px-3 py-2 text-sm text-ink">
          <b className="font-semibold">Not verified for {plan.state} yet:</b> {unverified.map((p) => TRIGGER_LABELS[p.trigger]).join(', ')}. A registered building surveyor, a certifier or the council will tell you what applies.
        </p>
      ) : null}
    </>,
  );
}
