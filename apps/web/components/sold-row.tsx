import Link from 'next/link';
import Image from 'next/image';
import { mediaUrl } from '@repo/core/media/url';
import type { SoldCard } from '@repo/ai/chat-events';
import { Icon, type IconName } from './icons';
import { Banner } from './result-row';

/**
 * One completed sale, in the wide frame `/search` gives a live listing.
 *
 * `ResultRow`'s layout — agency strip, a full-width band of media with the
 * price on it, address, specs with icons, a footer — so `/sold` reads as the
 * same portal rather than a second one. What differs is what must differ: the
 * badge says SOLD in neutral ink, the price is what it sold for, and the one
 * action is the property's history, never an enquiry.
 *
 * Every figure is a string the SERVER formatted from SQL (#4).
 */
export function SoldResultRow({
  sale,
  searchedSuburb,
}: {
  sale: SoldCard;
  /** Same reason as on ResultRow: name the half of the search a row came from. */
  searchedSuburb?: string;
}) {
  const src = mediaUrl(sale.mainPhotoKey);
  const hue = Number.parseInt(sale.listingId.slice(0, 8), 16) % 360;
  // `address` is the full formatted line; the heading wants the street alone,
  // with the locality on the line under it — as ResultRow lays it out.
  const suffix = `, ${sale.suburb}, ${sale.state} ${sale.postcode}`;
  const street = sale.address.endsWith(suffix)
    ? sale.address.slice(0, -suffix.length)
    : sale.address;
  const inSearchedSuburb =
    Boolean(searchedSuburb) && sale.suburb.toLowerCase() === searchedSuburb!.toLowerCase();

  const specs = (
    [
      sale.bedrooms !== null ? { icon: 'bed', value: sale.bedrooms, label: 'Beds' } : null,
      sale.bathrooms !== null ? { icon: 'bath', value: sale.bathrooms, label: 'Baths' } : null,
      sale.carSpaces !== null ? { icon: 'car', value: sale.carSpaces, label: 'Car' } : null,
    ] as ({ icon: IconName; value: number; label: string } | null)[]
  ).filter((s) => s !== null);

  // The search card's yellow banner (the user, 2026-12-25), then Stitch's photo with a "Sold" pill and the price over the address.
  return (
    <article className="relative overflow-hidden rounded-xl border border-line bg-card transition hover:border-line-strong hover:shadow-card motion-reduce:transition-none">
      <Banner
        listing={{
          agencyName: sale.agencyName,
          agencyColor: sale.agencyColor ?? null,
          agents: sale.agentName ? [sale.agentName] : [],
          agentPhotoKey: sale.agentPhotoKey ?? null,
          agentPhotoUrl: sale.agentPhotoUrl ?? null,
        }}
      />

      <div className="relative aspect-[2/1] w-full overflow-hidden bg-sunken">
        {src ? (
          <Image
            src={src}
            alt={sale.address}
            fill
            sizes="(max-width: 640px) 100vw, 620px"
            className="object-cover"
          />
        ) : (
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              background: `linear-gradient(135deg, hsl(${hue} 24% 62%), hsl(${(hue + 40) % 360} 20% 42%))`,
            }}
          />
        )}

        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-line/60 bg-card px-2.5 py-1 text-[12px] font-medium text-ink shadow-card">
          <span aria-hidden className="size-2 rounded-full bg-amber-400" />
          Sold
        </span>
      </div>

      <div className="p-5">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <p className="m-0 text-[18px] font-bold text-ink">{sale.price}</p>
          <span className="text-[12px] text-ink-soft">Sold {sale.soldOn}</span>
        </div>
        <h3 className="m-0 text-[14px] font-semibold text-ink">
          {sale.historyPath ? (
            // The overlay makes the whole card the one link, as on ResultRow.
            <Link
              href={sale.historyPath}
              prefetch={false}
              className="text-ink after:absolute after:inset-0 hover:text-brand"
            >
              {street}
            </Link>
          ) : (
            street
          )}
        </h3>
        <p className="m-0 mb-3 text-[12px] text-ink-soft">
          {sale.suburb}, {sale.state} {sale.postcode}
        </p>

        {specs.length > 0 ? (
          <div className="mb-3 flex flex-wrap items-center gap-3 text-[12px] text-ink/80">
            {specs.map((s) => (
              <span key={s.icon} className="inline-flex items-center gap-1">
                <Icon name={s.icon} className="size-[15px] text-ink-soft" />
                {s.value} {s.label}
              </span>
            ))}
          </div>
        ) : null}

        {/* What the ad asked — the comparison people look at a sale for. */}
        {sale.priceDisplay ? (
          <p className="m-0 mb-3 text-[12px] text-ink-soft">Listed at {sale.priceDisplay}</p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle pt-3 text-[11px]">
          {inSearchedSuburb ? (
            <span className="font-semibold text-brand">In {sale.suburb}</span>
          ) : sale.distance ? (
            <span className="font-medium text-ink-soft">{sale.distance} away</span>
          ) : (
            <span />
          )}

          {sale.forSaleNow ? (
            // Re-listed since this sale. The link is the live ad, whose page
            // carries this same history — one house, not a sold card and a
            // for-sale card that look like two.
            <span className="rounded-full bg-brand px-3.5 py-1.5 text-[12px] font-semibold text-brand-ink">
              For sale now · View listing
            </span>
          ) : sale.historyPath ? (
            <span className="rounded-full border border-line bg-card px-3.5 py-1.5 text-[12px] font-medium text-ink">
              Property history
            </span>
          ) : (
            // Under offer: on the market, with no public page to send anyone to.
            <span className="font-medium text-ink-soft">Under offer again</span>
          )}
        </div>
      </div>
    </article>
  );
}
