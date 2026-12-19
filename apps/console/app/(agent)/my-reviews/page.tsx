import { consoleReviews } from '@repo/core/site-reviews';
import contactStyles from '@/components/contacts/contacts.module.css';
import { ReviewsScreen } from '@/components/reviews/reviews-screen';
import { ReviewList } from '@/components/site-reviews/review-list';
import { getConsoleDb } from '@/lib/db';
import { requireConsoleAccess } from '@/lib/require-console-access';

/** Reviews of this agent on this site (ADR 0126), to read and reply; then the agency's Google reviews (ADR 0028). */
export default async function Page() {
  const session = await requireConsoleAccess('agent');
  const reviews = await consoleReviews(getConsoleDb(), session.actor, { mine: true });
  return (
    <div className={contactStyles.wrap}>
      <div className={contactStyles.headText}>
        <h1 className={contactStyles.title}>Your reviews</h1>
        <p className={contactStyles.sub}>What buyers wrote about you on this site. You can reply under a review; you cannot hide or edit one.</p>
      </div>
      <ReviewList reviews={reviews} mode="agency" />
      <ReviewsScreen surface="agent" />
    </div>
  );
}
