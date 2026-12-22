import Link from 'next/link';
import type { PublicListingSummary, PublicSearchQuery } from '@repo/core/listings';
import { addressLines, priceLabel } from '@repo/core/listings/format';
import { openHomeRange } from '@repo/core/inspections/open-home-rules';
import { FullMap } from '../../../components/results-map';
import { ListingMedia } from '../../../components/listing-card';
import { AgencyStrip, Specs } from '../../../components/result-row';
import { ShortlistHeart } from '../../../components/shortlist-heart';
import { PrefetchOnIntent } from '../../../components/prefetch-on-intent';
import { Icon } from '../../../components/icons';
import { cachedOpenInspections, cachedPins } from '../../../lib/cached';

/** The Map view (ADR 0123): the whole search as pins, not one page of it. */
export async function MapResults({ query }: { query: PublicSearchQuery }) {
  const { pins, total, down } = await cachedPins(query);
  if (down) return <p className="text-body-md text-ink-soft">Listings are temporarily unavailable.</p>;
  if (!total) return <p className="text-body-md text-ink-soft">Nothing matched that search, so there is nothing to map.</p>;
  if (!pins.length)
    return (
      <p className="rounded-lg border border-dashed border-line px-lg py-xl text-center text-body-md text-ink-soft">
        None of these {total} homes has a map position yet. The List view shows them all.
      </p>
    );
  return (
    <FullMap
      total={total}
      pins={pins.map((p) => ({
        id: p.id,
        lat: p.lat,
        lng: p.lng,
        label: `${priceLabel(p)} · ${p.address}`,
        href: `/listing/${p.id}`,
      }))}
    />
  );
}

/**
 * The Inspections view (ADR 0123): the open homes of one day for the homes this search matches, grouped by time
 * the way they are run. A home open twice that day is shown once, at its first time, with how many more there are.
 */
export async function OpenTimes({
  query,
  window,
  timeZone,
  dayLabel,
}: {
  query: PublicSearchQuery;
  window: { from: Date; to: Date };
  timeZone: string;
  dayLabel: string;
}) {
  const { rows, down } = await cachedOpenInspections(query, window);
  if (down) return <p className="text-body-md text-ink-soft">Open homes are temporarily unavailable.</p>;

  const timesOf = new Map<string, number>();
  for (const r of rows) timesOf.set(r.listing.id, (timesOf.get(r.listing.id) ?? 0) + 1);
  const seen = new Set<string>();
  const firsts = rows.filter((r) => !seen.has(r.listing.id) && seen.add(r.listing.id));

  if (!firsts.length) {
    return (
      <p className="rounded-lg border border-dashed border-line px-lg py-xl text-center text-body-md text-ink-soft">
        No open homes on {dayLabel} for this search. Try another day above.
      </p>
    );
  }

  // Already in time order, so a slot is a run of equal ranges.
  const slots: { range: string; rows: typeof firsts }[] = [];
  for (const r of firsts) {
    const range = openHomeRange(r, timeZone);
    if (slots.at(-1)?.range === range) slots.at(-1)!.rows.push(r);
    else slots.push({ range, rows: [r] });
  }

  return (
    <PrefetchOnIntent className="grid gap-lg">
      <p className="text-body-sm text-ink-soft">
        {firsts.length} {firsts.length === 1 ? 'home' : 'homes'} open on {dayLabel}. Times are set by the agents and can change.
      </p>
      {slots.map((slot) => (
        <section key={slot.range} className="grid gap-sm">
          <h3 className="text-body-sm font-semibold text-ink">{slot.range}</h3>
          {slot.rows.map((r) => (
            <OpenHomeCard
              key={r.inspectionId}
              listing={r.listing}
              more={(timesOf.get(r.listing.id) ?? 1) - 1}
              calendarHref={`/inspections/calendar?l=${r.listing.id}&s=${r.inspectionId}`}
            />
          ))}
        </section>
      ))}
    </PrefetchOnIntent>
  );
}

/** One open home: the agency strip, a photo beside the price and address, then Add to calendar and save. Property Hub's Inspections tab draws it with a star. */
export function OpenHomeCard({
  listing,
  more,
  calendarHref,
  save = 'icon',
}: {
  listing: PublicListingSummary;
  more: number;
  calendarHref: string;
  save?: 'icon' | 'star';
}) {
  const { street, locality } = addressLines(listing);
  return (
    <article className="relative overflow-hidden rounded-md border border-line-subtle bg-card shadow-card transition hover:border-line-strong motion-reduce:transition-none">
      <AgencyStrip listing={listing} />
      <div className="grid sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ListingMedia listing={listing} className="aspect-[16/9] w-full sm:aspect-auto sm:h-full sm:min-h-36" />
        <div className="grid content-start gap-1.5 p-md">
          <p className="font-display text-headline-md text-ink">{priceLabel(listing)}</p>
          <h3 className="text-body-md text-ink">
            {/* The card's one link, stretched over it as on ResultRow. */}
            <Link href={`/listing/${listing.id}`} prefetch={false} className="text-ink after:absolute after:inset-0 hover:text-brand">
              {street}
            </Link>
            <span className="text-ink-soft">, {locality}</span>
          </h3>
          <Specs listing={listing} />
          {more > 0 ? <p className="text-body-sm text-info">+{more} more this day</p> : null}
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-line-subtle px-md py-2">
        {/* A plain anchor: it downloads a .ics file, which is not a page to prefetch or route to. */}
        <a href={calendarHref} className="relative z-10 flex items-center gap-1.5 text-body-sm text-ink hover:text-brand">
          <Icon name="calendar" />
          Add to calendar
        </a>
        <div className="relative z-10">
          <ShortlistHeart listingId={listing.id} look={save} address={street} />
        </div>
      </div>
    </article>
  );
}
