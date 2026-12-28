import Link from 'next/link';
import type { ReactNode } from 'react';
import type { OfferTerms, WorkspaceAuthority } from '@repo/core/listings';
import s from './stitch.module.css';

/**
 * The Stitch Listings screens' small parts and wording (docs/mocks/listings). Pure: imported by server pages and by
 * the client table alike, so nothing here reaches the database or the media host.
 */

export function Icon({ name, size, className }: { name: string; size?: number; className?: string }) {
  return (
    <span className={`${s.ic} ${className ?? ''}`} style={size ? { fontSize: size } : undefined} aria-hidden="true">
      {name}
    </span>
  );
}

/** A KPI card's trend line, drawn to its own scale from real counts. Nothing to draw: no line. */
export function Spark({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2 || values.every((v) => v === 0)) return <svg className={s.spark} viewBox="0 0 64 40" aria-hidden="true" />;
  const max = Math.max(...values, 1);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${(2 + (i * 60) / (values.length - 1)).toFixed(1)} ${(34 - (v / max) * 26).toFixed(1)}`).join('');
  return (
    <svg className={s.spark} viewBox="0 0 64 40" fill="none" aria-hidden="true">
      <path d={d} stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const N = new Intl.NumberFormat('en-AU');
export const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });
/** 64.2k, as the design writes a large count. */
export function compact(n: number): string {
  return n >= 10_000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : N.format(n);
}

type Status = 'draft' | 'pending' | 'live' | 'under_offer' | 'sold' | 'withdrawn';
export const STATUS_LABEL: Record<Status, string> = {
  live: 'Active',
  under_offer: 'Under Offer',
  sold: 'Sold',
  draft: 'Draft',
  pending: 'Awaiting approval',
  withdrawn: 'Withdrawn',
};
const STATUS_TONE: Record<Status, string | undefined> = {
  live: s.pOk,
  under_offer: s.pBlueB,
  sold: s.pPaused,
  draft: s.pPaused,
  pending: s.pWarn,
  withdrawn: s.pPaused,
};
/** A live rental reads "For Lease" in the warm tone, as in the mock; every other state reads the same on any channel. */
export function StatusPill({ status, wide, channel }: { status: Status; wide?: boolean; channel?: string }) {
  const lease = status === 'live' && (channel === 'rent' || channel === 'leased');
  return (
    <span className={`${s.pill} ${wide ? s.pillWide : ''} ${lease ? s.pWarn : (STATUS_TONE[status] ?? '')}`}>
      {lease ? 'For Lease' : STATUS_LABEL[status]}
    </span>
  );
}

type Priced = {
  channel: string;
  status: string;
  priceDisplay: string | null;
  priceFrom: number | null;
  priceTo: number | null;
  rentPw: number | null;
  soldPrice: number | null;
};

/**
 * The price as the agency wrote it. A sold listing shows what it SOLD for (the asking copy moves to the hint); a
 * rental its weekly rent; otherwise the agency's own copy, never parsed (non-negotiable #6), with the search range
 * as the hint — or the range itself when there is no copy.
 */
export function priceOf(r: Priced): { main: string; hint?: string } {
  if (r.status === 'sold' && Number.isFinite(r.soldPrice)) {
    const asked = r.priceDisplay ?? (r.priceFrom ? AUD.format(r.priceFrom) : null);
    return { main: AUD.format(r.soldPrice as number), ...(asked ? { hint: `Listed at ${asked}` } : {}) };
  }
  if (r.channel === 'rent' || r.channel === 'leased') return { main: r.rentPw ? `${AUD.format(r.rentPw)} / week` : 'Contact agent' };
  const range = r.priceFrom && r.priceTo ? `${AUD.format(r.priceFrom)} – ${AUD.format(r.priceTo)}` : r.priceFrom ? `From ${AUD.format(r.priceFrom)}` : null;
  if (r.priceDisplay) return { main: r.priceDisplay, ...(range && range !== r.priceDisplay ? { hint: range } : {}) };
  if (range) return { main: range };
  return { main: 'Contact agent' };
}

/**
 * Rentals cannot be sold: a lease is not a sale, and a sold price on a rental would put a purchase price on the
 * public timeline of a house nobody bought. The one rule for the Under offer and Mark sold actions, wherever they are.
 */
export function sellable(r: { status: string; channel: string }): boolean {
  return (r.status === 'live' || r.status === 'under_offer') && r.channel !== 'rent' && r.channel !== 'leased';
}

/** The toast title after each status move, the same on All Listings and on a listing's workspace. */
export const MOVED = {
  live: 'Listing is live',
  draft: 'Back to draft',
  pending: 'Submitted for approval',
  under_offer: 'Marked under offer',
  withdrawn: 'Listing withdrawn',
} as const;
export type Move = keyof typeof MOVED;

export function isLand(type: string | null | undefined): boolean {
  const t = type?.toLowerCase();
  return t === 'land' || t === 'acreage';
}
export function typeLabel(type: string | null | undefined): string {
  if (!type) return 'Property';
  if (type === 'land') return 'Land';
  return type.charAt(0).toUpperCase() + type.slice(1);
}
/** "For Sale" / "For Lease" / "Sold" — the method half of the design's "House · For Sale". */
export function methodLabel(r: { channel: string; status: string }): string {
  if (r.status === 'sold') return 'Sold';
  return r.channel === 'rent' || r.channel === 'leased' ? 'For Lease' : 'For Sale';
}
export function landLabel(sqm: number | null): string | null {
  if (sqm === null) return null;
  return sqm >= 10_000 ? `${N.format(Number((sqm / 10_000).toFixed(2)))} ha` : `${N.format(sqm)}m²`;
}
/** "3 Bed · 2 Bath · 2 Car"; a plot shows its size. */
export function specLine(r: { propertyType: string | null; bedrooms: number | null; bathrooms: number | null; carSpaces: number | null; landAreaSqm: number | null }): string {
  if (isLand(r.propertyType)) return landLabel(r.landAreaSqm) ? `${landLabel(r.landAreaSqm)} land` : '—';
  const parts = [
    r.bedrooms !== null ? `${r.bedrooms} Bed` : null,
    r.bathrooms !== null ? `${r.bathrooms} Bath` : null,
    r.carSpaces !== null ? `${r.carSpaces} Car` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : '—';
}
/** The street line only — "12 Smith Street, Richmond" in the design — from the full address. */
export function shortAddress(address: string): string {
  const parts = address.split(', ');
  return parts.length > 2 ? parts.slice(0, -1).join(', ') : address;
}

const day = (tz: string) => new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz });
const time = (tz: string) => new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz });
/** "Sat 28 Dec". */
export function dayLabel(d: Date, tz: string): string {
  return day(tz).format(d).replace(',', '');
}
/** "11:00am". */
export function timeLabel(d: Date, tz: string): string {
  return time(tz).format(d).replace(/\s/g, '').toLowerCase();
}
/** "Today, 9:24 AM" / "26 Dec, 9:24 AM" — the design's "Last updated". */
export function whenLabel(d: Date, tz: string, now = new Date()): string {
  const ymd = (x: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(x);
  const t = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz }).format(d).toUpperCase();
  if (ymd(d) === ymd(now)) return `Today, ${t}`;
  if (ymd(d) === ymd(new Date(now.getTime() - 86_400_000))) return `Yesterday, ${t}`;
  return `${new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: tz }).format(d)}, ${t}`;
}
/** "Today 9:10am" / "Yesterday" / "3 days ago" — the design's activity times. */
export function agoLabel(d: Date, tz: string, now = new Date()): string {
  const ymd = (x: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(x);
  if (ymd(d) === ymd(now)) return `Today ${timeLabel(d, tz)}`;
  const days = Math.round((Date.parse(ymd(now)) - Date.parse(ymd(d))) / 86_400_000);
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days} days ago`;
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: tz }).format(d);
}

