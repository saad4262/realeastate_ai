import { PageSkeleton } from '@/components/page-skeleton';

/** The Automation Agent's page while the database answers. */
export default function Loading() {
  return <PageSkeleton rows={4} />;
}
