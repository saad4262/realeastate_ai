import { LeadWorkspacePage } from '@/components/leads-board/workspace';

/** The lead workspace (ADR 0134): one contact's record, a page per tab with Back and Next — not a popup. */
export default function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; tab?: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <LeadWorkspacePage surface="agency" params={params} searchParams={searchParams} />;
}
