import type { ReactNode } from 'react';
import Link from 'next/link';
import type { DirectoryListing } from '@repo/core/listings';
import { addressLines, dollars, longDate, priceLabel } from '@repo/core/listings/format';
import { stateTimeZone } from '@repo/core/inspections/plan';
import { mediaUrl } from '@repo/core/media/url';
import type { Rating } from '@repo/core/site-reviews';
import type { AgentLeadTarget } from '@repo/core/leads';
import { ListingMedia } from './listing-card';
import { stripStyle } from './result-row';
import { AgentLeadButton } from './agent-lead-button';
import { Icon, type IconName } from './icons';
import { PinsMap } from './pins-map';
import { Stars } from './stars';

/**
 * The agency page and the agent page (DETAIL-PAGES-PLAN step 6), drawn to Stitch screens 9 and 10: white cards on the
 * canvas, the agency's strip on top, a sticky contact card on the right. Every figure is a count or a median from SQL.
 */

const COMPACT = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', notation: 'compact', maximumFractionDigits: 0 });
export const compact = (n: number | null, suffix = '') => (n === null ? '—' : `${COMPACT.format(n).toLowerCase()}${suffix}`);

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
    <div className="grid h-[210px] place-items-center bg-sunken">
      <NotSet what="Cover photo" />
    </div>
  );
}

/** Instagram, Facebook and the like: the design's icons under the contact buttons. No field for them yet. */
export function Socials({ className = '' }: { className?: string }) {
  return <p className={`m-0 text-center ${className}`}><NotSet what="Social links" /></p>;
}

export function Box({ id, title, note, children }: { id?: string; title?: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-[calc(var(--frame-bar)+1.5rem)] rounded-xl border border-line bg-card p-5 shadow-card">
      {title ? <h2 className="m-0 text-[17px] font-bold text-ink">{title}</h2> : null}
      {note ? <p className="m-0 mt-1 text-body-sm text-ink-soft">{note}</p> : null}
      {children}
    </section>
  );
}

/** The design's yellow, for an agency that has not set a brand colour (or typed one that is not a hex). */
export const STRIP_YELLOW = '#fee500';
export const stripOrYellow = (color: string | null) => stripStyle(color) ?? stripStyle(STRIP_YELLOW);

export function Strip({ name, color, logoUrl, tall = false }: { name: string; color: string | null; logoUrl: string | null; tall?: boolean }) {
  return (
    <div style={stripOrYellow(color)} className={`flex ${tall ? 'h-9' : 'h-8'} items-center justify-center px-4`}>
      {logoUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element -- an agency's own logo link, any host */
        <img src={logoUrl} alt={name} className="max-h-6" />
      ) : (
        <span className="truncate text-[15px] font-extrabold italic tracking-tight">{name}</span>
      )}
    </div>
  );
}

export function Portrait({ name, photoKey, photoUrl, size = 'md' }: { name: string; photoKey: string | null; photoUrl: string | null; size?: 'sm' | 'md' | 'lg' }) {
  const px = { sm: 'size-8 text-[11px]', md: 'size-11 text-body-sm', lg: 'size-20 text-headline-md' }[size];
  const src = mediaUrl(photoKey) ?? photoUrl;
  return src ? (
    /* eslint-disable-next-line @next/next/no-img-element -- an upload or a pasted link, gated on a public profile in SQL */
    <img src={src} alt="" className={`${px} shrink-0 rounded-full object-cover ring-2 ring-card`} />
  ) : (
    <span aria-hidden title={name} className={`${px} grid shrink-0 place-items-center rounded-full bg-line text-ink-soft ring-2 ring-card`}>
      <Icon name="user" className="size-1/2" />
    </span>
  );
}

