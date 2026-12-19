import type { Metadata } from 'next';
import Link from 'next/link';
import { hubViewedHomes } from '@repo/core/hub';
import { Icon } from '../../../../../components/icons';
import { ensureConsumerAccount } from '../../../../../lib/account';
import { getWebDb } from '../../../../../lib/db';
import { requireWebUser } from '../../../../../lib/session';
import { BTN_DARK, HomeThumb, HubEmpty, HubSection, Pill, STANDING_WORDS, Specs, StatStrip, clock, dayLabel, hubPrice } from '../hub-ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Watchlist · Property Hub', robots: { index: false, follow: false } };

/** "45 sec", "4 min", "1 h 5 min". */
function duration(seconds: number): string {
  if (seconds < 60) return `${seconds} sec`;
  const min = Math.round(seconds / 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim();
}

/**
 * Watchlist (ADR 0126): every home this buyer opened, last opened first, with how many times and for how long it was
 * on screen (ADR 0114). Recorded only while signed in; kept 395 days (retention). One read.
 */
export default async function HubWatchlistPage() {
  await requireWebUser('/account/hub/watchlist');
  const session = await ensureConsumerAccount();
  if (!session) return null;
  const homes = await hubViewedHomes(getWebDb(), { userId: session.id }, { limit: 100 });
  const now = new Date();

  if (!homes.length)
    return (
      <HubEmpty
        icon="eye"
        title="No homes viewed yet"
        text="Every listing you open while signed in shows here, with how many times you looked and for how long, so you can find it again."
        action={
          <Link href="/search" className={BTN_DARK}>
            Start searching
          </Link>
        }
      />
    );

  const views = homes.reduce((n, h) => n + h.views, 0);
  const seconds = homes.reduce((n, h) => n + h.seconds, 0);
  const returned = homes.filter((h) => h.views > 1).length;

  return (
    <>
      <StatStrip
        stats={[
          { label: 'Homes viewed', value: homes.length },
          { label: 'Total views', value: views },
          { label: 'Looked at more than once', value: returned },
          { label: 'Time looking', value: duration(seconds) || '—' },
        ]}
      />
      <HubSection title="Recently viewed" count={homes.length} hint="Only you can see this list.">
        <ul className="m-0 list-none divide-y divide-line-subtle overflow-hidden rounded-xl border border-line-subtle bg-card p-0">
          {homes.map((h) => {
            const live = h.standing === 'for_sale' || h.standing === 'for_rent' || h.standing === 'under_offer';
            const href = live ? `/listing/${h.listingId}` : null;
            const day = dayLabel(h.lastViewedAt, now);
            return (
              <li key={h.listingId} className="flex items-center gap-4 p-3 transition hover:bg-sunken/50 sm:p-4">
                <HomeThumb home={h} size="sm" href={href} />
                <div className="grid min-w-0 flex-1 gap-1 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] sm:items-center sm:gap-4">
                  <div className="min-w-0">
                    <p className="m-0 flex items-center gap-2 truncate text-[0.9375rem] font-semibold text-ink">
                      {href ? (
                        <Link href={href} prefetch={false} className="truncate text-ink no-underline hover:text-brand hover:underline">
                          {h.street}
                        </Link>
                      ) : (
                        <span className="truncate">{h.street}</span>
                      )}
                      {h.saved ? (
                        <span title="In your saved homes" className="text-brand [&_svg]:size-4">
                          <Icon name="heart" />
                          <span className="sr-only">Saved</span>
                        </span>
                      ) : null}
                    </p>
                    <p className="m-0 text-body-sm text-ink-soft">
                      {h.suburb} {h.state} · <span className="font-medium text-ink">{hubPrice(h)}</span>
                    </p>
                    <div className="mt-1">
                      <Specs home={h} />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                    {!live ? <Pill>{STANDING_WORDS[h.standing]}</Pill> : null}
                    <Pill tone={h.views > 2 ? 'brand' : 'neutral'}>
                      Viewed {h.views} {h.views === 1 ? 'time' : 'times'}
                    </Pill>
                    {h.seconds ? <Pill>{duration(h.seconds)} on page</Pill> : null}
                  </div>
                </div>
                <div className="hidden w-28 shrink-0 text-right sm:block">
                  <p className="m-0 text-label-md text-ink">{day}</p>
                  <p className="m-0 text-label-sm font-normal text-ink-faint">{clock(h.lastViewedAt)}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </HubSection>
    </>
  );
}
