import Link from 'next/link';
import type { ReactNode } from 'react';
import type { HubHome } from '@repo/core/hub';
import { priceLabel } from '@repo/core/listings/format';
import { ListingMedia } from '../../../../components/listing-card';
import { Icon, type IconName } from '../../../../components/icons';

/**
 * Property Hub's shared pieces (ADR 0126), drawn as the reference's "split cards": a quiet panel on the left that
 * says what the thing is, the detail on the right, and a footer line with the actions. Server components only; every
 * word and figure is formatted on the server.
 */

/** No Tailwind preflight on this site: a link styled as a button says everything itself. */
export const BTN_DARK =
  'inline-flex items-center justify-center gap-1.5 rounded-full bg-ink px-4 py-1.5 text-label-md font-semibold text-card no-underline transition hover:opacity-85';
export const BTN_OUTLINE =
  'inline-flex items-center justify-center gap-1.5 rounded-full border border-line bg-card px-4 py-1.5 text-label-md font-semibold text-ink no-underline transition hover:border-ink';
export const BTN_QUIET = 'inline-flex items-center gap-1 rounded-full px-2 py-1.5 text-label-md text-ink-soft no-underline transition hover:bg-sunken hover:text-ink';

export const SYDNEY = 'Australia/Sydney';

export function hubPrice(h: Pick<HubHome, 'channel' | 'rentPw' | 'priceDisplay' | 'priceFrom' | 'priceTo'>): string {
  return priceLabel(h as Parameters<typeof priceLabel>[0]);
}

export const STANDING_WORDS: Record<HubHome['standing'], string> = {
  for_sale: 'For sale',
  for_rent: 'For rent',
  under_offer: 'Under offer',
  sold: 'Sold',
  leased: 'Leased',
  not_advertised: 'No longer advertised',
};

const fmt = (opts: Intl.DateTimeFormatOptions, zone = SYDNEY) => new Intl.DateTimeFormat('en-AU', { timeZone: zone, ...opts });
export const dayMonth = (d: Date, zone?: string) => fmt({ day: 'numeric', month: 'short' }, zone).format(d);
export const dayMonthYear = (d: Date, zone?: string) => fmt({ day: 'numeric', month: 'short', year: 'numeric' }, zone).format(d);
export const clock = (d: Date, zone?: string) => fmt({ hour: 'numeric', minute: '2-digit', hour12: true }, zone).format(d).replace(/\s+/g, ' ').toLowerCase();
export const weekday = (d: Date, zone?: string) => fmt({ weekday: 'long' }, zone).format(d);
/** "Sat 20 Dec". */
export const shortDay = (d: Date, zone?: string) => fmt({ weekday: 'short', day: 'numeric', month: 'short' }, zone).format(d).replace(',', '');
/** YYYY-MM-DD of an instant in a zone, for grouping by day. */
export const dayKey = (d: Date, zone = SYDNEY) => fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }, zone).format(d).split('/').reverse().join('-');

/** "Today", "Yesterday", "Tomorrow", or "Monday 15 December". */
export function dayLabel(d: Date, now: Date, zone = SYDNEY): string {
  const k = dayKey(d, zone);
  const day = 86_400_000;
  if (k === dayKey(now, zone)) return 'Today';
  if (k === dayKey(new Date(now.getTime() - day), zone)) return 'Yesterday';
  if (k === dayKey(new Date(now.getTime() + day), zone)) return 'Tomorrow';
  return fmt({ weekday: 'long', day: 'numeric', month: 'long' }, zone).format(d);
}