/** A figure tile: icon, value, label (the agency page's snapshot). */
export function Tile({ icon, value, label }: { icon: IconName; value: string; label: string }) {
  return (
    <div className="rounded-xl border border-line-subtle bg-sunken/60 p-4">
      <Icon name={icon} className="size-5 text-ink-soft" />
      <p className="m-0 mt-2 text-[20px] font-bold tabular-nums text-ink">{value}</p>
      <p className="m-0 mt-0.5 text-[11px] text-ink-soft">{label}</p>
    </div>
  );
}

/**
 * Appraisal, Enquire, Call: the header's buttons and the right card's, both real (an agency or agent lead; a tel: link).
 * The header puts the appraisal on its own row and the other two side by side under it; the card stacks all three.
 */
export function ContactButtons({ target, to, phone, callLabel, suburb, state, stacked = false }: { target: AgentLeadTarget; to: string; phone: string | null; callLabel: string; suburb?: string; state?: string; stacked?: boolean }) {
  return (
    // Without a phone, Enquire takes Call's place too.
    <div className={`grid gap-2 [&>a]:w-full [&>a]:min-w-0 [&>button]:w-full [&>button]:min-w-0 ${stacked ? '' : `grid-cols-2 md:w-[215px] [&>button:first-child]:col-span-2 ${phone ? '' : '[&>button]:col-span-2'}`}`}>
      <AgentLeadButton target={target} to={to} kind="appraisal" suburb={suburb} state={state} />
      <AgentLeadButton target={target} to={to} kind="enquiry" suburb={suburb} state={state} />
      {phone ? (
        <a
          href={`tel:${phone.replace(/\s+/g, '')}`}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-card px-4 py-2 text-body-sm font-semibold text-ink hover:bg-sunken"
        >
          <Icon name="phone" className="size-[15px]" />
          {callLabel}
        </a>
      ) : null}
    </div>
  );
}

/** The right-hand card: the strip, the name and stars, then the three buttons. */
export function ContactCard({ id = 'contact', name, stripName = name, color, logoUrl, rating, children, portrait, share }: { id?: string; name: string; /** The agency, on an agent's card. */ stripName?: string; color: string | null; logoUrl: string | null; rating: Rating | undefined; children: ReactNode; portrait?: ReactNode; share?: ReactNode }) {
  return (
    <div id={id} className="scroll-mt-[calc(var(--frame-bar)+1.5rem)] overflow-hidden rounded-xl border border-line bg-card shadow-card">
      <Strip name={stripName} color={color} logoUrl={logoUrl} />
      <div className="p-4">
        <div className="flex items-center gap-3">
          {portrait}
          <div className="min-w-0 flex-1">
            <p className="m-0 text-body-md font-semibold text-ink">{name}</p>
            <Stars rating={rating} />
          </div>
          {share}
        </div>
        <div className="mt-4">{children}</div>
        <Socials className="mt-4" />
      </div>
    </div>
  );
}

