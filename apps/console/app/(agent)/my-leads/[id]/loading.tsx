import { PageSkeleton } from '@/components/page-skeleton';

/** The workspace reads the contact and its tab: a header, the stat strip, the tab body. */
export default function Loading() {
  return <PageSkeleton rows={2} />;
}
