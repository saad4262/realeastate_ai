import Link from 'next/link';
import { TabLink } from '@/components/tab-link';
import { notFound } from 'next/navigation';
import { automationBoard } from '@repo/core/automation-agent';
import { AUTOMATION_KEY, filterAutomations, type AutomationFilter } from '@repo/core/recurring';
import { AutomationDetailPanel } from '@/components/automations/automation-detail';
import { getConsoleDb } from '../../lib/db';
import { requireConsoleAccess } from '../../lib/require-console-access';
import { AGENT_VIEWS, MeetingCard, ReminderCard, reminderState, RoutineCard, TaskCard, VIEW_FACE, type AgentView } from './board-items';
import styles from './automation-agent.module.css';

/**
 * The Automation Agent's four pages (ADR 0131), one component for both consoles: Upcoming, Scheduled, Reminders and Routines.
 * `?open=` shows one task or routine in full: its steps and progress, or its run history, with its own controls. Search and
 * filters are plain links and a GET form, so the page needs no script of its own.
 */

const FILTERS: Readonly<Record<AgentView, readonly { key: string; label: string }[]>> = {
  upcoming: [],
  scheduled: [
    { key: 'all', label: 'All' },
    { key: 'active', label: 'Running' },
    { key: 'done', label: 'Done' },
    { key: 'failed', label: 'Failed' },
    { key: 'stopped', label: 'Stopped' },
  ],
  reminders: [
    { key: 'all', label: 'All' },
    { key: 'Due', label: 'Due' },
    { key: 'Overdue', label: 'Overdue' },
    { key: 'Done', label: 'Done' },
    { key: 'Cancelled', label: 'Cancelled' },
  ],
  routines: [
    { key: 'all', label: 'All' },
    { key: 'active', label: 'Active (ON)' },
    { key: 'off', label: 'Paused (OFF)' },
  ],
};

/** What to type into the agent's box, never sent: the person reads it and presses Send. */
const ASK: Readonly<Record<AgentView, string>> = {
  upcoming: 'What do I have coming up this week?',
  scheduled: 'I want to set up a task with several steps in order.',
  reminders: 'Set me a reminder.',
  routines: 'I want something to repeat on a schedule.',
};
const NEW_LABEL: Readonly<Record<AgentView, string>> = { upcoming: 'Ask the agent', scheduled: 'New task', reminders: 'New reminder', routines: 'Create routine' };

export function isAgentView(v: string): v is AgentView {
  return (AGENT_VIEWS as readonly string[]).includes(v);
}

const has = (q: string, ...texts: (string | null)[]) => !q || texts.some((t) => t?.toLowerCase().includes(q));

