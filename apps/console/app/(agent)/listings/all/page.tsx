import { AllListingsPage } from '@/components/listings/all-listings';

/** All of the agent's own listings (Stitch All Listings): searchable, filterable, every action the table had. */
export default async function AgentAllListingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <AllListingsPage surface="agent" searchParams={await searchParams} />;
}
