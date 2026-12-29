import { ListingsSkeleton } from '@/components/listings/stitch-skeleton';

/** The listing workspace's shape: its header, its tabs and the form beside the rail (ARCHITECTURE.md § 10): the Stitch page's own frame, so the page fills in rather than jumps. */
export default function Loading() {
  return <ListingsSkeleton shape="workspace" />;
}