/** One listing in a page's list: photo, price, address, rooms, and when it sold or is open. */
export function ListingRow({ listing, sold }: { listing: DirectoryListing; sold: boolean }) {
  const { street, locality } = addressLines(listing);
  const price = sold && listing.soldPrice !== null ? dollars(listing.soldPrice) : priceLabel(listing);
  const when = sold && listing.soldDate ? `${listing.channel === 'rent' ? 'Leased' : 'Sold'} ${longDate(listing.soldDate, stateTimeZone(listing.state))}` : null;
  return (
    <li className="relative grid overflow-hidden rounded-xl border border-line bg-card sm:grid-cols-[200px_1fr]">
      <ListingMedia listing={listing} sizes="200px" className="h-36 w-full sm:h-full sm:min-h-32">
        {sold ? <span className="absolute bottom-2 left-2 rounded-full bg-card px-2 py-0.5 text-[10px] font-semibold text-ink"><span className="mr-1 text-notice">●</span>{listing.channel === 'rent' ? 'Leased' : 'Sold'}</span> : null}
      </ListingMedia>
      <div className="grid content-start gap-1 p-4">
        <p className="m-0 text-[15px] font-bold text-ink">{price}</p>
        <Link href={`/listing/${listing.id}`} prefetch={false} className="text-body-sm text-ink-soft after:absolute after:inset-0 hover:text-ink">
          {street}, {locality}
        </Link>
        <p className="m-0 flex flex-wrap items-center gap-2 text-[11px] text-ink-soft">
          {listing.bedrooms !== null ? <span className="inline-flex items-center gap-1"><Icon name="bed" className="size-3.5" />{listing.bedrooms}</span> : null}
          {listing.bathrooms !== null ? <span className="inline-flex items-center gap-1"><Icon name="bath" className="size-3.5" />{listing.bathrooms}</span> : null}
          {listing.carSpaces !== null ? <span className="inline-flex items-center gap-1"><Icon name="car" className="size-3.5" />{listing.carSpaces}</span> : null}
          {listing.propertyType ? <span className="border-l border-line pl-2">{listing.propertyType.replace(/^./, (c) => c.toUpperCase())}</span> : null}
        </p>
        {when ? <p className="m-0 text-[11px] text-ink-faint">{when}</p> : null}
      </div>
    </li>
  );
}

/** The kind switch over a page's map and list (?show=), and the period it covers. */
export function KindTabs({ options, current, hrefFor }: { options: { key: string; label: string }[]; current: string; hrefFor: (key: string) => string }) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
      <nav aria-label="Which properties" className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Link
            key={o.key}
            href={hrefFor(o.key)}
            scroll={false}
            aria-current={o.key === current ? 'true' : undefined}
            className={`rounded-full border px-4 py-1.5 text-body-sm ${o.key === current ? 'border-ink font-semibold text-ink' : 'border-line text-ink-soft hover:text-ink'}`}
          >
            {o.label}
          </Link>
        ))}
      </nav>
      <span className="rounded-full border border-line px-4 py-1.5 text-body-sm text-ink-soft">12 months</span>
    </div>
  );
}

const FIRST_ROWS = 3;

/** The map of a list (pins link to the listings) and the list under it: three rows, then "Show more listings". */
export function ListingsMapAndList({ listings, sold, empty }: { listings: DirectoryListing[]; sold: boolean; empty: string }) {
  if (!listings.length) return <p className="mt-4 text-body-sm text-ink-soft">{empty}</p>;
  const pins = listings
    .filter((l) => l.latitude !== null && l.longitude !== null)
    .map((l) => ({ id: l.id, lat: l.latitude as number, lng: l.longitude as number, label: addressLines(l).street, href: `/listing/${l.id}` }));
  return (
    <>
      {pins.length ? (
        <div className="mt-4 overflow-hidden rounded-xl border border-line">
          <PinsMap pins={pins} height={260} />
        </div>
      ) : null}
      <p className="m-0 mt-3 text-[11px] text-ink-soft">Showing {listings.length} {listings.length === 1 ? 'property' : 'properties'}</p>
      <ul className="m-0 mt-2 grid list-none gap-3 p-0">
        {listings.slice(0, FIRST_ROWS).map((l) => <ListingRow key={l.id} listing={l} sold={sold} />)}
      </ul>
      {listings.length > FIRST_ROWS ? (
        // The design's "Show more listings": the rest are already on the page, so a native disclosure, no script.
        <details className="group mt-3">
          <summary className="mx-auto w-fit cursor-pointer list-none rounded-full border border-line-strong bg-card px-5 py-2 text-body-sm font-semibold text-ink hover:bg-sunken group-open:hidden [&::-webkit-details-marker]:hidden">
            Show more listings
          </summary>
          <ul className="m-0 grid list-none gap-3 p-0">
            {listings.slice(FIRST_ROWS).map((l) => <ListingRow key={l.id} listing={l} sold={sold} />)}
          </ul>
        </details>
      ) : null}
    </>
  );
}
