'use client';

import { usePathname } from 'next/navigation';
import { PageHead } from '../../../../components/page-head';

/** Property Hub's tabs (ADR 0126), in the reference's order. Each is its own address, so Back and a refresh keep it. */
export const HUB_TABS = [
  { href: '/account/hub', label: 'Saved Property' },
  { href: '/account/hub/inspections', label: 'Inspections' },
  { href: '/account/hub/auctions', label: 'Auctions' },
  { href: '/account/hub/watchlist', label: 'Watchlist' },
  { href: '/account/hub/searches', label: 'Saved Search' },
  { href: '/account/hub/enquiries', label: 'Enquiry' },
  { href: '/account/hub/activity', label: 'Activity' },
] as const;

export function HubTabs() {
  const path = usePathname();
  return <PageHead title="Property Hub" tabs={HUB_TABS.map((t) => ({ ...t, active: path === t.href }))} />;
}
