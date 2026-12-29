import { ListingsSkeleton } from '@/components/listings/stitch-skeleton';

/** All Listings' shape: the tabs, the filters and the table (ARCHITECTURE.md § 10): the Stitch page's own frame, so the page fills in rather than jumps. */
export default function Loading() {
  return <ListingsSkeleton shape="book" />;
}
