import Link from 'next/link';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { schedulingEnabled } from '@repo/core/assistant';
import { listDashboards } from '@repo/core/dashboards';
import { HUB_PINS_COOKIE, hubEvents, hubWorkforce, isHubAgentKey, listHubApprovals, listHubRecommendations, parseHubPins, pinnedDashboards } from '@repo/core/live-hub';
import { getConsoleDb } from '@/lib/db';
import { requireConsoleAccess } from '@/lib/require-console-access';
import { ApprovalRows } from './approvals';
import { DashboardCompact } from './dashboard-cards';
import { DashboardsPage } from './dashboards';
import { toApprovalItem, toRecommendationItem } from './data';
import { hubFontVars } from './fonts';
import { ymd } from './format';
import { AUDIENCE_SHORT, hubTimeZone } from './load';
import { hubHref, type HubSurface } from './paths';
import { RecommendationRows } from './recommendations';
import { ScheduleView, type ScheduleMode } from './schedule';
import { HubSurfaceProvider } from './surface';
import { HubTabs } from './tabs';
import { HubToastProvider } from './toast';
import { WorkforceCompact, WorkforcePage } from './workforce';
import s from './live-hub.module.css';

/**
 * LIVE HUB's pages (ADR 0130), one body for both consoles: the route files under (agency)/live-hub and
 * (agent)/my-live-hub only pass their surface. Every count is core's SQL, narrowed by can() — an agent sees their own.
 */

export type SP = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

/** The design's own type and tokens, its tab bar, one toast. */
export async function HubLayout({ surface, children }: { surface: HubSurface; children: ReactNode }) {
  await requireConsoleAccess(surface);
  return (
    <div data-full-bleed className={`${s.hub} ${hubFontVars}`}>
      <HubSurfaceProvider surface={surface}>
        <HubToastProvider>
          <HubTabs />
          {children}
        </HubToastProvider>
      </HubSurfaceProvider>
    </div>
  );
}

const NO_WORK = "Your role does not show the agency's automatic work.";

/**
 * Home (mock docs/mocks/live-hub/home-popup-3.html): four tiles and the four sections. A section this person may not
 * see is empty, never invented.
 */
