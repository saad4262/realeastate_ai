import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AGENT_SECTIONS, agentSectionView, agentWorkspace, type AgentSection } from '@repo/core/ai-agents';
import { automationDetail } from '@repo/core/recurring';
import hub from '../live-hub/live-hub.module.css';
import { getConsoleDb } from '@/lib/db';
import { requireConsoleAccess } from '@/lib/require-console-access';
import { AgentChat } from './agent-chat';
import { AgentsDirectory } from './directory';
import { IntelligencePanel } from './intelligence-panel';
import { agentsBase, assistantHome, type AgentsSurface } from './paths';
import { RoutineToggle } from './routine-toggle';
import { ViewHead } from './view-head';
import { RemindersView, RoutinesView, ScheduledView, UpcomingView } from './views';
import s from './ai-agents.module.css';

/**
 * AI Agents' pages (ADR 0132), one body for both consoles: the route files under (agency)/ai-agents and
 * (agent)/my-ai-agents only pass their surface and the URL. Every read is core's, narrowed by can().
 */

export type SP = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export async function AgentsDirectoryPage({ surface, searchParams }: { surface: AgentsSurface; searchParams: SP }) {
  const sp = await searchParams;
  return <AgentsDirectory surface={surface} tab={first(sp.tab) || undefined} />;
}

/** One agent: its chat on the left, its Intelligence (Upcoming, Scheduled, Reminders, Routines) on the right. */
export async function AgentPage({ surface, slug, searchParams }: { surface: AgentsSurface; slug: string; searchParams: SP }) {
  const { actor } = await requireConsoleAccess(surface);
  const sp = await searchParams;
  const view = await agentWorkspace(getConsoleDb(), actor, slug);
  if (!view) notFound();
  const { agent } = view;
  const ask = first(sp.ask).slice(0, 2000);
  return (
    <div className={s.workspace}>
      <AgentChat
        key={ask || 'chat'}
        surface={surface}
        agentKey={agent.key}
        name={agent.name}
        icon={agent.icon}
        description={agent.description}
        on={agent.on}
        scope={agent.chat}
        asks={agent.asks}
        connections={view.connections}
        latestChatId={view.latestChatId}
        ask={ask || null}
      />
      <IntelligencePanel surface={surface} base={agentsBase(surface)} agentSlug={agent.slug} data={view.intelligence} timeZone={view.timeZone} />
    </div>
  );
}

export function isAgentSection(v: string): v is AgentSection {
  return (AGENT_SECTIONS as readonly string[]).includes(v);
}

/** A section's View All page (mocks upcoming, scheduled, reminders, routines). */
export async function AgentSectionPage({ surface, slug, section }: { surface: AgentsSurface; slug: string; section: AgentSection }) {
  const { actor } = await requireConsoleAccess(surface);
  const now = new Date();
  const view = await agentSectionView(getConsoleDb(), actor, slug, section, now);
  if (!view) notFound();
  const agentHref = `${agentsBase(surface)}/${view.agent.slug}`;
  const rows = {
    upcoming: view.upcoming?.length ?? 0,
    scheduled: view.scheduled?.length ?? 0,
    reminders: view.reminders?.length ?? 0,
    routines: view.routines?.length ?? 0,
  };
  return (
    <div className={s.page}>
      <ViewHead agentHref={agentHref} agentName={view.agent.name} active={section} count={rows[section]} />
      {section === 'upcoming' ? <UpcomingView rows={view.upcoming ?? []} surface={surface} timeZone={view.timeZone} now={now} /> : null}
      {section === 'scheduled' ? <ScheduledView rows={view.scheduled ?? []} surface={surface} agentHref={agentHref} timeZone={view.timeZone} /> : null}
      {section === 'reminders' ? <RemindersView rows={view.reminders ?? []} surface={surface} agentSlug={view.agent.slug} /> : null}
      {section === 'routines' ? <RoutinesView rows={view.routines ?? []} agentHref={agentHref} agentName={view.agent.name} timeZone={view.timeZone} /> : null}
    </div>
  );
}

const RUN_WORDS: Record<string, string> = { done: 'Sent', completed: 'Done', running: 'Running', failed: 'Failed', skipped: 'Skipped', cancelled: 'Stopped', stopped: 'Stopped', pending: 'Waiting', blocked: 'Waiting' };
const runTone = (st: string) => (st === 'failed' ? hub.toneBad : st === 'running' || st === 'pending' || st === 'blocked' ? hub.toneWarn : st === 'done' || st === 'completed' ? hub.toneOk : hub.toneQuiet);

