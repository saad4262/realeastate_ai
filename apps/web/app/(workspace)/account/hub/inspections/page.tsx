import type { Metadata } from 'next';
import Link from 'next/link';
import { hubInspections } from '@repo/core/hub';
import { MAX_PLAN_HOMES, stateTimeZone } from '@repo/core/inspections/plan';
import { ensureConsumerAccount } from '../../../../../lib/account';
import { getWebDb } from '../../../../../lib/db';
import { requireWebUser } from '../../../../../lib/session';
import {
  BTN_DARK,
  BTN_OUTLINE,
  BTN_QUIET,
  CardList,
  DateBlock,
  HomeThumb,
  HomeTitle,
  HubEmpty,
  HubSection,
  Pill,
  Specs,
  SplitCard,
  clock,
  dayLabel,
  dayMonth,
  hubPrice,
  shortDay,
} from '../hub-ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Inspections · Property Hub', robots: { index: false, follow: false } };

/**
 * Inspections (ADR 0126): the buyer's saved homes with an inspection time to come, soonest first. The next time is
 * the card's big date; any later ones sit under it. One read.
 */
export default async function HubInspectionsPage() {
  await requireWebUser('/account/hub/inspections');
  const session = await ensureConsumerAccount();
  if (!session) return null;
  const homes = await hubInspections(getWebDb(), { userId: session.id });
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

  const thisWeek = homes.filter((h) => h.times[0] && h.times[0].startsAt.getTime() - now.getTime() < 7 * 86_400_000).length;
  const planLink = `/inspections?l=${homes.slice(0, MAX_PLAN_HOMES).map((h) => h.listingId).join(',')}`;

  return (
    <HubSection
      title="Upcoming inspections"
      count={homes.length}
      hint={`${thisWeek} in the next 7 days · times are the agent's, in the home's own time zone`}
      action={
        <Link href={planLink} className={BTN_OUTLINE}>
          Plan my inspection day
        </Link>
      }
    >
      <CardList>
        {homes.map((home) => {
          const zone = stateTimeZone(home.state);
          const [next, ...later] = home.times;
          if (!next) return null;
          const href = `/listing/${home.listingId}`;
          return (
            <li key={home.listingId}>
              <SplitCard
                aside={
                  <DateBlock
                    at={next.startsAt}
                    zone={zone}
                    label={dayLabel(next.startsAt, now, zone) === 'Today' ? 'Today' : next.kind === 'private' ? 'Private inspection' : 'Open home'}
                    sub={`${clock(next.startsAt, zone)} – ${clock(next.endsAt, zone)}`}
                  />
                }
                footer={
                  <>
                    <span className="text-label-md font-normal text-ink-faint">
                      Saved {dayMonth(home.savedAt)} · {home.times.length} {home.times.length === 1 ? 'time' : 'times'} set
                    </span>
                    <span className="flex items-center gap-1">
                      <a href={`/inspections/calendar?l=${home.listingId}&s=${next.id}`} className={BTN_QUIET}>
                        Add to calendar
                      </a>
                      <Link href={href} prefetch={false} className={BTN_DARK}>
                        View home
                      </Link>
                    </span>
                  </>
                }
              >
                <div className="flex gap-4">
                  <HomeThumb home={home} href={href} />
                  <div className="grid min-w-0 flex-1 content-start gap-1.5">
                    <HomeTitle home={home} href={href} />
                    <span className="text-body-md font-semibold text-ink">{hubPrice(home)}</span>
                    <Specs home={home} />
                  </div>
                </div>
                {later.length ? (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="text-label-md font-normal text-ink-faint">Also</span>
                    {later.slice(0, 4).map((t) => (
                      <Pill key={t.id}>
                        {shortDay(t.startsAt, zone)}, {clock(t.startsAt, zone)}
                      </Pill>
                    ))}
                    {later.length > 4 ? <Pill>+{later.length - 4} more</Pill> : null}
                  </div>
                ) : null}
              </SplitCard>
            </li>
          );
        })}
      </CardList>
    </HubSection>
  );
}
