import Link from 'next/link';
import type { ReactNode } from 'react';
import type { PublicListingSummary } from '@repo/core/listings';
/**
 * From the leaves, NOT from the ./listings barrel — the same reason
 * listing-card.tsx says so at length: the barrel reaches @repo/db and the web
 * build cannot resolve `fs`.
 */
import {
  addressLines,
  landLabel,
  priceBoundLabel,
  priceLabel,
} from '@repo/core/listings/format';
import { propertyTypeLabel } from '@repo/core/listings/schema';
import { mediaUrl } from '@repo/core/media/url';
import { stateTimeZone } from '@repo/core/inspections/plan';
import { PhotoCarousel } from './photo-carousel';
import { SlideMedia, slidesOf } from './photo-slides';
import { Glyph, Icon, type IconName } from './icons';
import { ShortlistHeart } from './shortlist-heart';

/**
 * One result, the way a portal shows it (2026-12-21, the Lovable design): the agency's banner with the agent's
 * face, the photos with arrows, then the price beside Save, the address, and the specs.
 *
 * `ListingCard` is still the right shape where the column is narrow (the home page, the chat sidebar).
 *
 * ## Why this is not one big <a>
 *
 * The card has other controls (Save, the photo arrows), and a button inside an anchor is invalid HTML. So the
 * card is an <article>, the address is the only real link, and it carries `after:absolute after:inset-0`: an
 * overlay that makes the whole card clickable. The other controls sit above it on `z-10`. A screen reader hears
 * one link named by the address, rather than a link whose accessible name is the entire card.
 */

/**
 * The agency's own colour behind its name (ADR 0123), as a portal leads a result. `brand_color` is free text an
 * agency typed, so only a #rrggbb is used, and the ink is black or white by its brightness so the name stays legible.
 */
export function stripStyle(color: string | null): { backgroundColor: string; color: string } | undefined {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return undefined;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255) as [number, number, number];
  // Perceived brightness (Rec. 601); above the middle, dark ink reads better.
  return { backgroundColor: color, color: 0.299 * r + 0.587 * g + 0.114 * b > 0.6 ? '#111827' : '#ffffff' };
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
}

/** The strip at the top of a result: who is selling it, and the lead agent. */
export function AgencyStrip({ listing }: { listing: Pick<PublicListingSummary, 'agencyName' | 'agencyColor' | 'agents'> }) {
  const style = stripStyle(listing.agencyColor);
  const agent = listing.agents[0];
  return (
    <div
      style={style}
      className={`flex min-h-10 items-center justify-between gap-sm px-md py-1.5 ${style ? '' : 'border-b border-line-subtle text-ink'}`}
    >
      <span className="truncate text-label-md font-semibold">{listing.agencyName}</span>
      {agent ? (
        <span className="flex shrink-0 items-center gap-2 text-label-md">
          {agent}
          <span
            aria-hidden
            className="grid size-7 place-items-center rounded-full bg-ink text-[10px] font-bold text-canvas ring-2 ring-card"
          >
            {initials(agent)}
          </span>
        </span>
      ) : null}
    </div>
  );
}

/** "Sat 19 Dec, 11:00 am", in the listing's own state's time. */
function when(at: Date, state: string): string {
  return new Intl.DateTimeFormat('en-AU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: stateTimeZone(state),
  }).format(at);
}

