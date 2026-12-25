'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { HUB_AGENTS, hubAgent, type HubAgentKey } from '@repo/core/live-hub/agents';
import type { HubEvent, HubEventSource, HubEventState } from '@repo/core/live-hub';
import { cancelProposedActionAction } from '@/lib/assistant-actions';
import { unschedulePostAction } from '@/lib/social-post-actions';
import { clock, longDay, ymd } from './format';
import { useHubHref } from './surface';
import { useHubToast } from './toast';
import s from './live-hub.module.css';

/**
 * The Scheduled timeline's island: Daily / Weekly / Monthly over the window the page loaded, the design's filters,
 * and the item inspector. Cancel is offered only where the platform can undo it (a scheduled card of yours, a
 * scheduled social post); everything else opens its own page.
 */

export type ScheduleMode = 'day' | 'week' | 'month';
type StatusFilter = 'all' | 'waiting' | 'completed' | 'approved' | 'rejected';

const STATE: Record<HubEventState, { label: string; chip: string; dot: string }> = {
  done: { label: 'Completed', chip: s.toneOk!, dot: s.dotOk! },
  running: { label: 'Currently running', chip: s.toneBlue!, dot: s.dotBlue! },
  todo: { label: 'Scheduled', chip: s.toneQuiet!, dot: s.dotQuiet! },
  wait: { label: 'Awaiting approval', chip: s.toneWarn!, dot: s.dotWarn! },
  bad: { label: 'Failed', chip: s.toneBad!, dot: s.dotBad! },
  cancelled: { label: 'Cancelled', chip: s.toneQuiet!, dot: s.dotHollow! },
};

const KIND: Record<HubAgentKey, string> = {
  email: 'Email',
  lead: 'Leads',
  listing: 'Listings',
  scheduling: 'Scheduling',
  monitor: 'Monitoring',
  marketing: 'Marketing',
};

const PILLS: { value: StatusFilter; label: string; tone: string }[] = [
  { value: 'all', label: 'All', tone: '' },
  { value: 'waiting', label: 'Waiting', tone: s.toneWarn! },
  { value: 'completed', label: 'Completed', tone: s.toneOk! },
  { value: 'approved', label: 'Approved', tone: s.toneBlue! },
  { value: 'rejected', label: 'Rejected', tone: s.toneBad! },
];

function matches(state: HubEventState, f: StatusFilter): boolean {
  if (f === 'all') return true;
  if (f === 'waiting') return state === 'todo' || state === 'wait';
  if (f === 'completed') return state === 'done';
  if (f === 'approved') return state === 'running' || state === 'todo';
  return state === 'bad' || state === 'cancelled';
}

/** Where an item is looked after, when the hub cannot change it itself. */
const OPEN: Partial<Record<HubEventSource, string>> = {
  workflow: '/control-centre',
  automation: '/control-centre',
  automation_next: '/workflows',
  skill: '/control-centre',
  skill_next: '/skills',
  phone: '/missed-calls',
  opportunity: '/live-hub/recommendations',
  lead: '/leads',
  social: '/social-posts',
  batch: '/bulk-email',
  card: '/live-hub/approvals',
};

const DAY = 86_400_000;
const at = (d: string) => new Date(`${d}T12:00:00Z`);
const add = (d: string, n: number) => new Date(at(d).getTime() + n * DAY).toISOString().slice(0, 10);
const dayWords = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...o, timeZone: 'UTC' }).format(at(d));

