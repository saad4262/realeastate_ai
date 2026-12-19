import { adminReviews } from '@repo/core/site-reviews';
import styles from '@/components/admin/admin.module.css';
import { ReviewList } from '@/components/site-reviews/review-list';
import { getConsoleDb } from '@/lib/db';
import { recordPlatformView, requirePlatformAdmin } from '@/lib/require-platform-admin';

/** Reviews across the platform, reported ones first (ADR 0126). Hiding one needs a reason; the agency's audit log shows it. */
export default async function ReviewModerationPage() {
  const { admin } = await requirePlatformAdmin();
  await recordPlatformView(admin, 'review-moderation');
  const reviews = await adminReviews(getConsoleDb(), admin);
  return (
    <div className={styles.wrap}>
      <div className={styles.headText}>
        <h1 className={styles.title}>Reviews</h1>
        <p className={styles.sub}>Reported reviews first. An agency can never hide a review; you can, with a reason it will see.</p>
      </div>
      <ReviewList reviews={reviews} mode="admin" />
    </div>
  );
}
