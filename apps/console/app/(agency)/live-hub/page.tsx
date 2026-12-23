import Link from 'next/link';
import { cookies } from 'next/headers';
import { schedulingEnabled } from '@repo/core/assistant';
import { listDashboards } from '@repo/core/dashboards';
import { HUB_PINS_COOKIE, hubWorkforce, listHubApprovals, listHubRecommendations, parseHubPins, pinnedDashboards } from '@repo/core/live-hub';
import { ApprovalRows } from '@/components/live-hub/approvals';
import { DashboardCompact } from '@/components/live-hub/dashboard-cards';
import { toApprovalItem, toRecommendationItem } from '@/components/live-hub/data';
import { hubTimeZone } from '@/components/live-hub/load';
import { RecommendationRows } from '@/components/live-hub/recommendations';
import { WorkforceCompact } from '@/components/live-hub/workforce';
import s from '@/components/live-hub/live-hub.module.css';
import { getConsoleDb } from '@/lib/db';
import { requireConsoleAccess } from '@/lib/require-console-access';

export const dynamic = 'force-dynamic';

/**
 * LIVE HUB → Home (mock docs/mocks/live-hub/home-popup-3.html): four tiles and the four sections. Every count is
 * SQL in core, narrowed by can(); a section this person may not see is empty, never invented.
 */
export default async function LiveHubHome() {
  const { actor } = await requireConsoleAccess('agency');
  const db = getConsoleDb();
  const now = new Date();
  const fallbackTz = await hubTimeZone(actor);
  const [approvals, recommendations, workforce, dashboards, jar] = await Promise.all([
    // The waiting ones first, then the ones this person decided last: three show, the rest under "Show more".
    listHubApprovals(db, actor, { limit: 20, recent: 10 }, now),
    listHubRecommendations(db, actor, { limit: 20, timeZone: fallbackTz }),
    hubWorkforce(db, actor, now),
    listDashboards(db, actor),
    cookies(),
  ]);
  const shortlist = pinnedDashboards(dashboards, parseHubPins(jar.get(HUB_PINS_COOKIE)?.value));
  const timeZone = workforce?.timeZone ?? fallbackTz;
  const agents = workforce?.agents ?? [];
  const active = agents.filter((a) => a.status !== 'paused').length;
  const completedToday = agents.reduce((n, a) => n + a.completed, 0);

  const tiles = [
    { label: 'Awaiting Approval', value: String(approvals.total), of: null, icon: 'pending_actions', tone: s.toneWarn, href: '/live-hub/approvals' },
    { label: 'AI Recommendations', value: String(recommendations.total), of: null, icon: 'auto_awesome', tone: s.toneBlue, href: '/live-hub/recommendations' },
    { label: 'Active Agents', value: workforce ? String(active) : '—', of: workforce ? `/ ${agents.length}` : null, icon: 'smart_toy', tone: s.toneOk, href: '/live-hub/workforce' },
    { label: 'Completed Today', value: workforce ? String(completedToday) : '—', of: null, icon: 'task_alt', tone: s.toneQuiet, href: '/live-hub/schedule' },
  ];

  return (
    <div className={s.content}>
      <section aria-label="Operations overview" className={s.tiles}>
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className={s.tile}>
            <div className={s.tileText}>
              <span className={s.tileLabel}>{t.label}</span>
              <span className={s.tileValue}>
                {t.value} {t.of ? <span className={s.tileOf}>{t.of}</span> : null}
              </span>
            </div>
            <span className={`${s.tileIcon} ${t.tone}`}>
              <span className={`${s.i} ${s.i18}`} aria-hidden="true">{t.icon}</span>
            </span>
          </Link>
        ))}
      </section>

      <div className={s.split}>
        <div className={`${s.col} ${s.colWide}`}>
          <section aria-labelledby="section-approval-title" className={s.section}>
            <div className={s.sectionHead}>
              <h2 id="section-approval-title" className={s.sectionTitle}>1. Completed by AI · Awaiting approval</h2>
              <div className={s.headRight}>
                <span className={`${s.badge} ${s.toneWarn}`}>{approvals.total} pending</span>
                <Link href="/live-hub/approvals" className={s.link}>
                  <span>View All</span>
                  <span className={`${s.i} ${s.i15}`} aria-hidden="true">arrow_forward</span>
                </Link>
              </div>
            </div>
            <ApprovalRows
              items={[...approvals.rows, ...approvals.recent].map(toApprovalItem)}
              now={now}
              timeZone={timeZone}
              scheduling={schedulingEnabled()}
              limit={3}
              emptyText="Nothing is waiting for your approval, and nothing was decided yet."
            />
          </section>

          <section aria-labelledby="section-recommendations-title" className={s.section}>
            <div className={s.sectionHead}>
              <h2 id="section-recommendations-title" className={s.sectionTitle}>2. AI Recommendations</h2>
              <span className={`${s.badge} ${s.toneBlue}`}>{recommendations.total} new</span>
            </div>
            <RecommendationRows
              items={recommendations.rows.map(toRecommendationItem)}
              now={now}
              timeZone={timeZone}
              limit={4}
              emptyText="No recommendations right now. The assistant looks again every hour."
            />
          </section>
        </div>

        <div className={`${s.col} ${s.colNarrow}`}>
          <section aria-labelledby="section-custom-dashboard-title" className={s.section}>
            <div className={s.sectionHead}>
              <h2 id="section-custom-dashboard-title" className={s.sectionTitle}>3. Custom Dashboard</h2>
              <Link href="/live-hub/dashboards" className={s.link}>
                <span>All</span>
                <span className={`${s.i} ${s.i15}`} aria-hidden="true">arrow_forward</span>
              </Link>
            </div>
            <DashboardCompact rows={shortlist.rows} emptyText="No dashboards yet. Build one in Projects." />
          </section>

          <section aria-labelledby="section-workforce-title" className={s.section}>
            <div className={s.sectionHead}>
              <h2 id="section-workforce-title" className={s.sectionTitle}>4. Your AI Workforce</h2>
              <Link href="/live-hub/workforce" className={s.link}>
                <span>All</span>
                <span className={`${s.i} ${s.i15}`} aria-hidden="true">arrow_forward</span>
              </Link>
            </div>
            {workforce ? (
              <WorkforceCompact agents={agents} timeZone={timeZone} mayPause={workforce.mayPause} />
            ) : (
              <div className={s.panel}>
                <p className={s.empty}>Your role does not show the agency&apos;s automatic work.</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
