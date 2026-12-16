import { redirect } from 'next/navigation';

/** Favourites is a tab of Property Hub now (2026-12-16). The address stays for old links and sign-in returns. */
// Dynamic on purpose, as app/alerts/page.tsx explains.
export const dynamic = 'force-dynamic';

export default async function ShortlistPage({ searchParams }: { searchParams: Promise<{ sort?: string }> }) {
  const { sort } = await searchParams;
  redirect(sort ? `/account/hub?sort=${encodeURIComponent(sort)}` : '/account/hub');
}
