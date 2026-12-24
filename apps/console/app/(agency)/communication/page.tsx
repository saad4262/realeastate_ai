import { CommunicationCentrePage } from '@/components/comms/centre-page';

/** The Communication Centre (ADR 0135): every channel's conversations in one place, answered from here. Shared by both consoles. */
export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <CommunicationCentrePage surface="agency" searchParams={searchParams} />;
}
