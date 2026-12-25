import { HubSchedulePage, type SP } from '@/components/live-hub/pages';

export const dynamic = 'force-dynamic';

export default function Page({ searchParams }: { searchParams: SP }) {
  return <HubSchedulePage surface="agency" searchParams={searchParams} />;
}
