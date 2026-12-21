'use client';

import { useRef, type ReactNode } from 'react';
import type { PublicListingSummary } from '@repo/core/listings';
import { SlideMedia, slidesOf } from './photo-slides';
import { Icon } from './icons';

/**
 * A results card's photos, one at a time, moved by the arrows (2026-12-21, the Lovable design).
 *
 * The track sits under the card's link overlay, so a click on a photo still opens the listing; only the arrows
 * are above it. A listing with no photos moves through drawn placeholders (photo-slides.tsx), so the arrows are
 * always there; one photo has nothing to move and no arrows.
 */
export function PhotoCarousel({
  listing,
  className,
  children,
}: {
  listing: Pick<PublicListingSummary, 'id' | 'mainPhotoKey' | 'photoKeys' | 'address' | 'suburb'>;
  className: string;
  children?: ReactNode;
}) {
  const track = useRef<HTMLDivElement>(null);
  const slides = slidesOf(listing.photoKeys.map((key) => ({ key, caption: null })));

  function step(dir: 1 | -1) {
    const el = track.current;
    if (!el) return;
    // Past either end goes round to the other.
    const last = el.scrollWidth - el.clientWidth;
    const next = el.scrollLeft + dir * el.clientWidth;
    el.scrollTo({ left: next > last + 1 ? 0 : next < -1 ? last : next, behavior: 'smooth' });
  }

  const arrow = 'absolute top-1/2 z-10 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full border-0 bg-card/90 text-ink shadow-card hover:bg-card focus-visible:outline-2 focus-visible:outline-brand';

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div ref={track} className="absolute inset-0 flex overflow-hidden">
        {slides.map((slide, i) => (
          <SlideMedia
            key={slide.key ?? `none-${i}`}
            listing={listing}
            slide={slide}
            className="h-full w-full"
            alt={slides.length > 1 ? `Photo ${i + 1} of ${slides.length}, ${listing.address}` : listing.address}
            sizes="(max-width: 1280px) 100vw, 800px"
          />
        ))}
      </div>
      {slides.length > 1 ? (
        <>
          <button type="button" aria-label="Previous photo" className={`${arrow} left-3`} onClick={() => step(-1)}>
            <Icon name="chevronLeft" className="size-5" />
          </button>
          <button type="button" aria-label="Next photo" className={`${arrow} right-3`} onClick={() => step(1)}>
            <Icon name="chevronRight" className="size-5" />
          </button>
        </>
      ) : null}
      {children}
    </div>
  );
}
