import type { ReactNode } from 'react';
import Link from 'next/link';
import type { DirectoryListing, SoldThumb } from '@repo/core/listings';
import { addressLines, dollars, priceLabel } from '@repo/core/listings/format';
import { stateTimeZone } from '@repo/core/inspections/plan';
import { mediaUrl } from '@repo/core/media/url';
import type { Rating } from '@repo/core/site-reviews';
import type { AgentLeadTarget } from '@repo/core/leads';
import { ListingMedia } from './listing-card';
import { stripStyle } from './result-row';
import { AgentLeadButton } from './agent-lead-button';
import { Glyph, Icon, type GlyphName } from './icons';
import { PinsMap } from './pins-map';

/**
 * The agency page and the agent page, drawn class for class to Stitch "Browse Pakenham" (3, v5) and (1, v5): white
 * cards on the canvas, the agency's strip on top, a sticky contact card on the right. Stitch's #374151 and #4B5563
 * greys are ink/80 and ink/70 here, so dark mode still works. Every figure is a count or a median from SQL.
 */

const COMPACT = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', notation: 'compact', maximumFractionDigits: 0 });
export const compact = (n: number | null, suffix = '') => (n === null ? '—' : `${COMPACT.format(n).toLowerCase()}${suffix}`);

/** Stitch's card: white, 12px corners, a hairline and the smallest shadow. */
export const CARD = 'rounded-xl border border-line bg-card shadow-[0_1px_2px_rgba(0,0,0,0.05)]';

/**
 * Something the design shows that agents and agencies cannot fill in yet (no field for it): said plainly rather than
 * drawn as an empty gap. shortcut: a placeholder on a public page, while testing; replace each with its field when it exists.
 */
export function NotSet({ what, className = '' }: { what?: string; className?: string }) {
  return <span className={`text-[11px] italic text-ink-faint ${className}`}>{what ? `${what}: not defined yet` : 'Not defined yet'}</span>;
}

/** The design's cover photo under the strip. There is no cover photo field yet. */
export function Cover() {
  return (
    <div className="grid h-[180px] w-full place-items-center bg-sunken sm:h-[210px]">
      <NotSet what="Cover photo" />
    </div>
  );
}

/** Instagram and Facebook under the contact buttons: no field for them yet, so the marks greyed with a note. */
export function Socials({ marks, children }: { marks: ('instagram' | 'facebook')[]; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-4 text-ink/80">
      {marks.map((m) => (
        <span key={m} title={`${m === 'instagram' ? 'Instagram' : 'Facebook'}: not defined yet`} className="inline-flex items-center opacity-40">
          <Icon name={m} className="size-4" />
        </span>
      ))}
      {children}
    </div>
  );
}

/** A section heading with the design's ⓘ, which says where the figures come from. */
export function Heading({ children, info }: { children: ReactNode; info?: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <h2 className="m-0 text-[16px] font-bold text-ink">{children}</h2>
      {info ? (
        <span title={info} aria-label={info} className="inline-flex text-ink-soft">
          <Glyph name="info" className="size-4" />
        </span>
      ) : null}
    </div>
  );
}

export function Box({ id, title, info, note, children }: { id?: string; title?: ReactNode; info?: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className={`scroll-mt-[calc(var(--frame-bar)+1.5rem)] p-5 ${CARD}`}>
      {title ? <Heading info={info}>{title}</Heading> : null}
      {note ? <p className="m-0 mt-1 text-[12px] leading-relaxed text-ink-soft">{note}</p> : null}
      {children}
    </section>
  );
}

/** The design's yellow, for an agency that has not set a brand colour (or typed one that is not a hex). */
export const STRIP_YELLOW = '#fee500';
export const stripOrYellow = (color: string | null) => stripStyle(color) ?? stripStyle(STRIP_YELLOW);

const STRIP = {
  lg: { bar: 'h-9', type: 'text-[15px]', logo: 'max-h-6' },
  md: { bar: 'h-8', type: 'text-[14px]', logo: 'max-h-5' },
  sm: { bar: 'h-7', type: 'text-[13px]', logo: 'max-h-4' },
};

