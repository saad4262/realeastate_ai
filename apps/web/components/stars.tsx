import type { Rating } from '@repo/core/site-reviews';

/**
 * "★ 4.6 (12 reviews)" from this site's reviews (ADR 0128): an SQL average, shown only when there is one.
 * No reviews yet says nothing rather than a zero that reads as a bad score.
 */
export function Stars({ rating, size = 'sm' }: { rating: Rating | undefined; size?: 'sm' | 'md' }) {
  if (!rating || !rating.count) return null;
  return (
    <span className={`inline-flex items-center gap-1 ${size === 'md' ? 'text-body-sm' : 'text-label-sm'}`} data-testid="stars">
      <span aria-hidden className="font-bold text-[#F59E0B]">★</span>
      <span className="font-bold text-ink">{rating.stars.toFixed(1)}</span>
      <span className="text-ink-soft">
        ({rating.count} {rating.count === 1 ? 'review' : 'reviews'})
      </span>
      <span className="sr-only">{`${rating.stars.toFixed(1)} out of 5`}</span>
    </span>
  );
}
