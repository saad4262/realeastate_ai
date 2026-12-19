import { consoleReviews } from '@repo/core/site-reviews';
import contactStyles from '@/components/contacts/contacts.module.css';
import { ReviewList } from '@/components/site-reviews/review-list';
import { getConsoleDb } from '@/lib/db';
import { requireConsoleAccess } from '@/lib/require-console-access';

/** Reviews of the agency and its agents on this site (ADR 0128): read them, and reply under them. */
export default async function Page() {
  const session = await requireConsoleAccess('agency');
  const reviews = await consoleReviews(getConsoleDb(), session.actor);
  return (
    <div className={contactStyles.wrap}>
      <div className={contactStyles.headText}>
        <h1 className={contactStyles.title}>Reviews</h1>
        <p className={contactStyles.sub}>
          What buyers wrote about your agency and your agents on this site, newest first. You can reply under a review; you
          cannot hide, edit or delete one. Only the platform can hide a review that breaks the rules, and it says why.
        </p>
      </div>
      <ReviewList reviews={reviews} mode="agency" />
    </div>
  );
}