export function Strip({ name, color, logoUrl, size = 'md' }: { name: string; color: string | null; logoUrl: string | null; size?: keyof typeof STRIP }) {
  const s = STRIP[size];
  return (
    <div style={stripOrYellow(color)} className={`flex ${s.bar} items-center justify-center px-4`}>
      {logoUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element -- an agency's own logo link, any host */
        <img src={logoUrl} alt={name} className={s.logo} />
      ) : (
        <span className={`truncate ${s.type} font-extrabold italic tracking-tight`}>{name}</span>
      )}
    </div>
  );
}

export function Portrait({ name, photoKey, photoUrl, className = 'size-11' }: { name: string; photoKey: string | null; photoUrl: string | null; className?: string }) {
  const src = mediaUrl(photoKey) ?? photoUrl;
  return src ? (
    /* eslint-disable-next-line @next/next/no-img-element -- an upload or a pasted link, gated on a public profile in SQL */
    <img src={src} alt="" className={`${className} shrink-0 rounded-full object-cover`} />
  ) : (
    <span aria-hidden title={name} className={`${className} grid shrink-0 place-items-center rounded-full bg-line text-ink-soft`}>
      <Icon name="user" className="size-1/2" />
    </span>
  );
}

const NO_REVIEWS: Rating = { stars: 0, count: 0, lastYear: 0 };
const reviews = (n: number) => `${n} ${n === 1 ? 'review' : 'reviews'}`;

/** "★ 5.0 (1219 reviews)" at the design's 11px or 12px; "★ 0.0 (0 reviews)" until the first one (ADR 0128 counts). */
export function StarsLine({ rating = NO_REVIEWS, className = 'text-[12px]', href }: { rating?: Rating; className?: string; href?: string }) {
  const count = `(${reviews(rating.count)})`;
  return (
    <span className={`inline-flex items-center gap-1 text-ink/70 ${className}`} data-testid="stars">
      <span aria-hidden className="font-bold text-[#F59E0B]">★</span>
      <span className="font-semibold text-ink">{rating.stars.toFixed(1)}</span>
      {href ? <a href={href} className="relative z-[2] text-ink/70 underline hover:text-ink">{count}</a> : <span>{count}</span>}
      <span className="sr-only">{`${rating.stars.toFixed(1)} out of 5`}</span>
    </span>
  );
}

/** A result card's stars, then "N reviews in last 12 months", as Stitch's list cards set them. */
export function ReviewLines({ rating = NO_REVIEWS }: { rating?: Rating }) {
  return (
    <>
      <div className="mt-1.5 flex items-center gap-1 text-[11px]">
        <span aria-hidden className="font-bold text-[#F59E0B]">★</span>
        <span className="font-bold text-ink">{rating.stars.toFixed(1)}</span>
        <span className="text-ink-soft">({reviews(rating.count)})</span>
        <span className="sr-only">{`${rating.stars.toFixed(1)} out of 5`}</span>
      </div>
      <p className="m-0 mt-0.5 text-[10px] text-ink-soft">{reviews(rating.lastYear)} in last 12 months</p>
    </>
  );
}

/**
 * The design's review tags under the stars. shortcut: the review form does not ask for tags yet, so every count is 0;
 * count them from the reviews when it does.
 */
