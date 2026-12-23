import { schedulingEnabled } from '@repo/core/assistant';
import { listHubApprovals } from '@repo/core/live-hub';
import { ApprovalRows } from '@/components/live-hub/approvals';
import { toApprovalItem } from '@/components/live-hub/data';
import { hubTimeZone } from '@/components/live-hub/load';
import s from '@/components/live-hub/live-hub.module.css';
import { getConsoleDb } from '@/lib/db';
import { requireConsoleAccess } from '@/lib/require-console-access';

export const dynamic = 'force-dynamic';

/** LIVE HUB → AI Approval: every card waiting for this person's click, newest first, then the ones they decided last. */
export default async function LiveHubApprovals() {
  const { actor } = await requireConsoleAccess('agency');
  const now = new Date();
  const [list, timeZone] = await Promise.all([listHubApprovals(getConsoleDb(), actor, { limit: 100, recent: 20 }, now), hubTimeZone(actor)]);
  return (
    <div className={s.content}>
      <div className={s.pageHead}>
        <div className={s.pageHeadText}>
          <h1 className={s.h1}>AI Approval</h1>
          <p className={s.sub}>Work the AI finished for you. Nothing is sent until you approve it.</p>
        </div>
        <span className={`${s.badge} ${s.toneWarn}`}>{list.total} pending</span>
      </div>
      <ApprovalRows
        items={list.rows.map(toApprovalItem)}
        now={now}
        timeZone={timeZone}
        scheduling={schedulingEnabled()}
        emptyText="Nothing is waiting for your approval."
      />
      {list.total > list.rows.length ? <p className={s.sub}>Showing the newest {list.rows.length} of {list.total}.</p> : null}
      {list.recent.length ? (
        <section aria-labelledby="approvals-recent-title" className={s.section}>
          <div className={s.sectionHead}>
            <h2 id="approvals-recent-title" className={s.sectionTitle}>Recently decided</h2>
          </div>
          <ApprovalRows items={list.recent.map(toApprovalItem)} now={now} timeZone={timeZone} scheduling={false} limit={5} emptyText="" />
        </section>
      ) : null}
    </div>
  );
}
