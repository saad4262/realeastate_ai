import { SkeletonBar } from '@/components/page-skeleton';
import styles from '@/components/contacts/contacts.module.css';

/**
 * The shape of a page that is a title, a line under it and one card of rows (Reviews, Audit log, Agency profile, Ad
 * audiences), from those pages' own classes (ARCHITECTURE.md § 10), so the skeleton is not another page's shape.
 */
export function TitledCardSkeleton({ rows }: { rows: number }) {
  return (
    <div className={styles.wrap} aria-busy="true">
      <span className="sr-only">Loading</span>
      <div className={styles.headText}>
        <SkeletonBar height="1.5rem" width="12rem" />
        <SkeletonBar height="0.875rem" width="min(36rem, 90%)" />
      </div>
      <div className={styles.card} style={{ padding: '1rem', display: 'grid', gap: '0.75rem' }}>
        {Array.from({ length: rows }, (_, i) => (
          <SkeletonBar key={i} height="0.875rem" width={i % 2 ? '70%' : '90%'} />
        ))}
      </div>
    </div>
  );
}
