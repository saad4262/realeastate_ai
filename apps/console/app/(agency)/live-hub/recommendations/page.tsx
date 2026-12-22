import { listHubRecommendations } from '@repo/core/live-hub';
import { toRecommendationItem } from '@/components/live-hub/data';
import { hubTimeZone } from '@/components/live-hub/load';
import { RecommendationRows } from '@/components/live-hub/recommendations';
import s from '@/components/live-hub/live-hub.module.css';
import { getConsoleDb } from '@/lib/db';
import { requireConsoleAccess } from '@/lib/require-console-access';

export const dynamic = 'force-dynamic';

/** LIVE HUB → AI Recommendation: the person's open opportunities, high priority first. */
export default async function LiveHubRecommendations() {
  const { actor } = await requireConsoleAccess('agency');
  const now = new Date();
  const [list, timeZone] = await Promise.all([listHubRecommendations(getConsoleDb(), actor, { limit: 50 }), hubTimeZone(actor)]);
  return (
    <div className={s.content}>
      <div className={s.pageHead}>
        <div className={s.pageHeadText}>
          <h1 className={s.h1}>AI Recommendation</h1>
          <p className={s.sub}>What the assistant noticed in your contacts, emails and sales. Nothing is sent for you.</p>
        </div>
        <span className={`${s.badge} ${s.toneBlue}`}>{list.total} new</span>
      </div>
      <RecommendationRows
        items={list.rows.map(toRecommendationItem)}
        now={now}
        timeZone={timeZone}
        emptyText="No recommendations right now. The assistant looks again every hour."
      />
      {list.total > list.rows.length ? <p className={s.sub}>Showing {list.rows.length} of {list.total}.</p> : null}
    </div>
  );
}
