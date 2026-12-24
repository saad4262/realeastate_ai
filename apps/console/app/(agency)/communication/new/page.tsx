import { ComposePage } from '@/components/inbox/compose-page';
import lb from '@/components/leads-board/leads.module.css';

/** Communication Centre → New email (ADR 0035 §1, moved here by ADR 0135). */
export default function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <div className={lb.page}>
      <ComposePage surface="agency" searchParams={searchParams} />
    </div>
  );
}
