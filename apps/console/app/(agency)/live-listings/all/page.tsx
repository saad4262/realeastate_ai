import { AllListingsPage } from '@/components/listings/all-listings';

/**
 * The agency book (Stitch All Listings): every listing, drafts included, paged and filtered through the URL. Drafts
 * are private until published; agents' listings wait under Awaiting approval.
 */
export default async function AgencyAllListingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <AllListingsPage surface="agency" searchParams={await searchParams} />;
}
