import type { Metadata } from 'next';
import Link from 'next/link';
import { hubAuctions, type HubAuctionHome } from '@repo/core/hub';
import { stateTimeZone } from '@repo/core/inspections/plan';
import { ensureConsumerAccount } from '../../../../../lib/account';
import { getWebDb } from '../../../../../lib/db';
import { requireWebUser } from '../../../../../lib/session';
import {
  BTN_DARK,
  CardList,
  DateBlock,
  HomeThumb,
  HomeTitle,
  HubEmpty,
  HubSection,
  Pill,
  STANDING_WORDS,
  Specs,
  SplitCard,
  clock,
  dayMonth,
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
export default async function HubAuctionsPage() {
  await requireWebUser('/account/hub/auctions');
  const session = await ensureConsumerAccount();
  if (!session) return null;
  const homes = await hubAuctions(getWebDb(), { userId: session.id });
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

  const upcoming = homes.filter((h) => h.upcoming);
  const past = homes.filter((h) => !h.upcoming);

  return (
    <div className="grid gap-8">
      {upcoming.length ? (
        <HubSection title="Upcoming auctions" count={upcoming.length} hint="Saved homes going under the hammer, soonest first.">
          <CardList>
            {upcoming.map((h) => (
              <AuctionCard key={h.listingId} home={h} now={now} />
            ))}
          </CardList>
        </HubSection>
      ) : (
        <HubEmpty icon="gavel" title="No auctions coming up" text="None of your saved homes has an auction to come. Recent ones are below." />
      )}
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