/** "in 3 days", "today", "2 days ago": for an auction or a reply. */
export function relativeDays(d: Date, now: Date, zone = SYDNEY): string {
  const days = Math.round((Date.parse(dayKey(d, zone)) - Date.parse(dayKey(now, zone))) / 86_400_000);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

/** A tab's heading row: title and count on the left, the action on the right (the reference's "Saved Searches  + Create alert"). */
export function HubSection({
  title,
  count,
  hint,
  action,
  children,
  className = '',
}: {
  title: string;
  count?: number;
  hint?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-label={title} className={`mt-2 first:mt-0 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 flex items-baseline gap-2 text-[1.0625rem] font-semibold text-ink">
            {title}
            {count !== undefined ? <span className="text-label-md font-medium text-ink-faint">{count}</span> : null}
          </h2>
          {hint ? <p className="m-0 mt-0.5 text-body-sm text-ink-soft">{hint}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** One split card: the left panel says what it is, the right holds the detail, the footer the actions. */
export function SplitCard({
  aside,
  children,
  footer,
  muted = false,
  asideClassName = '',
}: {
  aside: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  muted?: boolean;
  asideClassName?: string;
}) {
  return (
    <article
      className={`flex flex-col overflow-hidden rounded-xl border border-line-subtle bg-card transition hover:border-line hover:shadow-card motion-reduce:transition-none sm:flex-row ${muted ? 'opacity-75' : ''}`}
    >
      <div className={`flex shrink-0 flex-col justify-center gap-1 bg-sunken/70 p-4 sm:w-48 ${asideClassName}`}>{aside}</div>
      <div className="flex min-w-0 flex-1 flex-col p-4">
        <div className="flex-1">{children}</div>
        {footer ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-0 border-t border-solid border-line-subtle pt-3">{footer}</div>
        ) : null}
      </div>
    </article>
  );
}

/** A list of split cards. */
export function CardList({ children }: { children: ReactNode }) {
  return <ul className="m-0 grid list-none gap-3 p-0">{children}</ul>;
}

/** The small uppercase label at the top of a card's left panel ("SUBURB", "AUCTION"). */
export function Eyebrow({ children, tone = 'faint' }: { children: ReactNode; tone?: 'faint' | 'brand' | 'notice' | 'success' }) {
  const color = { faint: 'text-ink-faint', brand: 'text-brand-deep', notice: 'text-notice', success: 'text-success' }[tone];
  return <span className={`text-[0.6875rem] font-semibold uppercase tracking-[0.08em] ${color}`}>{children}</span>;
}

/** "Type: House, Apartment" — the reference's label-and-value pairs. */
export function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="text-body-sm text-ink-soft">
      <span className="font-semibold text-ink">{label}:</span> {children}
    </span>
  );
}

export function Pill({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'brand' | 'notice' | 'success' | 'info' | 'danger' }) {
  const colors = {
    neutral: 'bg-sunken text-ink-soft',
    brand: 'bg-brand-soft text-brand-deep',
    notice: 'bg-notice-soft text-notice',
    success: 'bg-success-soft text-success',
    info: 'bg-info-soft text-info',
    danger: 'bg-danger-soft text-danger',
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-label-sm font-medium ${colors}`}>{children}</span>;
}

/** Beds, baths, cars with their icons. */
export function Specs({ home }: { home: Pick<HubHome, 'bedrooms' | 'bathrooms' | 'carSpaces'> }) {
  const specs = [
    home.bedrooms !== null ? { icon: 'bed' as const, value: home.bedrooms, label: 'beds' } : null,
    home.bathrooms !== null ? { icon: 'bath' as const, value: home.bathrooms, label: 'baths' } : null,
    home.carSpaces !== null ? { icon: 'car' as const, value: home.carSpaces, label: 'car spaces' } : null,
  ].filter((s) => s !== null);
  if (!specs.length) return null;
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-ink">
      {specs.map((s) => (
        <span key={s.icon} className="flex items-center gap-1">
          <Icon name={s.icon} />
          {s.value}
          <span className="sr-only"> {s.label}</span>
        </span>
      ))}
    </span>
  );
}

/** A home's cover as a small square, linked when the home is still advertised. */
export function HomeThumb({ home, size = 'md', href }: { home: Pick<HubHome, 'listingId' | 'mainPhotoKey' | 'street' | 'suburb'>; size?: 'sm' | 'md'; href?: string | null }) {
  const box = size === 'sm' ? 'size-16' : 'size-24';
  const media = (
    <ListingMedia
      listing={{ id: home.listingId, mainPhotoKey: home.mainPhotoKey, address: home.street, suburb: home.suburb }}
      className={`${box} shrink-0 overflow-hidden rounded-lg`}
      sizes="96px"
    />
  );
  return href ? (
    <Link href={href} prefetch={false} tabIndex={-1} aria-hidden className="shrink-0">
      {media}
    </Link>
  ) : (
    media
  );
}

/** The address as the card's title, linked to the ad while it runs. */
export function HomeTitle({ home, href }: { home: Pick<HubHome, 'street' | 'suburb' | 'state'>; href: string | null }) {
  return (
    <div className="min-w-0">
      <h3 className="m-0 truncate text-[0.9375rem] font-semibold text-ink">
        {href ? (
          <Link href={href} prefetch={false} className="text-ink no-underline hover:text-brand hover:underline">
            {home.street}
          </Link>
        ) : (
          home.street
        )}
      </h3>
      <p className="m-0 text-body-sm text-ink-soft">
        {home.suburb} {home.state}
      </p>
    </div>
  );
}

/** A big date block for a card's left panel: weekday, day number, month, time. */
export function DateBlock({ at, zone, label, sub }: { at: Date; zone: string; label: string; sub?: ReactNode }) {
  return (
    <>
      <Eyebrow tone="brand">{label}</Eyebrow>
      <div className="flex items-end gap-2">
        <span className="font-[family-name:var(--font-heading,var(--font-display))] text-[2rem] font-semibold leading-none text-ink">
          {new Intl.DateTimeFormat('en-AU', { timeZone: zone, day: 'numeric' }).format(at)}
        </span>
        <span className="pb-0.5 text-body-sm font-medium leading-tight text-ink">
          {new Intl.DateTimeFormat('en-AU', { timeZone: zone, month: 'short' }).format(at)}
          <br />
          <span className="text-ink-soft">{weekday(at, zone)}</span>
        </span>
      </div>
      {sub ? <span className="text-label-md font-semibold text-ink">{sub}</span> : null}
    </>
  );
}

/** What an empty tab says: what goes here, and where to get some. */
export function HubEmpty({ icon, title, text, action }: { icon: IconName; title: string; text: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-line bg-card px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-sunken text-ink-soft [&_svg]:size-6">
        <Icon name={icon} />
      </span>
      <h2 className="m-0 mt-1 text-[1rem] font-semibold text-ink">{title}</h2>
      <p className="m-0 max-w-[26rem] text-body-sm text-ink-soft">{text}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/** Three small figures across the top of a tab. */
export function StatStrip({ stats }: { stats: { label: string; value: string | number }[] }) {
  return (
    <dl className="m-0 mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {stats.map((s) => (
        <div key={s.label} className="rounded-xl border border-line-subtle bg-card px-4 py-3">
          <dt className="text-label-sm text-ink-faint">{s.label}</dt>
          <dd className="m-0 mt-0.5 text-[1.25rem] font-semibold text-ink">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * "All, Today, Mon 22 …": the Inspections and Auctions tabs' day filter (2026-12-21, the Lovable design). The day is
 * in the URL (`?day=YYYY-MM-DD`, Sydney's calendar), so a refresh and Back keep it.
 */
export function hubDays(asked: string | undefined, now: Date, base: string, days = 7) {
  const today = dayKey(now);
  const keys = Array.from({ length: days }, (_, i) => dayKey(new Date(now.getTime() + i * 86_400_000)));
  const current = asked && keys.includes(asked) ? asked : 'all';
  const tabs = [
    { key: 'all', label: 'All', href: base },
    ...keys.map((k) => ({
      key: k,
      label: k === today ? 'Today' : shortDay(new Date(`${k}T12:00:00Z`), 'UTC').split(' ').slice(0, 2).join(' '),
      href: `${base}?day=${k}`,
    })),
  ];
  return { current, tabs };
}

export function DayTabs({ tabs, current, label }: { tabs: { key: string; label: string; href: string }[]; current: string; label: string }) {
  return (
    <nav aria-label={label} className="mb-5 flex gap-x-6 overflow-x-auto rounded-xl border border-line-subtle bg-card px-4">
      {tabs.map((t) => {
        const on = t.key === current;
        return (
          <Link
            key={t.key}
            href={t.href}
            scroll={false}
            aria-current={on ? 'page' : undefined}
            className={`-mb-px shrink-0 border-0 border-b-2 border-solid py-3 text-body-sm no-underline transition ${on ? 'border-brand font-semibold text-ink' : 'border-transparent text-ink-soft hover:text-ink'}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

export type ActivityBucket = 'Today' | 'Yesterday' | 'Last week' | 'Last month' | 'Later';

/** The Activity tab's groups (2026-12-21, the Lovable design), by Sydney calendar days back from now. */
export function activityBucket(at: Date, now: Date): ActivityBucket {
  const back = Math.round((Date.parse(dayKey(now)) - Date.parse(dayKey(at))) / 86_400_000);
  if (back <= 0) return 'Today';
  if (back === 1) return 'Yesterday';
  if (back <= 7) return 'Last week';
  if (back <= 31) return 'Last month';
  return 'Later';
}
