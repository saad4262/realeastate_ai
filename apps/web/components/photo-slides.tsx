import type { ReactNode } from 'react';
import type { PublicListingSummary } from '@repo/core/listings';
import { ListingMedia } from './listing-card';
import { Icon, type IconName } from './icons';

export type Slide = { key: string | null; caption: string | null; placeholder?: { icon: IconName; label: string } };

/**
 * A listing with no photos still gets slides to move through (the user, 2026-12-21, as the Lovable design does):
 * the drawn house, then two drawn rooms. Drawings, never stock photos: a picture of another house in an ad is a
 * false picture of the property (see NoPhoto in listing-card.tsx).
 */
const PLACEHOLDERS: Slide[] = [
  { key: null, caption: null },
  { key: null, caption: null, placeholder: { icon: 'sofa', label: 'Living & dining' } },
  { key: null, caption: null, placeholder: { icon: 'outdoor', label: 'Outdoor' } },
];

/** The listing's photos in order, or the placeholders when it has none. */
export function slidesOf(photos: { key: string; caption: string | null }[]): Slide[] {
  return photos.length ? photos.map((p) => ({ key: p.key, caption: p.caption })) : PLACEHOLDERS;
}

/** One slide: a photo through ListingMedia (the drawn house when its key is null), or a drawn room. */
export function SlideMedia({
  listing,
  slide,
  className,
  alt,
  sizes,
  fit,
  priority,
  children,
}: {
  listing: Pick<PublicListingSummary, 'id' | 'mainPhotoKey' | 'address' | 'suburb'>;
  slide: Slide;
  className: string;
  alt?: string;
  sizes?: string;
  fit?: 'cover' | 'contain';
  priority?: boolean;
  children?: ReactNode;
}) {
  if (!slide.placeholder) {
    return (
      <ListingMedia listing={listing} photoKey={slide.key} className={className} alt={alt} sizes={sizes} fit={fit} priority={priority}>
        {children}
      </ListingMedia>
    );
  }
  return (
    <div className={`@container relative shrink-0 overflow-hidden ${className}`}>
      <div aria-hidden className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-sunken text-line-strong">
        <Icon name={slide.placeholder.icon} className="h-[30%] max-h-32 w-auto" />
        <span className="hidden text-label-sm uppercase text-ink-faint @[8rem]:block">{slide.placeholder.label}</span>
      </div>
      {children}
    </div>
  );
}