export async function HubHomePage({ surface }: { surface: HubSurface }) {
  const { actor } = await requireConsoleAccess(surface);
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
  const at = (path: string) => hubHref(surface, path);

  const tiles = [
    { label: 'Awaiting Approval', value: String(approvals.total), of: null, icon: 'pending_actions', tone: s.toneWarn, href: at('/live-hub/approvals') },
    { label: 'AI Recommendations', value: String(recommendations.total), of: null, icon: 'auto_awesome', tone: s.toneBlue, href: at('/live-hub/recommendations') },
    { label: 'Active Agents', value: workforce ? String(active) : '—', of: workforce ? `/ ${agents.length}` : null, icon: 'smart_toy', tone: s.toneOk, href: at('/live-hub/workforce') },
    { label: 'Completed Today', value: workforce ? String(completedToday) : '—', of: null, icon: 'task_alt', tone: s.toneQuiet, href: at('/live-hub/schedule') },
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
                <Link href={at('/live-hub/approvals')} className={s.link}>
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
              items={recommendations.rows.map((o) => toRecommendationItem(o, surface))}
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
              <Link href={at('/live-hub/dashboards')} className={s.link}>
                <span>All</span>
                <span className={`${s.i} ${s.i15}`} aria-hidden="true">arrow_forward</span>
              </Link>
            </div>
            <DashboardCompact rows={shortlist.rows} surface={surface} emptyText="No dashboards yet. Build one in Projects." />
          </section>

          <section aria-labelledby="section-workforce-title" className={s.section}>
            <div className={s.sectionHead}>
              <h2 id="section-workforce-title" className={s.sectionTitle}>4. Your AI Workforce</h2>
              <Link href={at('/live-hub/workforce')} className={s.link}>
                <span>All</span>
                <span className={`${s.i} ${s.i15}`} aria-hidden="true">arrow_forward</span>
              </Link>
            </div>
            {workforce ? (
              <WorkforceCompact agents={agents} timeZone={timeZone} mayPause={workforce.mayPause} />
            ) : (
              <div className={s.panel}>
                <p className={s.empty}>{NO_WORK}</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/** AI Approval: every card waiting for this person's click, newest first, then the ones they decided last. */
export async function HubApprovalsPage({ surface }: { surface: HubSurface }) {
  const { actor } = await requireConsoleAccess(surface);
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

/** AI Recommendation: the person's open opportunities, high priority first. */
export async function HubRecommendationsPage({ surface }: { surface: HubSurface }) {
  const { actor } = await requireConsoleAccess(surface);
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
        items={list.rows.map((o) => toRecommendationItem(o, surface))}
        now={now}
        timeZone={timeZone}
        emptyText="No recommendations right now. The assistant looks again every hour."
      />
      {list.total > list.rows.length ? <p className={s.sub}>Showing {list.rows.length} of {list.total}.</p> : null}
    </div>
  );
}

/** Custom Dashboard: every dashboard this person may open, and the Home's shortlist. */
export async function HubDashboardsPage({ surface }: { surface: HubSurface }) {
  const { actor } = await requireConsoleAccess(surface);
  const [rows, timeZone, jar] = await Promise.all([listDashboards(getConsoleDb(), actor), hubTimeZone(actor), cookies()]);
  const pins = pinnedDashboards(rows, parseHubPins(jar.get(HUB_PINS_COOKIE)?.value));
  const onHome = new Set(pins.chosen ? pins.rows.map((r) => r.id) : []);
  const day = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone });
  return (
    <div className={s.content}>
      <DashboardsPage
        chosen={pins.chosen}
        rows={rows.map((d) => ({
          id: d.id,
          title: d.title,
          audience: AUDIENCE_SHORT[d.audience],
          widgetCount: d.widgetCount,
          widgets: d.preview.map((w) => w.title),
          created: day.format(d.createdAt),
          pinned: onHome.has(d.id),
        }))}
      />
    </div>
  );
}

/** Your AI Workforce (mock ai-workforce-2.html): the six agents from today's events and the switches. */
export async function HubWorkforcePage({ surface }: { surface: HubSurface }) {
  const { actor } = await requireConsoleAccess(surface);
  const now = new Date();
  const workforce = await hubWorkforce(getConsoleDb(), actor, now);
  return (
    <div className={s.content}>
      {workforce ? (
        <WorkforcePage agents={workforce.agents} now={now} timeZone={workforce.timeZone} mayPause={workforce.mayPause} />
      ) : (
        <>
          <div className={s.pageHeadText}>
            <h1 className={s.h1}>Your AI Workforce</h1>
          </div>
          <div className={s.panel}>
            <p className={s.empty}>{NO_WORK}</p>
          </div>
        </>
      )}
    </div>
  );
}

const DAY = 86_400_000;
/** Date arithmetic on YYYY-MM-DD, at UTC noon so no clock change moves the day. */
const atNoon = (d: string) => new Date(`${d}T12:00:00Z`);
const add = (d: string, n: number) => new Date(atNoon(d).getTime() + n * DAY).toISOString().slice(0, 10);
/** Monday on or before the day. */
const monday = (d: string) => add(d, -((atNoon(d).getUTCDay() + 6) % 7));

/**
 * Scheduled timeline (mock scheduled-timeline-1.html): everything the AI did, is doing and will do on a day, a week or
 * a month, in the agency's clock. The view and the date are the URL; the filters are the island's.
 */
export async function HubSchedulePage({ surface, searchParams }: { surface: HubSurface; searchParams: SP }) {
  const { actor } = await requireConsoleAccess(surface);
  const sp = await searchParams;
  const mode: ScheduleMode = first(sp.view) === 'week' ? 'week' : first(sp.view) === 'month' ? 'month' : 'day';
  const timeZone = await hubTimeZone(actor);
  const today = ymd(new Date(), timeZone);
  const asked = /^\d{4}-\d{2}-\d{2}$/.test(first(sp.date)) && !Number.isNaN(atNoon(first(sp.date)).getTime()) ? first(sp.date) : today;

  let start = asked;
  let days = 1;
  if (mode === 'week') {
    start = monday(asked);
    days = 7;
  } else if (mode === 'month') {
    start = monday(`${asked.slice(0, 8)}01`);
    days = 42;
  }
  const result = await hubEvents(getConsoleDb(), actor, { date: start, days });
  const agent = first(sp.agent);

  return (
    <div className={s.content} style={{ gap: 'var(--panel-gap)' }}>
      {result ? (
        <ScheduleView
          mode={mode}
          date={asked}
          start={start}
          days={days}
          today={today}
          timeZone={result.timeZone}
          now={new Date()}
          initialAgent={isHubAgentKey(agent) ? agent : 'all'}
          events={result.events}
        />
      ) : (
        <>
          <h1 className={s.h1Title}>Scheduled Timeline</h1>
          <div className={s.panel}>
            <p className={s.empty}>{NO_WORK}</p>
          </div>
        </>
      )}
    </div>
  );
}