/** The next open home and the auction, when there are any still to come (ADR 0123). */
function Times({ listing }: { listing: PublicListingSummary }) {
  if (!listing.nextOpenAt && !listing.auctionAt) return null;
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-md gap-y-1 text-body-sm text-ink">
      {listing.nextOpenAt ? (
        <span className="flex items-center gap-1.5">
          <Icon name="calendar" />
          Inspection {when(listing.nextOpenAt, listing.state)}
        </span>
      ) : null}
      {listing.auctionAt ? (
        <span className="flex items-center gap-1.5">
          <Icon name="gavel" className="size-4 text-brand" />
          Auction {when(listing.auctionAt, listing.state)}
        </span>
      ) : null}
      {/* ADR 0124 (amended): the reserve the agency set, from the column; only beside an auction still to come. */}
      {listing.auctionAt && listing.auctionEstimate ? (
        <span className="w-full">
          <span
            title="The minimum price the seller will accept, set by the agency"
            className="inline-flex items-center gap-1 rounded-full bg-sunken px-sm py-0.5 text-body-sm text-ink-soft"
          >
            Property reserve price: <b className="font-semibold text-ink">{priceBoundLabel(listing.auctionEstimate, false)}</b>
            <Glyph name="info" className="size-3.5" />
          </span>
        </span>
      ) : null}
    </p>
  );
}

type SpecItem = { icon: IconName; value: string; label: string };

function Spec({
  icon,
  value,
  label,
}: SpecItem) {
  return (
    <span className="flex items-center gap-1.5 text-ink">
      <Icon name={icon} />
      <span className="text-data">{value}</span>
      {/* Visible on wide rows, read aloud always: "3" next to a bed outline is
          obvious to someone looking at it and silent to someone who is not. */}
      <span className="sr-only sm:not-sr-only sm:text-body-sm sm:text-ink-soft">{label}</span>
    </span>
  );
}

/** Beds, baths, cars, land and the type, as a row. Shared with the Inspections view's card. */
export function Specs({
  listing,
}: {
  listing: Pick<PublicListingSummary, 'bedrooms' | 'bathrooms' | 'carSpaces' | 'landAreaSqm' | 'propertyType'>;
}) {
  const land = landLabel(listing.landAreaSqm);
  const specs: SpecItem[] = ([
    listing.bedrooms !== null ? { icon: 'bed' as const, value: String(listing.bedrooms), label: 'Beds' } : null,
    listing.bathrooms !== null ? { icon: 'bath' as const, value: String(listing.bathrooms), label: 'Baths' } : null,
    listing.carSpaces !== null ? { icon: 'car' as const, value: String(listing.carSpaces), label: 'Car' } : null,
    land ? { icon: 'land' as const, value: land, label: '' } : null,
  ] as (SpecItem | null)[]).filter((s): s is SpecItem => s !== null);
  if (!specs.length && !listing.propertyType) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-lg gap-y-sm">
      {specs.map((s) => (
        <Spec key={s.icon} {...s} />
      ))}
      {listing.propertyType ? (
        <span className="rounded-sm bg-sunken px-2 py-0.5 text-label-md uppercase text-ink-soft">
          {propertyTypeLabel(listing.propertyType)}
        </span>
      ) : null}
    </div>
  );
}

/** The banner's colour when the agency has set none (2026-12-21, the Lovable design). */
const BANNER_YELLOW = '#ffe512';

/**
 * The results card's banner: the agency's name on its colour (yellow when it has none), the lead agent's name,
 * and their face in a circle over the banner's edge, or their first letter when there is no public photo.
 */
export function Banner({
  listing,
}: {
  listing: Pick<PublicListingSummary, 'agencyName' | 'agencyColor' | 'agents' | 'agentPhotoKey' | 'agentPhotoUrl'>;
}) {
  const style = stripStyle(listing.agencyColor) ?? stripStyle(BANNER_YELLOW);
  const agent = listing.agents[0];
  const photo = mediaUrl(listing.agentPhotoKey) ?? listing.agentPhotoUrl;
  return (
    <div style={style} className={`flex h-12 items-center gap-sm pl-md ${agent ? 'pr-28' : 'pr-md'}`}>
      <span className="truncate text-label-md font-bold">{listing.agencyName}</span>
      {agent ? (
        <>
          <span className="ml-auto truncate text-label-md font-semibold">{agent}</span>
          <span
            aria-hidden
            className="absolute right-md top-1.5 z-[1] grid size-20 place-items-center overflow-hidden rounded-full bg-ink text-headline-lg font-bold text-canvas ring-2 ring-card"
          >
            {photo ? (
              /* eslint-disable-next-line @next/next/no-img-element -- an upload or a pasted link; same rule as the listing page */
              <img src={photo} alt="" width={80} height={80} className="size-full object-cover" />
            ) : (
              agent.trim().charAt(0).toUpperCase()
            )}
          </span>
        </>
      ) : null}
    </div>
  );
}

