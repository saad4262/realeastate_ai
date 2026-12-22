import type { Metadata } from 'next';
import Link from 'next/link';
import { hubInspections } from '@repo/core/hub';
import { publicListingSummaries } from '@repo/core/listings';
import { MAX_PLAN_HOMES, stateTimeZone } from '@repo/core/inspections/plan';
import { openHomeRange } from '@repo/core/inspections/open-home-rules';
import { ensureConsumerAccount } from '../../../../../lib/account';
import { getWebDb } from '../../../../../lib/db';
import { requireWebUser } from '../../../../../lib/session';
import { OpenHomeCard } from '../../../search/views';
import { BTN_DARK, BTN_OUTLINE, DayTabs, HubEmpty, HubSection, dayKey, hubDays, shortDay } from '../hub-ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Inspections · Property Hub', robots: { index: false, follow: false } };

/**
 * Inspections (ADR 0126): every inspection time to come at the buyer's saved homes, soonest first, grouped by time
 * the way they are run and drawn with the search's open-home card (2026-12-21, the Lovable design). A day filter
 * in the URL. Two reads: the times, then the cards.
 */
export default async function HubInspectionsPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  await requireWebUser('/account/hub/inspections');
  const session = await ensureConsumerAccount();
  if (!session) return null;
  const db = getWebDb();
  const homes = await hubInspections(db, { userId: session.id });
  const now = new Date();

  if (!homes.length)
    return (
      <HubEmpty
        icon="calendar"
        title="No inspections coming up"
        text="When a home you saved has an open time, it shows here with every time the agent set. Save homes from the Inspections view of a search."
        action={
          <Link href="/search?view=inspections" className={BTN_DARK}>
            Find open homes
          </Link>
        }
      />
    );

  const cards = new Map((await publicListingSummaries(db, homes.map((h) => h.listingId))).map((s) => [s.id, s]));
  const { current, tabs } = hubDays((await searchParams).day, now, '/account/hub/inspections');

  // One card per time, in time order; a run of equal ranges is one heading, as the search's view does it.
  const times = homes
    .flatMap((home) => home.times.map((t) => ({ home, t, zone: stateTimeZone(home.state) })))
    .filter(({ t, zone }) => current === 'all' || dayKey(t.startsAt, zone) === current)
    .sort((a, b) => a.t.startsAt.getTime() - b.t.startsAt.getTime());
  const slots: { range: string; rows: typeof times }[] = [];
  for (const row of times) {
    // "All" spans days, so its headings name the day too.
    const range = `${current === 'all' ? `${shortDay(row.t.startsAt, row.zone)} · ` : ''}${openHomeRange(row.t, row.zone)}`;
    if (slots.at(-1)?.range === range) slots.at(-1)!.rows.push(row);
    else slots.push({ range, rows: [row] });
  }

  const planLink = `/inspections?l=${homes.slice(0, MAX_PLAN_HOMES).map((h) => h.listingId).join(',')}`;

  return (
    <HubSection
      title="Upcoming inspections"
      count={times.length}
      hint="Your saved homes' open times. Times are the agent's, in the home's own time zone, and can change."
      action={
        <Link href={planLink} className={BTN_OUTLINE}>
          Plan my inspection day
        </Link>
      }
    >
      <DayTabs label="Inspection day" tabs={tabs} current={current} />
      {slots.length ? (
        <div className="grid max-w-3xl gap-6">
          {slots.map((slot, i) => (
            <section key={`${slot.range}-${i}`} className="grid gap-2">
              <h3 className="m-0 text-body-sm font-semibold text-ink">{slot.range}</h3>
              {slot.rows.map(({ home, t }) => {
                const listing = cards.get(home.listingId);
                return listing ? (
                  <OpenHomeCard key={t.id} listing={listing} more={0} calendarHref={`/inspections/calendar?l=${home.listingId}&s=${t.id}`} save="star" />
                ) : null;
              })}
            </section>
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-line px-6 py-10 text-center text-body-md text-ink-soft">
          No inspections at your saved homes that day. Try another day above.
        </p>
      )}
    </HubSection>
  );
}
