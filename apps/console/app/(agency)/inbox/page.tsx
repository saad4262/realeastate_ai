import { toCentre } from '@/lib/to-centre';

/** Moved into Communication Centre (ADR 0135). */
export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return toCentre('agency', 'inbox', searchParams);
}
