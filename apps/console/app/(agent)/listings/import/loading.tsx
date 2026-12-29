import { ListingsSkeleton } from '@/components/listings/stitch-skeleton';

/** The import page's shape (ARCHITECTURE.md § 10): the Stitch page's own frame, so the page fills in rather than jumps. */
export default function Loading() {
  return <ListingsSkeleton shape="import" />;
}
