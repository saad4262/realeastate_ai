import { ListingsOverviewPage } from '@/components/listings/listings-overview';

/**
 * The agency's Listings overview (Stitch, docs/mocks/listings/listings.html): KPIs, the busiest campaigns, this
 * weekend's open homes and the latest offers, all counted by core in one statement. The book is at /live-listings/all.
 */
export default function AgencyListingsPage() {
  return <ListingsOverviewPage surface="agency" />;
}
