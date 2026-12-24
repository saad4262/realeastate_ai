import { CommunicationCentrePage } from '@/components/comms/centre-page';

/** The Communication Centre (ADR 0135) on an agent's console: their email and texts in one place, answered from here. */
export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <CommunicationCentrePage surface="agent" searchParams={searchParams} />;
}