/** The authority's pill: active with days left, expired, pending, ended — or nothing recorded. */
export function authorityPill(a: WorkspaceAuthority | null): { text: string; tone: string | undefined } {
  if (!a) return { text: 'No authority recorded', tone: s.pGhost };
  if (a.status === 'pending') return { text: 'Authority pending', tone: s.pWarn };
  if (a.status === 'ended') return { text: 'Authority ended', tone: s.pPaused };
  if (a.daysLeft === null) return { text: 'Authority signed', tone: s.pOk };
  if (a.daysLeft < 0) return { text: `Authority expired ${N.format(-a.daysLeft)} ${a.daysLeft === -1 ? 'day' : 'days'} ago`, tone: s.pBad };
  return { text: `Authority Active · ${N.format(a.daysLeft)} ${a.daysLeft === 1 ? 'day' : 'days'} left`, tone: a.daysLeft <= 14 ? s.pWarn : s.pOk };
}

/** "Unconditional · 20% deposit · 60-day settlement" / "Subject to finance (14 days)" — only the terms recorded. */
export function termsLine(t: OfferTerms): string | null {
  const parts = [
    t.unconditional ? 'Unconditional' : t.financeDays ? `Subject to finance (${N.format(t.financeDays)} days)` : null,
    t.depositPct !== null ? `${N.format(t.depositPct)}% deposit` : null,
    t.settlementDays ? `${N.format(t.settlementDays)}-day settlement` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

export const OFFER_STATUS: Record<OfferTerms['offerStatus'], { text: string; tone: string | undefined }> = {
  under_review: { text: 'Under review', tone: s.pBlueB },
  accepted: { text: 'Accepted', tone: s.pOk },
  countered: { text: 'Countered', tone: s.pWarn },
  declined: { text: 'Declined', tone: s.pPaused },
};

export const LEAD_STATUS_LABEL: Record<string, string> = { new: 'New', contacted: 'Contacted', qualified: 'Qualified', nurture: 'Nurture', closed: 'Closed' };
export const LEAD_STATUS_TONE: Record<string, string | undefined> = { new: s.pOk, contacted: s.pBlue, qualified: s.pBlue, nurture: s.pWarn, closed: s.pPaused };

/** The h-12 bar: LISTINGS / ALL LISTINGS, and a status chip on the right. */
export function ViewsBar({ base, on, chip }: { base: string; on: 'overview' | 'all'; chip?: ReactNode }) {
  return (
    <header className={s.topbar}>
      <nav aria-label="Listings views" className={s.topNav}>
        <Link href={base} className={`${s.topTab} ${on === 'overview' ? s.topTabOn : ''}`} aria-current={on === 'overview' ? 'page' : undefined}>
          <Icon name="home_work" size={16} />
          <span>LISTINGS</span>
        </Link>
        <Link href={`${base}/all`} className={`${s.topTab} ${on === 'all' ? s.topTabOn : ''}`} aria-current={on === 'all' ? 'page' : undefined}>
          <Icon name="format_list_bulleted" size={16} />
          <span>ALL LISTINGS</span>
        </Link>
      </nav>
      {chip}
    </header>
  );
}

/** The workspace's h-12 bar: LISTINGS / ALL LISTINGS / the page. */
export function CrumbBar({ base, here, chip }: { base: string; here: string; chip?: ReactNode }) {
  return (
    <header className={s.topbar}>
      <nav aria-label="Breadcrumb" className={s.crumbs}>
        <Link href={base} className={s.crumb}>LISTINGS</Link>
        <span>/</span>
        <Link href={`${base}/all`} className={s.crumb}>ALL LISTINGS</Link>
        <span>/</span>
        <span className={s.crumbNow}>{here}</span>
      </nav>
      {chip}
    </header>
  );
}

export function PageHead({ icon, title, sub, children }: { icon: string; title: string; sub: string; children?: ReactNode }) {
  return (
    <div className={s.head}>
      <div className={s.headLeft}>
        <div className={s.headIcon}>
          <Icon name={icon} size={22} />
        </div>
        <div>
          <h1 className={s.h1}>{title}</h1>
          <p className={s.sub}>{sub}</p>
        </div>
      </div>
      {children ? <div className={s.headActions}>{children}</div> : null}
    </div>
  );
}

export function Thumb({ src, alt, size }: { src: string | null; alt: string; size: 40 | 64 }) {
  const cls = size === 64 ? s.thumb64 : s.thumb40;
  // eslint-disable-next-line @next/next/no-img-element -- the media host's own URL, already sized; next/image adds nothing here
  return src ? <img src={src} alt={alt} className={cls} loading="lazy" /> : (
    <div className={`${cls} ${s.thumbEmpty}`}>
      <Icon name="home" size={size === 64 ? 24 : 18} />
    </div>
  );
}
