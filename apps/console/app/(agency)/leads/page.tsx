import { LeadsBoardPage } from '@/components/leads-board/board-page';

/**
 * The leads board (ADR 0134): every enquiry, inspection, appraisal, offer, auction lead, email, text, missed call,
 * meeting and social message this person may see, in one table. The body is shared by both consoles.
 */
export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <LeadsBoardPage surface="agency" searchParams={searchParams} />;
}
