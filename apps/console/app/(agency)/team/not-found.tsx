import Link from 'next/link';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';

/** ADR 0144: a workspace for someone who is not in this agency (or is the other kind). */
export default function TeamNotFound() {
  return (
    <div className={`${f.root} ${w.page}`}>
      <section className={w.card}>
        <div className={w.cardHead}>
          <div>
            <h1 className={w.cardTitle}>Not in your agency</h1>
            <p className={w.cardSub}>
              This person is not a member of your agency, was removed, or the link is wrong.
            </p>
          </div>
        </div>
        <div className={w.cardBody}>
          <Link href="/team" className={f.btnPrimary}>
            Back to Agency &amp; Team
          </Link>
        </div>
      </section>
    </div>
  );
}
