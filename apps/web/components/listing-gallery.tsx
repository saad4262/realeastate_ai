'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PublicListingSummary } from '@repo/core/listings';
import { SlideMedia, slidesOf, type Slide } from './photo-slides';
import { Icon } from './icons';

type GalleryListing = Pick<PublicListingSummary, 'id' | 'mainPhotoKey' | 'address' | 'suburb'>;

/**
 * The listing page's photos (2026-12-21, the Lovable design): the first large, three small tiles (the floorplan and
 * the site plan first when there are, ADR 0149), and "+N" on the last. Any of them opens the full-screen viewer at that photo. With no
 * photos it shows the drawn placeholders, so the viewer still has something to move through.
 */
export function ListingGallery({
  listing,
  photos,
  floorplanHref,
  sitePlan = null,
  alt,
}: {
  listing: GalleryListing;
  photos: { key: string; caption: string | null }[];
  /** Where the amber Floorplan tile goes, when the listing has one. */
  floorplanHref: string | null;
  /** The Site plan tile and its viewer slide (the drawn lot, ADR 0149), when the address can have one. */
  sitePlan?: { tile: ReactNode; slide: ReactNode } | null;
  /** The hero's alt when its photo has no caption. */
  alt: string;
}) {
  const slides = slidesOf(photos);
  const [open, setOpen] = useState<number | null>(null);
  const tiles = (floorplanHref ? 1 : 0) + (sitePlan ? 1 : 0);
  const thumbs = slides.slice(1, 4 - tiles);
  const more = slides.length - 1 - thumbs.length;

  return (
    <div className="flex flex-col bg-sunken">
      <button type="button" onClick={() => setOpen(0)} aria-label={`Open the photos, 1 of ${slides.length}`} className="block w-full cursor-zoom-in border-0 p-0">
        <SlideMedia
          listing={listing}
          slide={slides[0]!}
          alt={slides[0]!.caption ?? alt}
          sizes="(max-width: 768px) 100vw, 620px"
          priority
          className="h-[260px] w-full"
        />
      </button>
      {/* As many columns as tiles, so fewer than three never leaves an empty cell. */}
      <div
        className="grid gap-0.5 border-t border-card bg-card"
        style={{ gridTemplateColumns: `repeat(${thumbs.length + tiles}, minmax(0, 1fr))` }}
      >
        {floorplanHref ? (
          <a href={floorplanHref} className="flex h-[88px] flex-col items-center justify-center bg-notice-soft text-notice">
            <Icon name="floorplan" className="size-6" />
            <span className="mt-0.5 text-[10px] font-medium">Floorplan</span>
          </a>
        ) : null}
        {sitePlan ? (
          <button type="button" onClick={() => setOpen(slides.length)} aria-label="Open the site plan" className="block cursor-zoom-in border-0 p-0">
            {sitePlan.tile}
          </button>
        ) : null}
        {thumbs.map((slide, i) => (
          <button
            key={slide.key ?? `none-${i}`}
            type="button"
            onClick={() => setOpen(i + 1)}
            aria-label={`Open photo ${i + 2} of ${slides.length}`}
            className="block cursor-zoom-in border-0 p-0"
          >
            <SlideMedia listing={listing} slide={slide} alt="" sizes="210px" className="h-[88px] w-full">
              {i === thumbs.length - 1 && more > 0 ? (
                <div className="absolute inset-0 flex items-center justify-center bg-black/55">
                  <span className="text-[16px] font-bold text-white">+{more}</span>
                </div>
              ) : null}
            </SlideMedia>
          </button>
        ))}
      </div>
      {open !== null ? <Viewer listing={listing} slides={slides} sitePlan={sitePlan?.slide} start={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

/** Full screen, one photo at a time (the site plan last): the arrows (on screen or the keyboard) move round, Esc or ✕ closes. */
function Viewer({ listing, slides, sitePlan, start, onClose }: { listing: GalleryListing; slides: Slide[]; sitePlan?: ReactNode; start: number; onClose: () => void }) {
  const [at, setAt] = useState(start);
  const closeRef = useRef<HTMLButtonElement>(null);
  const n = slides.length + (sitePlan ? 1 : 0);
  const step = (d: number) => setAt((i) => (i + d + n) % n);
  const slide = slides[at];

  useEffect(() => {
    closeRef.current?.focus();
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') setAt((i) => (i + 1) % n);
      else if (e.key === 'ArrowLeft') setAt((i) => (i - 1 + n) % n);
    };
    document.addEventListener('keydown', keys);
    return () => {
      document.body.style.overflow = scroll;
      document.removeEventListener('keydown', keys);
    };
  }, [n, onClose]);

  const arrow = 'absolute top-1/2 z-10 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full border-0 bg-white/10 text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white';

  return (
    <div role="dialog" aria-modal="true" aria-label={`Photos of ${listing.address}`} className="fixed inset-0 z-[80] flex flex-col bg-[#1f2430] text-white">
      <div className="flex items-center justify-between px-5 py-3">
        <span className="text-body-sm" aria-live="polite">
          {at + 1} / {n}
        </span>
        <button ref={closeRef} type="button" onClick={onClose} aria-label="Close photos" className="grid size-10 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-white hover:bg-white/10">
          <Icon name="close" className="size-6" />
        </button>
      </div>
      <div className="relative flex flex-1 items-center justify-center px-16 pb-10">
        {n > 1 ? (
          <button type="button" aria-label="Previous photo" onClick={() => step(-1)} className={`${arrow} left-4`}>
            <Icon name="chevronLeft" className="size-6" />
          </button>
        ) : null}
        {slide ? (
          <SlideMedia
            key={at}
            listing={listing}
            slide={slide}
            fit="contain"
            alt={slide.caption ?? `Photo ${at + 1} of ${n}, ${listing.address}`}
            sizes="90vw"
            className="aspect-[4/3] max-h-full w-[min(100%,calc((100vh-9rem)*4/3))]"
          >
            {slide.caption ? (
              <span className="absolute bottom-3 left-3 rounded-sm bg-black/60 px-2 py-1 text-body-sm text-white">{slide.caption}</span>
            ) : null}
          </SlideMedia>
        ) : (
          <div className="relative aspect-square w-[min(100%,calc(100vh-9rem))] rounded-lg bg-card p-3">
            {sitePlan}
            <span className="absolute bottom-3 left-3 rounded-sm bg-black/60 px-2 py-1 text-body-sm text-white">Site plan</span>
          </div>
        )}
        {n > 1 ? (
          <button type="button" aria-label="Next photo" onClick={() => step(1)} className={`${arrow} right-4`}>
            <Icon name="chevronRight" className="size-6" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
