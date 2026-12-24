import { PageSkeleton } from '@/components/page-skeleton';

/** The Communication Centre's shape: a title, the four cards, then the hub. This route reads the database. */
export default function Loading() {
  return <PageSkeleton rows={1} />;
}
