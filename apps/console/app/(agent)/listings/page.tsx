import { ListingsOverviewPage } from '@/components/listings/listings-overview';

/**
 * The agent desk's home: the Listings overview (Stitch, docs/mocks/listings/listings.html) over the listings this
 * agent is named on, with their next meetings in the rail. The table moved to /listings/all.
 */
export default function AgentListingsPage() {
  return <ListingsOverviewPage surface="agent" />;
}
