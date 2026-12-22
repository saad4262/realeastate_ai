import type { Metadata } from 'next';
import Link from 'next/link';
import { listShortlist, type ShortlistItem } from '@repo/core/shortlist';
import { priceLabel } from '@repo/core/listings/format';
import { publicListingSummaries } from '@repo/core/listings';
import { ResultRow } from '../../../../components/result-row';
import { MAX_PLAN_HOMES } from '@repo/core/inspections';
import { ensureConsumerAccount } from '../../../../lib/account';
import { getWebDb } from '../../../../lib/db';
import { requireWebUser } from '../../../../lib/session';
import { CompareChooser } from './compare-chooser';
import { SavedList, SavedNote, type SavedHome } from './saved-list';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Property Hub', robots: { index: false, follow: false } };

const STANDING: Record<ShortlistItem['standing'], string> = {
  for_sale: 'For sale',
  for_rent: 'For rent',
  under_offer: 'Under offer',
  sold: 'Sold',
  leased: 'Leased',
  // ADR 0080 C4 decision 3: never "withdrawn", never why.
  not_advertised: 'No longer advertised',
};

/** The sort is in the URL (ARCHITECTURE § 4): it survives a refresh and Back, and needs no client state. */
const SORTS = {
  newest: 'Newest saved',
  'price-low': 'Price: low to high',
  'price-high': 'Price: high to low',
} as const;
type Sort = keyof typeof SORTS;

const day = (d: Date) =>
  d.toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Australia/Sydney',
  });
const live = (i: ShortlistItem) => i.standing === 'for_sale' || i.standing === 'for_rent';
/** Sales before rentals, so a weekly rent never sorts among sale prices; a home with no figure goes last. */
const priceKey = (i: ShortlistItem): [number, number] => [
  i.channel === 'rent' ? 1 : 0,
  (i.channel === 'rent' ? i.rentPw : (i.priceFrom ?? i.priceTo)) ?? Number.NaN,
];

function sorted(items: ShortlistItem[], sort: Sort): ShortlistItem[] {
  if (sort === 'newest') return items; // listShortlist is newest first
  const dir = sort === 'price-low' ? 1 : -1;
  return [...items].sort((a, b) => {
    const [ga, pa] = priceKey(a);
    const [gb, pb] = priceKey(b);
    if (ga !== gb) return ga - gb;
    if (Number.isNaN(pa) || Number.isNaN(pb))
      return Number.isNaN(pa) ? (Number.isNaN(pb) ? 0 : 1) : -1;
    return (pa - pb) * dir;
  });
}

/**
 * Property Hub's Saved Property tab (2026-12-16; ADR 0126 added the other six, the frame and tabs are the layout's).
 *
 * Saved homes (ADR 0080 C4, ADR 0100). One read. A home no longer advertised stays, in its own section, so the
 * buyer's note is not lost; only the buyer sees any of it. Removal, Undo and notes are the list's (`SavedList`).
 */
export default async function PropertyHubPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string }>;
}) {
  await requireWebUser('/account/hub');
  const session = await ensureConsumerAccount();
  if (!session) return null;
  const asked = (await searchParams).sort;
  const sort: Sort = asked && asked in SORTS ? (asked as Sort) : 'newest';
  const db = getWebDb();
  const items = sorted(await listShortlist(db, { userId: session.id }), sort);
  const onMarket = items.filter(live);
  // The search's own card for each home still advertised (2026-12-21, the Lovable design). One more read.
  const cards = new Map((await publicListingSummaries(db, onMarket.map((i) => i.listingId))).map((s) => [s.id, s]));

  const homes: SavedHome[] = items.map((i) => ({
    id: i.listingId,
    href: live(i) ? `/listing/${i.listingId}` : null,
    available: live(i),
    mainPhotoKey: i.mainPhotoKey,
    street: i.address,
    locality: `${i.suburb} ${i.state}`,
    suburb: i.suburb,
    price:
      live(i) || i.standing === 'under_offer'
        ? priceLabel({
            channel: i.channel,
            priceDisplay: i.priceDisplay,
            priceFrom: i.priceFrom,
            priceTo: i.priceTo,
            rentPw: i.rentPw,
          } as Parameters<typeof priceLabel>[0])
        : null,
    standing: STANDING[i.standing],
    beds: i.bedrooms,
    baths: i.bathrooms,
    cars: i.carSpaces,
    savedOn: day(i.savedAt),
    priceChanged: i.lastPriceChangeAt ? day(i.lastPriceChangeAt) : null,
    note: i.note ?? '',
    card: cards.has(i.listingId) ? (
      <ResultRow listing={cards.get(i.listingId)!} look="hub">
        <SavedNote listingId={i.listingId} note={i.note ?? ''} street={i.address} />
      </ResultRow>
    ) : undefined,
  }));

  return (
    <>
        <SavedList
          homes={homes}
          planMax={MAX_PLAN_HOMES}
          sortNav={
            <nav aria-label="Sort saved homes" className="mt-3 flex flex-wrap gap-0.5">
              {(Object.keys(SORTS) as Sort[]).map((s) => (
                <Link
                  key={s}
                  href={s === 'newest' ? '/account/hub' : `/account/hub?sort=${s}`}
                  aria-current={s === sort ? 'page' : undefined}
                  scroll={false}
                  className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${s === sort ? 'bg-brand-soft font-medium text-brand-deep' : 'text-ink-soft hover:bg-sunken hover:text-ink'}`}
                >
                  {SORTS[s]}
                </Link>
              ))}
            </nav>
          }
        />

        <CompareChooser
          homes={onMarket.map((i) => ({ id: i.listingId, title: `${i.address}, ${i.suburb}` }))}
        />
    </>
  );
}
