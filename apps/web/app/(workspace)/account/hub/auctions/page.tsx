import type { Metadata } from 'next';
import Link from 'next/link';
import { hubAuctions, type HubAuctionHome } from '@repo/core/hub';
import { stateTimeZone } from '@repo/core/inspections/plan';
import { publicListingSummaries } from '@repo/core/listings';
import { ResultRow } from '../../../../../components/result-row';
import { ensureConsumerAccount } from '../../../../../lib/account';
import { getWebDb } from '../../../../../lib/db';
import { requireWebUser } from '../../../../../lib/session';
import {
  BTN_DARK,
  CardList,
  DateBlock,
  DayTabs,
  HomeThumb,
  HomeTitle,
  HubEmpty,
  HubSection,
  Pill,
  STANDING_WORDS,
  Specs,
  SplitCard,
  clock,
  dayKey,
  dayMonth,
  hubDays,
  hubPrice,
  relativeDays,
} from '../hub-ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Auctions · Property Hub', robots: { index: false, follow: false } };

const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });

/**
 * Auctions (ADR 0126): the buyer's saved homes going to auction, not every auction in a search. Upcoming soonest
 * first, then the last 90 days. The estimate is the agency's published figure (ADR 0124), never a reserve. One read.
 */
export default async function HubAuctionsPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  await requireWebUser('/account/hub/auctions');
  const session = await ensureConsumerAccount();
  if (!session) return null;
  const db = getWebDb();
  const homes = await hubAuctions(db, { userId: session.id });
  const now = new Date();

  if (!homes.length)
    return (
      <HubEmpty
        icon="gavel"
        title="No auctions among your saved homes"
        text="Save a home that is going to auction and its date, time and the agency's estimate show here, with a countdown."
        action={
          <Link href="/search?view=auctions" className={BTN_DARK}>
            Browse auctions
          </Link>
        }
      />
    );

  const { current, tabs } = hubDays((await searchParams).day, now, '/account/hub/auctions');
  const upcoming = homes.filter((h) => h.upcoming && (current === 'all' || dayKey(h.auctionAt, stateTimeZone(h.state)) === current));
  // Past auctions only under "All": a day filter looks forward.
  const past = current === 'all' ? homes.filter((h) => !h.upcoming) : [];
  // The search's banner card for each upcoming home still advertised (2026-12-21, the Lovable design). One more read.
  const cards = new Map((await publicListingSummaries(db, upcoming.map((h) => h.listingId))).map((s) => [s.id, s]));

  return (
    <div className="grid gap-8">
      <HubSection title="Upcoming auctions" count={upcoming.length} hint="Saved homes going under the hammer, soonest first.">
        <DayTabs label="Auction day" tabs={tabs} current={current} />
        {upcoming.length ? (
          <ul className="m-0 grid max-w-3xl list-none gap-4 p-0">
            {upcoming.map((h) => {
              const listing = cards.get(h.listingId);
              return listing ? (
                <li key={h.listingId}>
                  <ResultRow listing={listing} look="hub" />
                </li>
              ) : (
                <AuctionCard key={h.listingId} home={h} now={now} />
              );
            })}
          </ul>
        ) : (
          <HubEmpty
            icon="gavel"
            title="No auctions coming up"
            text={current === 'all' ? 'None of your saved homes has an auction to come. Recent ones are below.' : 'None of your saved homes goes to auction that day. Try another day above.'}
          />
        )}
      </HubSection>
      {past.length ? (
        <HubSection title="Recent auctions" count={past.length} hint="The last 90 days, and where each home stands now.">
          <CardList>
            {past.map((h) => (
              <AuctionCard key={h.listingId} home={h} now={now} />
            ))}
          </CardList>
        </HubSection>
      ) : null}
    </div>
  );
}

function AuctionCard({ home, now }: { home: HubAuctionHome; now: Date }) {
  const zone = stateTimeZone(home.state);
  const live = home.standing === 'for_sale' || home.standing === 'for_rent' || home.standing === 'under_offer';
  const href = live ? `/listing/${home.listingId}` : null;
  const when = relativeDays(home.auctionAt, now, zone);
  return (
    <li>
      <SplitCard
        muted={!home.upcoming}
        aside={<DateBlock at={home.auctionAt} zone={zone} label={home.upcoming ? `Auction ${when}` : 'Auctioned'} sub={clock(home.auctionAt, zone)} />}
        footer={
          <>
            <span className="text-label-md font-normal text-ink-faint">Saved {dayMonth(home.savedAt)}</span>
            {href ? (
              <Link href={href} prefetch={false} className={BTN_DARK}>
                View home
              </Link>
            ) : null}
          </>
        }
      >
        <div className="flex gap-4">
          <HomeThumb home={home} href={href} />
          <div className="grid min-w-0 flex-1 content-start gap-1.5">
            <div className="flex items-start justify-between gap-3">
              <HomeTitle home={home} href={href} />
              <Pill tone={home.upcoming ? 'brand' : home.standing === 'sold' ? 'success' : 'neutral'}>{STANDING_WORDS[home.standing]}</Pill>
            </div>
            <span className="text-body-md font-semibold text-ink">{hubPrice(home)}</span>
            <Specs home={home} />
            {home.auctionEstimate ? (
              <span className="text-body-sm text-ink-soft">
                <span className="font-semibold text-ink">Estimated auction price:</span> {AUD.format(home.auctionEstimate)}
              </span>
            ) : null}
          </div>
        </div>
      </SplitCard>
    </li>
  );
}
