import Link from 'next/link';
import type { SoldCard } from '@repo/ai/chat-events';
import { PhotoCarousel } from './photo-carousel';
import { Banner, Specs } from './result-row';

/**
 * One completed sale, drawn as /search's card (the user, 2026-12-25: "sold wali UI same jesa buy ka"): the agency's
 * banner with the agent's face, the photos with arrows and a "Sold" pill, the price, the address and the specs,
 * then when it sold.
 *
 * No Save button: the shortlist only takes a home that is on the market (addToShortlist), so a sold one would fail.
 * The address is the one link (to the history, or the live ad when re-listed), stretched over the card as on ResultRow.
 *
 * Every figure is a string the SERVER formatted from SQL (#4).
 */
export function SoldResultRow({ sale }: { sale: SoldCard }) {
  // `address` is the full formatted line; the heading wants the street alone, with the locality under it.
  const suffix = `, ${sale.suburb}, ${sale.state} ${sale.postcode}`;
  const street = sale.address.endsWith(suffix) ? sale.address.slice(0, -suffix.length) : sale.address;

  return (
    <article className="relative overflow-hidden rounded-md border border-line-subtle bg-card shadow-card transition hover:border-line-strong hover:shadow-raised motion-reduce:transition-none">
      <Banner
        listing={{
          agencyName: sale.agencyName,
          agencyColor: sale.agencyColor ?? null,
          agents: sale.agentName ? [sale.agentName] : [],
          agentPhotoKey: sale.agentPhotoKey ?? null,
          agentPhotoUrl: sale.agentPhotoUrl ?? null,
        }}
      />
      <PhotoCarousel
        listing={{
          id: sale.listingId,
          mainPhotoKey: sale.mainPhotoKey,
          photoKeys: sale.photoKeys ?? (sale.mainPhotoKey ? [sale.mainPhotoKey] : []),
          address: sale.address,
          suburb: sale.suburb,
        }}
        className="aspect-[2/1] w-full"
      >
        <span className="absolute bottom-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-md bg-card px-2 py-1 text-body-sm font-semibold text-ink shadow-card">
          <span aria-hidden className="size-2 rounded-full bg-amber-400" />
          Sold
        </span>
      </PhotoCarousel>

      <div className="grid gap-2 p-md sm:px-lg">
        <p className="m-0 text-headline-md font-bold text-ink">{sale.price}</p>
        <div>
          <h3 className="m-0 text-body-lg font-semibold text-ink">
            {sale.historyPath ? (
              <Link href={sale.historyPath} prefetch={false} className="text-ink after:absolute after:inset-0 hover:text-brand">
                {street}
              </Link>
            ) : (
              street
            )}
          </h3>
          <p className="m-0 text-body-sm text-ink-soft">
            {sale.suburb}, {sale.state} {sale.postcode}
          </p>
        </div>

        <Specs
          listing={{
            bedrooms: sale.bedrooms,
            bathrooms: sale.bathrooms,
            carSpaces: sale.carSpaces,
            landAreaSqm: null,
            propertyType: sale.propertyType ?? null,
          }}
        />

        <div className="mt-1 flex flex-wrap items-center justify-between gap-sm border-t border-line-subtle pt-2">
          <span className="text-body-sm text-ink">
            Sold on {sale.soldOn}
            {sale.soldAgo ? <span className="text-ink-soft"> · {sale.soldAgo}</span> : null}
          </span>
          {sale.forSaleNow ? <span className="text-label-md uppercase text-brand">For sale again</span> : null}
        </div>
      </div>
    </article>
  );
}
