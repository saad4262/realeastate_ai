import type { Rating, ReviewTarget } from '@repo/core/site-reviews';
import { publicReviews } from '@repo/core/site-reviews';
import { getWebDb } from '../lib/db';
import { ReportReview, ReviewForm } from './site-reviews-client';
import { Stars } from './stars';

/**
 * Reviews on an agent's or agency's page (ADR 0126): the SQL average, then the reviews with the agency's reply under
 * each, then the form. Read fresh (a review is seen by its author straight after writing it).
 */
export async function ReviewsSection({ target, name, rating, id = 'reviews', first = false }: { target: ReviewTarget; name: string; rating: Rating | undefined; id?: string; /** At the top of its own card: no rule above it. */ first?: boolean }) {
  let reviews: Awaited<ReturnType<typeof publicReviews>> = [];
  try {
    reviews = await publicReviews(getWebDb(), target, 20);
  } catch {
    // The page stands without its reviews rather than failing.
  }
  return (
    <section id={id} className={`scroll-mt-[calc(var(--frame-bar)+1.5rem)] ${first ? '' : 'border-t border-line pt-4'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-[15px] font-bold text-ink">Reviews</h2>
        <Stars rating={rating} size="md" />
      </div>
      {reviews.length ? (
        <ul className="m-0 mt-3 grid list-none gap-3 p-0">
          {reviews.map((r) => (
            <li key={r.id} data-testid="public-review" className="rounded-xl border border-line bg-card p-4 shadow-card">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-body-sm">
                  <span aria-label={`${r.stars} out of 5 stars`} className="tracking-wide text-[#F59E0B]">
                    {'★'.repeat(r.stars)}
                    <span className="text-line-strong">{'★'.repeat(5 - r.stars)}</span>
                  </span>{' '}
                  <span className="font-semibold text-ink">{r.author}</span>
                  {r.agentName ? <span className="text-ink-soft"> · about {r.agentName}</span> : null}
                </span>
                <span className="text-label-sm text-ink-faint">
                  {r.createdAt.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Australia/Sydney' })}
                </span>
              </div>
              {r.comment ? <p className="m-0 mt-2 whitespace-pre-wrap text-body-md text-ink">{r.comment}</p> : null}
              {r.reply ? (
                <div className="mt-3 rounded-md border-l-[3px] border-line-strong bg-sunken px-3 py-2">
                  <p className="m-0 text-label-sm font-semibold text-ink">Reply from the agency</p>
                  <p className="m-0 mt-1 whitespace-pre-wrap text-body-sm text-ink-soft">{r.reply}</p>
                </div>
              ) : null}
              <div className="mt-2 text-right">
                <ReportReview reviewId={r.id} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-body-sm text-ink-soft">No reviews yet.</p>
      )}
      <div className="mt-4">
        <ReviewForm target={target} name={name} />
      </div>
    </section>
  );
}
