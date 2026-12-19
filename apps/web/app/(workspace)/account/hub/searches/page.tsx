import type { Metadata } from 'next';
import Link from 'next/link';
import { listSchedules, type ScheduleSummary } from '@repo/core/schedules';
import { getWebDb } from '../../../../../lib/db';
import { ensureConsumerAccount } from '../../../../../lib/account';
import { requireWebUser } from '../../../../../lib/session';
import { BTN_DARK, BTN_OUTLINE, BTN_QUIET, CardList, Eyebrow, HubEmpty, HubSection, Meta, Pill, SplitCard, clock, dayLabel } from '../hub-ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Saved searches · Property Hub', robots: { index: false, follow: false } };

const AUD = (n: number) => (n >= 1_000_000 ? `$${+(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `$${Math.round(n / 1000)}K` : `$${n}`);
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const CHANNEL: Record<string, string> = { sale: 'Buy', rent: 'Rent', sold: 'Sold', leased: 'Leased' };

/** "8:00 am" from minutes past local midnight. */
function minuteText(m: number): string {
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

function alertWords(s: ScheduleSummary): string {
  if (s.cadence === 'weekly') return `Weekly summary, ${WEEKDAYS[s.sendOnWeekday ?? 1]} ${minuteText(s.sendAtMinute)}`;
  if (s.cadence === 'interval') return `Every ${Math.round((s.intervalMinutes ?? 60) / 60)} h`;
  return `Daily digest, ${minuteText(s.sendAtMinute)}`;
}

function priceWords(q: ScheduleSummary['query']): string | null {
  const per = q.channel === 'rent' ? ' pw' : '';
  if (q.priceFrom && q.priceTo) return `${AUD(q.priceFrom)} – ${AUD(q.priceTo)}${per}`;
  if (q.priceTo) return `Up to ${AUD(q.priceTo)}${per}`;
  if (q.priceFrom) return `From ${AUD(q.priceFrom)}${per}`;
  return null;
}

function sizeWords(q: ScheduleSummary['query']): string | null {
  const bits = [
    q.bedrooms ? `${q.bedrooms}+ Bed` : null,
    q.bathrooms ? `${q.bathrooms}+ Bath` : null,
    q.carSpaces ? `${q.carSpaces}+ Car` : null,
    q.landFrom ? `${q.landFrom}m²+` : null,
  ].filter(Boolean);
  return bits.length ? bits.join(', ') : null;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Saved searches (ADR 0126): every search alert this buyer set up, the reference's split cards. The words come from
 * the stored filters (`describeSavedQuery`, never model-written); "View matches" re-runs the search. Setting one up or
 * changing it is the Scheduled tasks chat's (ADR 0122). One read.
 */
export default async function HubSearchesPage() {
  await requireWebUser('/account/hub/searches');
  const session = await ensureConsumerAccount();
  if (!session) return null;
  const searches = await listSchedules(getWebDb(), { userId: session.id });
  const now = new Date();
  const create = (
    <Link href="/chat?agent=tasks" className={BTN_OUTLINE}>
      <span aria-hidden>＋</span> Create alert
    </Link>
  );

  if (!searches.length)
    return (
      <HubEmpty
        icon="search"
        title="No saved searches yet"
        text="Save a search and we will email you when new homes match it: instantly, daily or weekly. Ask the Scheduled tasks chat, or press Save search on any results page."
        action={create}
      />
    );

  return (
    <HubSection title="Saved Searches" count={searches.length} action={create}>
      <CardList>
        {searches.map((s) => {
          const q = s.query;
          const places = [q.suburb, ...(q.places ?? []).map((p) => p.suburb)].filter(Boolean) as string[];
          const where = places.length ? `${places[0]}${q.state ? `, ${q.state}` : ''}${q.postcode ? ` ${q.postcode}` : ''}` : s.name;
          const types = q.propertyTypes ?? (q.propertyType ? [q.propertyType] : []);
          const price = priceWords(q);
          const size = sizeWords(q);
          const paused = s.status !== 'active';
          const editHref = s.threadId ? `/chat?thread=${s.threadId}` : '/chat?agent=tasks';
          return (
            <li key={s.id}>
              <SplitCard
                muted={paused}
                aside={
                  <>
                    <Eyebrow>{places.length ? 'Suburb' : 'Search'}</Eyebrow>
                    <span className="text-[1rem] font-semibold leading-snug text-ink">{where}</span>
                    <span className="text-body-sm text-ink-soft">
                      {places.length > 1
                        ? `& ${places.length - 1} more ${places.length === 2 ? 'suburb' : 'suburbs'}`
                        : q.radiusKm
                          ? `& surrounding suburbs (${q.radiusKm} km)`
                          : places.length
                            ? 'Exact suburb'
                            : s.name}
                    </span>
                    <span className="mt-1 text-label-md text-ink">{CHANNEL[q.channel ?? 'sale'] ?? 'Buy'}</span>
                  </>
                }
                footer={
                  <>
                    <span className="text-label-md font-normal text-ink-faint">
                      {s.lastRunAt ? `Last checked ${dayLabel(s.lastRunAt, now, s.timezone)}, ${clock(s.lastRunAt, s.timezone)}` : 'Not checked yet'}
                      {!paused ? ` · next ${dayLabel(s.nextRunAt, now, s.timezone).toLowerCase()}` : ''}
                    </span>
                    <span className="flex items-center gap-1">
                      <Link href={editHref} className={BTN_QUIET}>
                        Edit
                      </Link>
                      <Link href={s.searchPath} className={BTN_DARK}>
                        View matches
                      </Link>
                    </span>
                  </>
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="m-0 text-[0.9375rem] font-semibold text-ink">{s.name}</p>
                  {s.status === 'paused' ? (
                    <Pill tone="neutral">Paused</Pill>
                  ) : s.status === 'failing' ? (
                    <Pill tone="danger">Not running</Pill>
                  ) : (
                    <Pill tone="success">Active</Pill>
                  )}
                </div>
                <p className="m-0 mt-0.5 text-body-sm text-ink-soft">{cap(s.description)}</p>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                  <Meta label="Type">{types.length ? types.map(cap).join(', ') : 'Any'}</Meta>
                  <Meta label="Price">{price ?? 'Any'}</Meta>
                  {size ? <Meta label="Size">{size}</Meta> : null}
                  <Meta label="Alerts">{alertWords(s)}</Meta>
                </div>
              </SplitCard>
            </li>
          );
        })}
      </CardList>
    </HubSection>
  );
}