const REVIEW_TAGS = ['Professional', 'Great communicator', 'Genuine'];
export function ReviewTags({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  return (
    <div className={`flex flex-wrap gap-1.5 ${size === 'sm' ? 'mt-2' : 'mt-2.5'}`}>
      {REVIEW_TAGS.map((t) => (
        <span key={t} className={`rounded-sm bg-sunken py-0.5 font-medium text-ink/80 ${size === 'sm' ? 'px-2 text-[10px]' : 'px-2.5 text-[11px]'}`}>
          {t} (0)
        </span>
      ))}
    </div>
  );
}

/** The latest sales, newest first, each opening its listing: its photo, or Stitch's coloured house tile without one. */
const TILES: [string, string, GlyphName][] = [
  ['bg-[#E2E8F0]', 'text-[#64748B]', 'home'],
  ['bg-[#DBEAFE]', 'text-[#3B82F6]', 'cottage'],
  ['bg-[#DCFCE7]', 'text-[#16A34A]', 'villa'],
  ['bg-[#FEF3C7]', 'text-[#D97706]', 'house'],
  ['bg-[#F3E8FF]', 'text-[#9333EA]', 'home_work'],
];
export function SoldTiles({ sales, label }: { sales: SoldThumb[]; label: string }) {
  if (!sales.length) return null;
  return (
    <div>
      <p className="m-0 mb-1.5 text-[10px] font-semibold text-ink/70">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        {sales.map((s, i) => {
          const [bg, fg, icon] = TILES[i % TILES.length]!;
          return (
            // Above the card's own link (z-[1]), so a tile opens its sale, not the agent.
            <Link key={s.id} href={`/listing/${s.id}`} prefetch={false} aria-label={`Recent sale ${i + 1}`} className={`relative z-[2] flex h-12 w-20 items-center justify-center overflow-hidden rounded-md transition-opacity hover:opacity-80 ${s.photoKey ? 'bg-line' : bg}`}>
              {s.photoKey ? (
                <ListingMedia listing={{ id: s.id, mainPhotoKey: s.photoKey, address: 'A recent sale', suburb: '' }} className="size-full" sizes="80px" />
              ) : (
                <Glyph name={icon} className={`size-5 ${fg}`} />
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/** A figure tile: icon, value, label (the agency page's snapshot). */
export function Tile({ icon, value, label }: { icon: GlyphName; value: string; label: string }) {
  return (
    <div className="rounded-lg border border-line/60 bg-canvas p-3.5">
      <Glyph name={icon} className="size-5 text-ink/70" />
      <p className="m-0 mt-1.5 text-[18px] font-bold tabular-nums text-ink">{value}</p>
      <p className="m-0 mt-0.5 text-[11px] leading-tight text-ink-soft">{label}</p>
    </div>
  );
}

const SOLID = 'w-full whitespace-nowrap px-4 text-[12px] font-semibold';
const OUTLINE = 'w-full whitespace-nowrap text-[12px] font-medium [&>svg]:text-ink/70';

function CallLink({ phone, label, className }: { phone: string; label: string; className: string }) {
  return (
    <a href={`tel:${phone.replace(/\s+/g, '')}`} className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-card text-ink hover:bg-sunken ${className}`}>
      <Glyph name="call" className="size-[15px] text-ink/70" />
      {label}
    </a>
  );
}

/**
 * Appraisal, Enquire, Call: real (an agency or agent lead; a tel: link). The header puts the appraisal on its own row
 * and the other two side by side under it; the card stacks all three. Without a phone, Enquire takes the whole row.
 */
export function ContactButtons({ target, to, phone, callLabel, stacked = false, width = 'md:w-[215px]' }: { target: AgentLeadTarget; to: string; phone: string | null; callLabel: string; stacked?: boolean; width?: string }) {
  if (stacked) {
    return (
      <div className="mt-4 flex flex-col gap-2">
        <AgentLeadButton target={target} to={to} kind="appraisal" className={`${SOLID} py-2.5`} />
        <AgentLeadButton target={target} to={to} kind="enquiry" className={`${OUTLINE} px-4 py-2`} />
        {phone ? <CallLink phone={phone} label={callLabel} className={`${OUTLINE} px-4 py-2`} /> : null}
      </div>
    );
  }
  return (
    <div className={`flex shrink-0 flex-col gap-2 ${width}`}>
      <AgentLeadButton target={target} to={to} kind="appraisal" className={`${SOLID} py-2`} />
      <div className={`grid gap-2 ${phone ? 'grid-cols-2' : ''}`}>
        <AgentLeadButton target={target} to={to} kind="enquiry" className={`${OUTLINE} px-2.5 py-1.5`} />
        {phone ? <CallLink phone={phone} label={callLabel} className={`${OUTLINE} px-2.5 py-1.5`} /> : null}
      </div>
    </div>
  );
}

/** The right-hand card: the strip, then the head, the three buttons and the social row. */
export function ContactCard({ id = 'contact', stripName, color, logoUrl, head, buttons, socials }: { id?: string; stripName: string; color: string | null; logoUrl: string | null; head: ReactNode; buttons: ReactNode; socials: ReactNode }) {
  return (
    <div id={id} className={`scroll-mt-[calc(var(--frame-bar)+1.5rem)] overflow-hidden ${CARD}`}>
      <Strip name={stripName} color={color} logoUrl={logoUrl} size="md" />
      <div className="p-4">
        {head}
        {buttons}
        <div className="mt-3.5 flex justify-center pt-1">{socials}</div>
      </div>
    </div>
  );
}

const SHORT_DATE = (d: Date, timeZone: string) => new Intl.DateTimeFormat('en-AU', { day: '2-digit', month: 'short', year: 'numeric', timeZone }).format(d);

/** Beds, baths, cars and the type, as the design's rows and spotlight cards set them. */
export function Rooms({ listing, gap = 'gap-3' }: { listing: DirectoryListing; gap?: string }) {
  const room = (icon: GlyphName, n: number | null) =>
    n === null ? null : <span className="inline-flex items-center gap-1"><Glyph name={icon} className="size-3.5 text-ink-soft" />{n}</span>;
  return (
    <div className={`mt-2 flex flex-wrap items-center ${gap} text-[11px] text-ink/70`}>
      {room('bed', listing.bedrooms)}
      {room('bathtub', listing.bathrooms)}
      {room('directions_car', listing.carSpaces)}
      {listing.propertyType ? (
        <>
          <span className="text-line-strong">|</span>
          <span>{listing.propertyType.replace(/^./, (c) => c.toUpperCase())}</span>
        </>
      ) : null}
    </div>
  );
}

/** One listing in a page's list: photo, price, address, rooms, and when it sold. */
export function ListingRow({ listing, sold }: { listing: DirectoryListing; sold: boolean }) {
  const { street, locality } = addressLines(listing);
  const price = sold && listing.soldPrice !== null ? dollars(listing.soldPrice) : priceLabel(listing);
  const leased = listing.channel === 'rent';
  const when = sold && listing.soldDate ? `${leased ? 'Leased' : 'Sold'} ${SHORT_DATE(listing.soldDate, stateTimeZone(listing.state))}` : null;
  return (
    <li className="relative flex flex-col overflow-hidden rounded-lg border border-line bg-card transition-colors hover:border-line-strong sm:flex-row">
      <ListingMedia listing={listing} sizes="215px" className="h-[135px] w-full shrink-0 bg-line sm:w-[215px]">
        {sold ? (
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1.5 rounded-full bg-card/95 px-2 py-0.5 text-[10px] font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
            <span className="size-2 rounded-full bg-[#F59E0B]" />
            {leased ? 'Leased' : 'Sold'}
          </span>
        ) : null}
      </ListingMedia>
      <div className="flex min-w-0 flex-col justify-center p-3.5">
        <p className="m-0 text-[15px] font-bold text-ink">{price}</p>
        <Link href={`/listing/${listing.id}`} prefetch={false} className="mt-0.5 text-[12px] text-ink/80 after:absolute after:inset-0 hover:text-ink">
          {street}, {locality}
        </Link>
        <Rooms listing={listing} />
        {when ? <p className="m-0 mt-2 text-[11px] text-ink-soft">{when}</p> : null}
      </div>
    </li>
  );
}

const PILL = 'rounded-full border px-4 py-1.5 text-[12px]';

/** The agency page's kind pills over its map and list (?show=), and the period they cover. */
export function KindTabs({ options, current, hrefFor }: { options: { key: string; label: string }[]; current: string; hrefFor: (key: string) => string }) {
  return (
    <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
      <nav aria-label="Which properties" className="flex flex-wrap items-center gap-2">
        {options.map((o) => (
          <Link
            key={o.key}
            href={hrefFor(o.key)}
            scroll={false}
            aria-current={o.key === current ? 'true' : undefined}
            className={`${PILL} ${o.key === current ? 'border-ink bg-sunken font-semibold text-ink' : 'border-line-strong bg-card font-medium text-ink/80 hover:bg-canvas'}`}
          >
            {o.label}
          </Link>
        ))}
      </nav>
      <span className={`${PILL} inline-flex items-center gap-1.5 border-line-strong bg-card px-3.5 font-medium text-ink`}>
        {/* Every figure on these pages is the last 12 months; there is no other period to pick yet. */}
        12 months
        <Glyph name="keyboard_arrow_down" className="size-[15px] text-ink-soft" />
      </span>
    </div>
  );
}

/** The agent page's "Sold ▾": the same ?show= switch as a menu, no script (a native disclosure). */
export function KindMenu({ options, current, hrefFor }: { options: { key: string; label: string }[]; current: string; hrefFor: (key: string) => string }) {
  const now = options.find((o) => o.key === current) ?? options[0]!;
  return (
    <details className="group relative mt-3 w-fit">
      <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded-lg border border-line-strong bg-card px-3.5 py-1.5 text-[12px] font-medium text-ink hover:bg-canvas [&::-webkit-details-marker]:hidden">
        {now.label}
        <Glyph name="keyboard_arrow_down" className="size-4 text-ink-soft transition-transform group-open:rotate-180" />
      </summary>
      <nav aria-label="Which properties" className={`absolute left-0 top-full z-20 mt-1 grid min-w-full overflow-hidden py-1 ${CARD}`}>
        {options.map((o) => (
          <Link
            key={o.key}
            href={hrefFor(o.key)}
            scroll={false}
            aria-current={o.key === current ? 'true' : undefined}
            className={`whitespace-nowrap px-3.5 py-1.5 text-[12px] hover:bg-canvas ${o.key === current ? 'font-semibold text-ink' : 'text-ink/80'}`}
          >
            {o.label}
          </Link>
        ))}
      </nav>
    </details>
  );
}

const FIRST_ROWS = 3;

/**
 * The map of a list (pins link to the listings) and the list under it: three rows, then "Show more listings".
 * `noun` is "sold", "for sale" etc., for "Showing 3 of 12 sold properties".
 */
export function ListingsMapAndList({ listings, sold, empty, noun, mapHeight }: { listings: DirectoryListing[]; sold: boolean; empty: string; noun: string; mapHeight: number }) {
  if (!listings.length) return <p className="m-0 mt-3 text-[12px] text-ink-soft">{empty}</p>;
  const pins = listings
    .filter((l) => l.latitude !== null && l.longitude !== null)
    .map((l) => ({ id: l.id, lat: l.latitude as number, lng: l.longitude as number, label: addressLines(l).street, href: `/listing/${l.id}` }));
  const shown = Math.min(FIRST_ROWS, listings.length);
  return (
    <>
      {pins.length ? (
        <div className="mt-3 overflow-hidden rounded-lg border border-line">
          <PinsMap pins={pins} height={mapHeight} />
        </div>
      ) : null}
      <p className="m-0 mt-3 text-[11px] font-medium text-ink/70">
        Showing {shown} of {listings.length} {noun} {listings.length === 1 ? 'property' : 'properties'}
      </p>
      <ul className="m-0 mt-2.5 flex list-none flex-col gap-3 p-0">
        {listings.slice(0, FIRST_ROWS).map((l) => <ListingRow key={l.id} listing={l} sold={sold} />)}
      </ul>
      {listings.length > FIRST_ROWS ? (
        // The design's "Show more listings": the rest are already on the page, so a native disclosure, no script.
        <details className="group mt-4">
          <summary className="mx-auto w-fit cursor-pointer list-none rounded-lg border border-line-strong bg-card px-5 py-2 text-[12px] font-semibold text-ink transition-colors hover:bg-canvas group-open:hidden [&::-webkit-details-marker]:hidden">
            Show more listings
          </summary>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {listings.slice(FIRST_ROWS).map((l) => <ListingRow key={l.id} listing={l} sold={sold} />)}
          </ul>
        </details>
      ) : null}
    </>
  );
}
