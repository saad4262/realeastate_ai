import { Suspense } from 'react';
import Image from 'next/image';
import { AD_SLOTS, type PublicSiteAd } from '@repo/core/site-ads';
import { cachedSiteAds } from '../lib/cached';

/**
 * The three ad slots beside /search and /sold results (ADR 0147): the admin's live ad, or the "AD n" placeholder.
 * Streamed, so the ads read never holds up the results; the placeholders stand in meanwhile.
 */
export function AdSlots() {
  return (
    <aside
      aria-label="Advertisements"
      className="grid gap-md pt-lg xl:sticky xl:top-lg xl:col-span-4"
    >
      <Suspense fallback={<Slots ads={[]} />}>
        <LiveSlots />
      </Suspense>
    </aside>
  );
}

async function LiveSlots() {
  return <Slots ads={await cachedSiteAds()} />;
}

function Slots({ ads }: { ads: PublicSiteAd[] }) {
  return AD_SLOTS.map((n) => {
    const ad = ads.find((a) => a.slot === n);
    return ad ? (
      <a
        key={n}
        data-ad-slot={n}
        href={ad.href}
        target="_blank"
        rel="sponsored noopener noreferrer"
        className="relative block aspect-[5/2] overflow-hidden rounded-md border border-line-subtle bg-card"
      >
        <Image
          src={ad.imageUrl}
          alt={ad.alt || `Advertisement ${n}`}
          fill
          sizes="(min-width: 1280px) 33vw, 100vw"
          className="object-cover"
        />
      </a>
    ) : (
      <div
        key={n}
        data-ad-slot={n}
        className="grid h-24 place-items-center rounded-md border border-line-subtle bg-card text-label-md font-semibold text-ink-soft"
      >
        AD {n}
      </div>
    );
  });
}