export function ScheduleView({
  mode,
  date,
  start,
  days,
  today,
  timeZone,
  now,
  initialAgent,
  events,
}: {
  mode: ScheduleMode;
  date: string;
  start: string;
  days: number;
  today: string;
  timeZone: string;
  now: Date;
  initialAgent: HubAgentKey | 'all';
  events: HubEvent[];
}) {
  const hubAt = useHubHref();
  const [agent, setAgent] = useState<HubAgentKey | 'all'>(initialAgent);
  const [kind, setKind] = useState<HubAgentKey | 'all'>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [openKey, setOpenKey] = useState<string | null>(null);

  const shown = useMemo(
    () =>
      events
        .filter((e) => (agent === 'all' || e.agent === agent) && (kind === 'all' || e.agent === kind) && matches(e.state, status))
        .sort((a, b) => a.at.getTime() - b.at.getTime()),
    [events, agent, kind, status],
  );
  const byDay = useMemo(() => {
    const m = new Map<string, HubEvent[]>();
    for (const e of shown) {
      const k = ymd(e.at, timeZone);
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return m;
  }, [shown, timeZone]);
  const open = events.find((e) => e.key === openKey) ?? null;

  const href = (view: ScheduleMode, d: string) => {
    const p = new URLSearchParams();
    if (view !== 'day') p.set('view', view);
    if (d !== today) p.set('date', d);
    if (agent !== 'all') p.set('agent', agent);
    const q = p.toString();
    return hubAt(`/live-hub/schedule${q ? `?${q}` : ''}`);
  };
  const step = mode === 'day' ? 1 : mode === 'week' ? 7 : 0;
  const prev = mode === 'month' ? `${monthShift(date, -1)}` : add(date, -step);
  const next = mode === 'month' ? `${monthShift(date, 1)}` : add(date, step);
  const label =
    mode === 'day'
      ? `${date === today ? 'Today · ' : ''}${longDay(at(date), 'UTC')}`
      : mode === 'week'
        ? `${dayWords(start, { month: 'short', day: 'numeric' })} – ${dayWords(add(start, 6), { month: 'short', day: 'numeric', year: 'numeric' })}`
        : dayWords(date, { month: 'long', year: 'numeric' });
  const unit = mode === 'day' ? 'day' : mode === 'week' ? 'week' : 'month';

  return (
    <>
      <div className={s.stackSm} style={{ gap: 'var(--g-md)' }}>
        <div className={s.toolbar} style={{ alignItems: 'flex-start' }}>
          <div className={s.pageHeadText}>
            <h1 className={s.h1Title}>Scheduled Timeline</h1>
            <p className={s.subMuted}>Approved AI tasks and upcoming agency automation schedule.</p>
          </div>
          <div className={s.segmented} role="tablist" aria-label="Calendar view">
            {(['day', 'week', 'month'] as const).map((v) => (
              <Link key={v} href={href(v, date)} role="tab" aria-selected={mode === v} className={`${s.segment} ${mode === v ? s.segmentOn : ''}`}>
                {v === 'day' ? 'Daily' : v === 'week' ? 'Weekly' : 'Monthly'}
              </Link>
            ))}
          </div>
        </div>

        <div className={s.filterBar}>
          <div className={s.dateNav}>
            <Link href={href(mode, prev)} aria-label={`Previous ${unit}`} className={s.navBtn}>
              <span className={`${s.i} ${s.i16}`} aria-hidden="true">chevron_left</span>
            </Link>
            <span className={s.dateLabel}>{label}</span>
            <Link href={href(mode, next)} aria-label={`Next ${unit}`} className={s.navBtn}>
              <span className={`${s.i} ${s.i16}`} aria-hidden="true">chevron_right</span>
            </Link>
            {date !== today ? (
              <Link href={href(mode, today)} className={s.quietLink} style={{ marginLeft: 8 }}>
                Today
              </Link>
            ) : null}
          </div>
          <div className={s.filters}>
            <select aria-label="Filter by AI agent" className={s.miniSelect} value={agent} onChange={(e) => setAgent(e.target.value as HubAgentKey | 'all')}>
              <option value="all">All Agents</option>
              {HUB_AGENTS.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.name}
                </option>
              ))}
            </select>
            <select aria-label="Filter by activity type" className={s.miniSelect} value={kind} onChange={(e) => setKind(e.target.value as HubAgentKey | 'all')}>
              <option value="all">All Activities</option>
              {HUB_AGENTS.map((a) => (
                <option key={a.key} value={a.key}>
                  {KIND[a.key]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={s.filters} role="group" aria-label="Filter by task status">
          {PILLS.map((p) => (
            <button
              key={p.value}
              type="button"
              aria-pressed={status === p.value}
              className={`${s.pill} ${status === p.value ? s.pillOn : p.tone}`}
              onClick={() => setStatus(p.value)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'day' ? (
        <section aria-label="Daily scheduled timeline" className={s.tlBox}>
          {shown.length === 0 ? (
            <p className={s.empty}>{events.length ? 'Nothing matches these filters.' : 'Nothing was done or is due on this day.'}</p>
          ) : (
            <div className={s.tlList}>
              <div className={s.tlLine} aria-hidden="true" />
              {shown.map((e) => {
                const st = STATE[e.state];
                const meta = hubAgent(e.agent);
                const run = e.state === 'running';
                return (
                  <article key={e.key} className={`${s.tlItem} ${run ? s.tlItemRun : ''} ${e.state === 'cancelled' ? s.tlItemOff : ''}`}>
                    <span className={`${s.tlDot} ${st.dot}`} aria-hidden="true" />
                    <div className={s.rowMain}>
                      <div className={s.meta}>
                        <span className={`${s.time} ${run ? s.timeBlue : ''}`}>{clock(e.at, timeZone)}</span>
                        <span className={`${s.chip} ${st.chip}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          {run ? <span className={s.liveDot} style={{ background: 'var(--blue)' }} /> : null}
                          <span>{st.label}</span>
                        </span>
                        <span className={s.tlAgent}>
                          <span className={`${s.i} ${s.i15} ${s.metaIcon}`} aria-hidden="true">{meta.icon}</span>
                          <span>{meta.name}</span>
                        </span>
                      </div>
                      <h2 className={s.rowTitle}>{e.what}</h2>
                      {e.note || e.owner ? <p className={`${s.rowText} ${e.state === 'bad' ? s.noteBad : ''}`}>{[e.note, e.owner && !e.mine ? `For ${e.owner}` : null].filter(Boolean).join(' · ')}</p> : null}
                    </div>
                    <div className={s.tlRight}>
                      <span className={`${s.chip} ${s.toneQuiet}`}>{KIND[e.agent]}</span>
                      <button
                        type="button"
                        className={s.btn}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setOpenKey(e.key);
                        }}
                      >
                        <span className={`${s.i} ${s.i16} ${s.btnIcon}`} aria-hidden="true">visibility</span>
                        <span>View</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {mode === 'week' ? (
        <section aria-label="Weekly schedule view" className={`${s.tlBox} ${s.tlBoxTight}`}>
          <div className={s.wkGrid}>
            {Array.from({ length: 7 }, (_, i) => add(start, i)).map((d) => {
              const list = byDay.get(d) ?? [];
              const isToday = d === today;
              const counts = countStates(list);
              return (
                <Link key={d} href={href('day', d)} className={`${s.wkCell} ${isToday ? s.wkCellToday : ''}`}>
                  <span className={`${s.wkLabel} ${isToday ? s.wkLabelToday : ''}`}>
                    {dayWords(d, { weekday: 'short' })} {Number(d.slice(8))}
                    {isToday ? ' · Today' : ''}
                  </span>
                  {counts.length === 0 ? <span className={s.wkLabel}>Nothing</span> : null}
                  {counts.map(([state, n]) => (
                    <div key={state} className={`${s.wkCount} ${STATE[state].chip}`}>
                      {n} {STATE[state].label === 'Currently running' ? 'Running' : STATE[state].label}
                    </div>
                  ))}
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      {mode === 'month' ? (
        <section aria-label="Monthly schedule view" className={`${s.tlBox} ${s.tlBoxTight}`}>
          <div className={s.moHead}>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className={s.moGrid}>
            {Array.from({ length: days }, (_, i) => add(start, i)).map((d) => {
              const list = byDay.get(d) ?? [];
              const isToday = d === today;
              const out = d.slice(0, 7) !== date.slice(0, 7);
              const done = list.filter((e) => e.state === 'done').length;
              const queued = list.filter((e) => e.state === 'todo' || e.state === 'wait' || e.state === 'running').length;
              return (
                <Link key={d} href={href('day', d)} className={`${s.moCell} ${isToday ? s.moCellToday : ''} ${out ? s.moCellOut : ''}`}>
                  {Number(d.slice(8))}
                  {isToday && list.length ? <div className={s.moNote}>{list.length} task{list.length === 1 ? '' : 's'}</div> : null}
                  {!isToday && done ? <div className={`${s.moNote} ${s.okText}`}>{done} done</div> : null}
                  {!isToday && queued ? <div className={s.moNote}>{queued} queued</div> : null}
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      {open ? <Inspector event={open} timeZone={timeZone} now={now} onClose={() => setOpenKey(null)} /> : null}
    </>
  );
}

function monthShift(d: string, n: number): string {
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7)) - 1 + n;
  const t = new Date(Date.UTC(y, m, 1, 12));
  return t.toISOString().slice(0, 10);
}

function countStates(list: HubEvent[]): [HubEventState, number][] {
  const order: HubEventState[] = ['done', 'running', 'wait', 'todo', 'bad', 'cancelled'];
  return order.map((st) => [st, list.filter((e) => e.state === st).length] as [HubEventState, number]).filter(([, n]) => n > 0);
}

function Inspector({ event, timeZone, now, onClose }: { event: HubEvent; timeZone: string; now: Date; onClose: () => void }) {
  const router = useRouter();
  const toast = useHubToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const meta = hubAgent(event.agent);
  const st = STATE[event.state];
  const future = event.at.getTime() > now.getTime();
  const cancellable = event.state === 'todo' && ((event.source === 'card' && event.mine) || event.source === 'social');
  const hubAt = useHubHref();
  const open = OPEN[event.source];
  const openHref = open ? hubAt(open) : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  function cancel() {
    setError(null);
    start(async () => {
      const r = event.source === 'card' ? await cancelProposedActionAction(event.id) : await unschedulePostAction(event.id);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast(`Cancelled: ${event.what}`);
      onClose();
      router.refresh();
    });
  }

  return (
    <>
      <div role="presentation" className={s.drawerBackdrop} onClick={onClose} />
      <aside aria-label="Scheduled Task Details" className={`${s.drawer} ${s.drawerNarrow}`}>
        <div className={s.drawerPad}>
          <div className={s.tdHead}>
            <div className={s.stack} style={{ gap: 2 }}>
              <span className={s.time}>{clock(event.at, timeZone)}</span>
              <h3 className={s.rowTitle}>{event.what}</h3>
            </div>
            <button type="button" aria-label="Close details" className={s.iconBtn} onClick={onClose}>
              <span className={`${s.i} ${s.i18}`} aria-hidden="true">close</span>
            </button>
          </div>
          <div className={s.meta}>
            <span className={`${s.badge} ${st.chip}`}>{st.label}</span>
            <span className={s.tlAgent}>
              <span className={`${s.i} ${s.i15} ${s.metaIcon}`} aria-hidden="true">{meta.icon}</span>
              <span>{meta.name}</span>
            </span>
          </div>
          <p className={s.modalSummary}>
            {event.note ?? `${KIND[event.agent]} · ${longDay(event.at, timeZone)} at ${clock(event.at, timeZone)}`}
            {event.owner && !event.mine ? ` · For ${event.owner}` : ''}
          </p>
          <div className={s.stack}>
            <label htmlFor="td-time" className={s.statLabel}>
              {future ? 'Scheduled for' : 'Time'}
            </label>
            <input id="td-time" className={s.field} value={`${longDay(event.at, timeZone)} · ${clock(event.at, timeZone)}`} readOnly />
            {future && !cancellable ? <span className={s.subMuted}>Its time is changed where it was set up.</span> : null}
          </div>
          {error ? <p role="alert" className={s.error}>{error}</p> : null}
        </div>
        <div className={s.drawerFoot}>
          {cancellable ? (
            <button type="button" className={`${s.btnFill} ${s.btnBad}`} disabled={pending} onClick={cancel}>
              Cancel Task
            </button>
          ) : (
            <span />
          )}
          {openHref ? (
            <Link href={openHref} className={`${s.btnFill} ${s.btnBlue}`}>
              {future ? 'Change Schedule' : 'Open'}
            </Link>
          ) : null}
        </div>
      </aside>
    </>
  );
}