export function ResultRow({
  listing,
  searchedSuburb,
  look = 'search',
  children,
}: {
  listing: PublicListingSummary;
  /** 'hub' is Property Hub's card (2026-12-21, the Lovable design): three photos under the carousel, a star, no distance line. */
  look?: 'search' | 'hub';
  /** Drawn at the foot of the card, above its link overlay (the hub's note). */
  children?: ReactNode;
  /**
   * The suburb the visitor asked for, when they asked for one. Same reason as
   * on ListingCard: a Pakenham result labelled "3.5 km away" under a 2 km
   * filter reads as a broken filter, and it was reported as exactly that.
   */
  searchedSuburb?: string;
}) {
  const { street, locality } = addressLines(listing);
  // The three slides after the carousel's first, drawn rooms when there are no photos.
  const thumbs = slidesOf(listing.photoKeys.map((key) => ({ key, caption: null }))).slice(1, 4);
  const inSearchedSuburb =
    Boolean(searchedSuburb) &&
    listing.suburb.toLowerCase() === (searchedSuburb as string).toLowerCase();

  return (
    <article className="relative overflow-hidden rounded-md border border-line-subtle bg-card shadow-card transition hover:border-line-strong hover:shadow-raised motion-reduce:transition-none">
      <Banner listing={listing} />
      <PhotoCarousel listing={listing} className="aspect-[2/1] w-full" />
      {look === 'hub' && thumbs.length ? (
        <div className={`grid gap-0.5 pt-0.5 ${['', 'grid-cols-1', 'grid-cols-2', 'grid-cols-3'][thumbs.length]}`}>
          {thumbs.map((slide, i) => (
              <SlideMedia key={slide.key ?? `none-${i}`} listing={listing} slide={slide} className="aspect-[3/2] w-full" alt="" sizes="260px" />
            ))}
        </div>
      ) : null}

      <div className="grid gap-2 p-md sm:px-lg">
        <div className="flex items-start justify-between gap-sm">
          <p className="m-0 text-headline-md font-bold text-ink">{priceLabel(listing)}</p>
          {/* Above the card's link overlay (z-10), as the arrows are. */}
          <div className="relative z-10 -my-1 shrink-0">
            <ShortlistHeart listingId={listing.id} look={look === 'hub' ? 'star' : 'icon'} address={street} />
          </div>
        </div>
        <div>
          <h3 className="m-0 text-body-lg font-semibold text-ink">
            <Link
              href={`/listing/${listing.id}`}
              prefetch={false}
              /*
                `text-ink` because preflight is off and an anchor with no colour of its own is the browser's link
                blue. after:absolute/inset-0 is the overlay that makes the whole card clickable without making it
                one big link (see the note at the top of this file).
              */
              className="text-ink after:absolute after:inset-0 hover:text-brand"
            >
              {street}
            </Link>
          </h3>
          <p className="m-0 text-body-sm text-ink-soft">{locality}</p>
        </div>

        <Specs listing={listing} />
        <Times listing={listing} />

        {children ? <div className="relative z-10">{children}</div> : null}

        {/* Which half of a suburb-plus-distance search this came from; only when the search had a centre. */}
        {look === 'search' ? (
        <div className="mt-1 min-h-2 border-t border-line-subtle pt-2">
          {inSearchedSuburb ? (
            <span className="text-label-md uppercase text-brand">In {listing.suburb}</span>
          ) : listing.distanceKm !== null ? (
            <span className="text-label-md uppercase text-ink-faint">{listing.distanceKm.toFixed(1)} km away</span>
          ) : null}
        </div>
        ) : null}
      </div>
    </article>
  );
}
