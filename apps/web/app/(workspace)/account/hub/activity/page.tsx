import type { Metadata } from 'next';
import Link from 'next/link';
import { hubActivity, type HubActivity, type HubActivityKind } from '@repo/core/hub';
import { Icon, type IconName } from '../../../../../components/icons';
import { ensureConsumerAccount } from '../../../../../lib/account';
import { getWebDb } from '../../../../../lib/db';
import { requireWebUser } from '../../../../../lib/session';
import { BTN_DARK, HubEmpty, StatStrip, clock, dayKey, dayLabel } from '../hub-ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Activity · Property Hub', robots: { index: false, follow: false } };

/** The filters are in the URL (ARCHITECTURE § 4): a refresh and Back keep them. */
const TYPES = {
  all: { label: 'All', kinds: null },
  search: { label: 'Searches', kinds: ['search', 'alert'] },
  view: { label: 'Viewed', kinds: ['view'] },
  save: { label: 'Saved', kinds: ['save', 'watch'] },
  enquiry: { label: 'Enquiries', kinds: ['enquiry'] },
} as const satisfies Record<string, { label: string; kinds: readonly HubActivityKind[] | null }>;
type TypeKey = keyof typeof TYPES;
const RANGES = { 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days' } as const;
type Range = keyof typeof RANGES;

const LOOK: Record<HubActivityKind, { icon: IconName; tint: string }> = {
  search: { icon: 'search', tint: 'bg-info-soft text-info' },
  view: { icon: 'eye', tint: 'bg-sunken text-ink-soft' },
  save: { icon: 'heart', tint: 'bg-brand-soft text-brand-deep' },
  enquiry: { icon: 'mail', tint: 'bg-notice-soft text-notice' },
  alert: { icon: 'bell', tint: 'bg-success-soft text-success' },
  watch: { icon: 'pin', tint: 'bg-success-soft text-success' },
};

function hrefFor(type: TypeKey, days: Range) {
  const p = new URLSearchParams();
  if (type !== 'all') p.set('type', type);
  if (days !== 30) p.set('days', String(days));
  const qs = p.toString();
  return qs ? `/account/hub/activity?${qs}` : '/account/hub/activity';
}

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1 text-label-md no-underline transition ${on ? 'border-ink bg-ink text-card' : 'border-line bg-card text-ink-soft hover:border-ink hover:text-ink'}`;

/**
 * Activity (ADR 0126): everything this buyer did, by day: searches, homes opened, saved, enquiries, saved searches,
 * watched addresses, each with its time and a link back. One read; the type filter is applied to that read's rows.
 */
export default async function HubActivityPage({ searchParams }: { searchParams: Promise<{ type?: string; days?: string }> }) {
  await requireWebUser('/account/hub/activity');
  const session = await ensureConsumerAccount();
  if (!session) return null;
  const asked = await searchParams;
  const type: TypeKey = asked.type && asked.type in TYPES ? (asked.type as TypeKey) : 'all';
  const days: Range = Number(asked.days) in RANGES ? (Number(asked.days) as Range) : 30;

  const all = await hubActivity(getWebDb(), { userId: session.id }, { days, limit: 300 });
  const kinds = TYPES[type].kinds as readonly HubActivityKind[] | null;
  const items = kinds ? all.filter((a) => kinds.includes(a.kind)) : all;
  const now = new Date();

  const groups: { key: string; label: string; items: HubActivity[] }[] = [];
  for (const a of items) {
    const key = dayKey(a.at);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(a);
    else groups.push({ key, label: dayLabel(a.at, now), items: [a] });
  }
  const count = (k: HubActivityKind[]) => all.filter((a) => k.includes(a.kind)).length;

  return (
    <>
      <StatStrip
        stats={[
          { label: 'Searches', value: count(['search']) },
          { label: 'Homes viewed', value: count(['view']) },
          { label: 'Homes saved', value: count(['save']) },
          { label: 'Enquiries sent', value: count(['enquiry']) },
        ]}
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Show" className="flex flex-wrap gap-1.5">
          {(Object.keys(TYPES) as TypeKey[]).map((t) => (
            <Link key={t} href={hrefFor(t, days)} scroll={false} aria-current={t === type ? 'page' : undefined} className={chip(t === type)}>
              {TYPES[t].label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Period" className="flex gap-0.5 rounded-full bg-sunken p-0.5">
          {(Object.keys(RANGES).map(Number) as Range[]).map((d) => (
            <Link
              key={d}
              href={hrefFor(type, d)}
              scroll={false}
              aria-current={d === days ? 'page' : undefined}
              className={`rounded-full px-3 py-1 text-label-md no-underline transition ${d === days ? 'bg-card text-ink shadow-card' : 'text-ink-soft hover:text-ink'}`}
            >
              {RANGES[d]}
            </Link>
          ))}
        </nav>
      </div>

      {!groups.length ? (
        <HubEmpty
          icon="history"
          title={type === 'all' ? 'Nothing here yet' : `No ${TYPES[type].label.toLowerCase()} in this period`}
          text="Your searches, the homes you open and save, and the enquiries you send show here by day, with the time of each."
          action={
            <Link href="/search" className={BTN_DARK}>
              Start searching
            </Link>
          }
        />
      ) : (
        <div className="grid gap-6">
          {groups.map((g) => (
            <section key={g.key} aria-label={g.label}>
              <h2 className="m-0 mb-2 flex items-baseline gap-2 text-title-sm text-ink">
                {g.label}
                <span className="text-label-md font-medium text-ink-faint">
                  {g.items.length} {g.items.length === 1 ? 'thing' : 'things'}
                </span>
              </h2>
              <ol className="relative m-0 list-none overflow-hidden rounded-xl border border-line-subtle bg-card p-0">
                {g.items.map((a, i) => {
                  const look = LOOK[a.kind];
                  const body = (
                    <>
                      <span className="block truncate text-body-md font-medium text-ink">{a.title}</span>
                      {a.detail ? <span className="block truncate text-body-sm text-ink-soft">{a.detail}</span> : null}
                    </>
                  );
                  return (
                    <li key={`${a.kind}-${a.at.toISOString()}-${i}`} className="relative flex items-center gap-3 px-4 py-3 transition hover:bg-sunken/50">
                      {/* The day's line through the icons. */}
                      {i < g.items.length - 1 ? <span aria-hidden className="absolute left-[2.0625rem] top-11 h-[calc(100%-1.75rem)] w-px bg-line-subtle" /> : null}
                      <span className={`relative z-10 grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-[1.125rem] ${look.tint}`}>
                        <Icon name={look.icon} />
                      </span>
                      <div className="min-w-0 flex-1">
                        {a.href ? (
                          <Link href={a.href} prefetch={false} className="block text-ink no-underline hover:[&>span:first-child]:text-brand hover:[&>span:first-child]:underline">
                            {body}
                          </Link>
                        ) : (
                          body
                        )}
                      </div>
                      <time dateTime={a.at.toISOString()} className="shrink-0 text-label-md font-normal tabular-nums text-ink-faint">
                        {clock(a.at)}
                      </time>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
