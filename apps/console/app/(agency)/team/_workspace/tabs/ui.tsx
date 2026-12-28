import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';

/** $8.4M, $920k, $640 — the design's compact money. Numbers come from SQL; this only formats them. */
export function money(v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  if (Math.abs(v) >= 1_000_000)
    return `$${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (Math.abs(v) >= 1_000) return `$${Math.round(v / 1_000)}k`;
  return `$${Math.round(v)}`;
}

// shortcut: dates shown in Sydney time; an agency in Perth/Adelaide/Brisbane reads them an hour or so off — pass the agency's
// time_zone through when a workspace needs exact times.
const DAY = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Australia/Sydney',
});
const WHEN = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Australia/Sydney',
});
export const day = (iso: string | null | undefined) => (iso ? DAY.format(new Date(iso)) : '—');
export const when = (iso: string | null | undefined) => (iso ? WHEN.format(new Date(iso)) : '—');

export function Stat({
  label,
  value,
  note,
  icon,
  tone,
}: {
  label: string;
  value: string | number;
  note?: string;
  icon: string;
  tone?: 'ok' | 'muted' | 'warn';
}) {
  const toneClass =
    tone === 'ok'
      ? w.statIconOk
      : tone === 'muted'
        ? w.statIconMuted
        : tone === 'warn'
          ? w.statIconWarn
          : '';
  return (
    <div className={w.stat}>
      <span className={`${w.statIcon} ${toneClass}`} aria-hidden>
        <span className={f.glyph}>{icon}</span>
      </span>
      <div>
        <p className={w.statLabel}>{label}</p>
        <p className={w.statValue}>{value}</p>
        {note ? <p className={w.statNote}>{note}</p> : null}
      </div>
    </div>
  );
}

export function Card({
  title,
  sub,
  aside,
  children,
  flush,
}: {
  title: string;
  sub?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  flush?: boolean;
}) {
  return (
    <section className={w.card}>
      <div className={`${w.cardHead} ${flush ? w.cardHeadRule : ''}`}>
        <div>
          <h2 className={w.cardTitle}>{title}</h2>
          {sub ? <p className={w.cardSub}>{sub}</p> : null}
        </div>
        {aside}
      </div>
      {flush ? children : <div className={w.cardBody}>{children}</div>}
    </section>
  );
}

export function Field({
  label,
  value,
  mono,
  wide,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  wide?: boolean;
}) {
  return (
    <div className={wide ? w.wide : undefined}>
      <dt className={w.fieldLabel}>{label}</dt>
      {value === null || value === undefined || value === '' ? (
        <dd className={w.fieldValue} style={{ marginLeft: 0 }}>
          <span className={w.muted}>Not set</span>
        </dd>
      ) : (
        <dd className={`${w.fieldValue} ${mono ? w.fieldMono : ''}`} style={{ marginLeft: 0 }}>
          {value}
        </dd>
      )}
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  const map: Record<string, [string, string | undefined]> = {
    live: ['Active', f.pillOk],
    under_offer: ['Under Offer', f.pillWarn],
    sold: ['Sold', f.pillBlue],
    withdrawn: ['Withdrawn', f.pill],
    draft: ['Draft', f.pill],
    pending: ['Pending approval', f.pillWarn],
  };
  const [label, cls] = map[status] ?? [status, f.pill];
  return <span className={cls}>{label}</span>;
}