/** One routine (mock routine-detail): what it does, when, its on/off, and its runs. Only a routine of this agent opens here. */
export async function RoutineDetailPage({ surface, slug, id }: { surface: AgentsSurface; slug: string; id: string }) {
  const { actor } = await requireConsoleAccess(surface);
  const db = getConsoleDb();
  const key = decodeURIComponent(id);
  const view = await agentSectionView(db, actor, slug, 'routines');
  if (!view || !view.routines?.some((r) => r.key === key)) notFound();
  const detail = await automationDetail(db, actor, key);
  if (!detail) notFound();
  const agentHref = `${agentsBase(surface)}/${view.agent.slug}`;
  const when = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: view.timeZone }).format(new Date(iso)) : '—');
  const runs = detail.current ? [detail.current, ...detail.runs] : detail.runs;
  const on = detail.state === 'active';

  return (
    <div className={s.page}>
      <header className={s.viewHead}>
        <div className={s.viewHeadInner}>
          <div className={s.viewHeadLeft}>
            <Link href={`${agentHref}/routines`} className={s.backPill}>
              <span className={s.glyph} style={{ fontSize: 16 }} aria-hidden>
                arrow_back
              </span>
              Routines
            </Link>
            <h1 className={s.viewTitle}>
              <span className={s.glyph} aria-hidden>
                autorenew
              </span>
              {detail.name}
            </h1>
          </div>
          <span className={s.pills} style={{ alignItems: 'center' }}>
            <span className={`${hub.chip} ${on ? hub.toneOk : hub.toneQuiet}`}>{on ? 'ON' : detail.state === 'finished' ? 'Finished' : 'OFF'}</span>
            <RoutineToggle row={detail} />
          </span>
        </div>
      </header>

      <div className={s.detailGrid}>
        <section className={s.panel} aria-labelledby="routine-what">
          <span id="routine-what" className={s.eyebrow}>
            Instructions
          </span>
          <p className={s.bigTitle} style={{ fontSize: 15, fontWeight: 500 }}>
            {detail.what}
          </p>
          {detail.note ? <p className={s.itemText}>{detail.note}</p> : null}
          {detail.conversationId ? (
            <Link href={`${assistantHome(surface)}?c=${detail.conversationId}`} className={hub.btn} style={{ alignSelf: 'flex-start' }}>
              Open the chat it came from
            </Link>
          ) : null}
        </section>
        <section className={`${s.panel} ${s.panelMuted}`} aria-label="Schedule">
          <span className={s.dl}>
            <span>Runs</span>
            <strong>{detail.when}</strong>
          </span>
          <span className={s.dl}>
            <span>Next run</span>
            <strong>{on ? when(detail.nextAt) : 'Paused'}</strong>
          </span>
          <span className={s.dl}>
            <span>Last run</span>
            <strong>{when(detail.lastAt)}</strong>
          </span>
          <span className={s.dl}>
            <span>Skill</span>
            <strong>{detail.skill}</strong>
          </span>
          {detail.owner ? (
            <span className={s.dl}>
              <span>Set up by</span>
              <strong>{detail.owner}</strong>
            </span>
          ) : null}
        </section>
      </div>

      <section className={s.section} aria-labelledby="routine-runs">
        <div className={s.sectionHead}>
          <h2 id="routine-runs" className={s.sectionTitle}>
            Run history
          </h2>
          {runs.length ? <span className={s.sideSub}>Last {runs.length}</span> : null}
        </div>
        {runs.length === 0 ? (
          <div className={s.emptyBox}>It has not run yet.</div>
        ) : (
          <div className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Status</th>
                  <th scope="col">For</th>
                  <th scope="col">Sent</th>
                  <th scope="col">Failed</th>
                  <th scope="col">Note</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td>
                      {when(r.at)}
                      {r.manual ? ' · by hand' : ''}
                    </td>
                    <td>
                      <span className={`${hub.chip} ${runTone(r.status)}`}>{RUN_WORDS[r.status] ?? r.status}</span>
                    </td>
                    <td>{r.who ?? (r.total ? `${r.total} people` : '—')}</td>
                    <td>{r.total ? `${r.sent} / ${r.total}` : '—'}</td>
                    <td>{r.failed || '—'}</td>
                    <td>{r.detail ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
