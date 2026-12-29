import { ListingsSkeleton } from '@/components/listings/stitch-skeleton';

/** Add Listing's shape: the form and its rail (ARCHITECTURE.md § 10): the Stitch page's own frame, so the page fills in rather than jumps. */
export default function Loading() {
  return <ListingsSkeleton shape="form" />;
}
