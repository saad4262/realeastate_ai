import { requirePlatformAdmin } from '@/lib/require-platform-admin';
import os from './os.module.css';

/** A design sidebar page the platform keeps no data for yet (ADR 0146): its heading, and "No data yet". */
export async function NoDataPage({ group, title, lede }: { group: string; title: string; lede: string }) {
  await requirePlatformAdmin();
  return (
    <div className={os.page}>
      <div className={os.pageHead}>
        <div>
          <div className={os.headCrumbs}>
            <span>LocalAgentHub Admin</span>
            <span aria-hidden>/</span>
            <span>{group}</span>
            <span aria-hidden>/</span>
            <span className={os.crumbHere}>{title}</span>
          </div>
          <h1 className={os.h1}>{title}</h1>
          <p className={os.lede}>{lede}</p>
        </div>
      </div>
      <section className={os.card}>
        <p className={os.empty}>No data yet.</p>
      </section>
    </div>
  );
}