export async function AutomationAgentPage({ surface, view, q: rawQ, f, open }: { surface: 'agency' | 'agent'; view: string; q?: string; f?: string; open?: string }) {
  if (!isAgentView(view)) notFound();
  const session = await requireConsoleAccess(surface);
  const board = await automationBoard(getConsoleDb(), session.actor);
  if (!board) notFound();

  const home = surface === 'agency' ? '/overview' : '/assistant';
  const base = surface === 'agency' ? '/automations' : '/my-automations';
  const calendar = surface === 'agency' ? '/calendar' : '/my-calendar';
  const paths = { home, email: surface === 'agency' ? '/bulk-email' : '/my-bulk-email', sms: surface === 'agency' ? '/bulk-sms' : '/my-bulk-sms', skills: surface === 'agency' ? '/skills' : '/my-skills' };
  const chat = `${home}?chat=automation`;
  const q = (rawQ ?? '').trim().toLowerCase().slice(0, 100);
  const filter = FILTERS[view].some((x) => x.key === f) ? f! : 'all';
  const here = (over: { f?: string }) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    const nf = over.f ?? filter;
    if (nf !== 'all') p.set('f', nf);
    const s = p.toString();
    return `${base}/${view}${s ? `?${s}` : ''}`;
  };

  const meetings = board.meetings.filter((m) => has(q, m.title, m.who, m.place));
  const tasks = board.tasks
    .filter((t) => filter === 'all' || (filter === 'stopped' ? t.status === 'cancelled' || t.status === 'expired' : t.status === filter))
    .filter((t) => has(q, t.title));
  const reminders = board.reminders.filter((r) => filter === 'all' || reminderState(r).text === filter).filter((r) => has(q, r.text));
  const routines = filterAutomations(board.routines, q, filter as AutomationFilter);
  const shown = { upcoming: meetings.length, scheduled: tasks.length, reminders: reminders.length, routines: routines.length }[view];
  const openKey = open && AUTOMATION_KEY.test(open) ? open : null;
  const face = VIEW_FACE[view];

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <div className={styles.titleRow}>
          <Link href={openKey ? here({}) : chat} className={styles.back}>
            <span className={styles.glyph} aria-hidden>
              arrow_back
            </span>
            {openKey ? `All ${face.title.toLowerCase()}` : 'Automation Agent'}
          </Link>
          <h1 className={styles.title}>
            <span className={styles.glyph} aria-hidden>
              {face.icon}
            </span>
            {face.title}
            {openKey ? null : <span className={styles.count}>{shown}</span>}
          </h1>
        </div>
        <nav aria-label="Automation Agent pages" className={styles.tabs}>
          {AGENT_VIEWS.map((v) => (
            <TabLink key={v} href={`${base}/${v}`} className={styles.tab} aria-current={v === view ? 'page' : undefined}>
              {VIEW_FACE[v].title}
            </TabLink>
          ))}
        </nav>
      </header>

      {openKey ? (
        <div className={styles.detail}>
          <AutomationDetailPanel automationKey={openKey} paths={paths} />
        </div>
      ) : (
        <>
          <div className={styles.bar}>
            <form method="get" action={`${base}/${view}`} className={styles.search} role="search">
              <span className={styles.glyph} aria-hidden>
                search
              </span>
              <input type="search" name="q" defaultValue={rawQ ?? ''} maxLength={100} placeholder={`Search ${face.title.toLowerCase()}`} aria-label={`Search ${face.title.toLowerCase()}`} className={styles.searchInput} />
              {filter !== 'all' ? <input type="hidden" name="f" value={filter} /> : null}
            </form>
            {FILTERS[view].length ? (
              <div className={styles.chips} role="group" aria-label={`Filter ${face.title.toLowerCase()}`}>
                {FILTERS[view].map((x) => (
                  <Link key={x.key} href={here({ f: x.key })} className={styles.chip} aria-current={x.key === filter ? 'true' : undefined}>
                    {x.label}
                  </Link>
                ))}
              </div>
            ) : null}
            <Link href={`${chat}&ask=${encodeURIComponent(ASK[view])}`} className={styles.newBtn}>
              <span className={styles.glyph} aria-hidden>
                add
              </span>
              {NEW_LABEL[view]}
            </Link>
          </div>

          {shown === 0 ? (
            <p className={styles.empty}>
              {q || filter !== 'all' ? `No ${face.title.toLowerCase()} match this search.` : <>Nothing here yet. <Link href={chat} className={styles.link}>Ask the Automation Agent</Link> to set something up.</>}
            </p>
          ) : view === 'routines' ? (
            <ul className={styles.grid}>
              {routines.map((r) => (
                <li key={r.key}>
                  <RoutineCard r={r} href={`${base}/routines?open=${r.key}`} />
                </li>
              ))}
            </ul>
          ) : (
            <ul className={styles.list}>
              {view === 'upcoming' ? meetings.map((m) => <li key={m.id}><MeetingCard m={m} href={calendar} /></li>) : null}
              {view === 'scheduled' ? tasks.map((t) => <li key={t.key}><TaskCard t={t} href={`${base}/scheduled?open=${t.key}`} /></li>) : null}
              {view === 'reminders' ? reminders.map((r) => <li key={r.id}><ReminderCard r={r} href={`${base}/reminders?open=${r.taskKey}`} /></li>) : null}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
