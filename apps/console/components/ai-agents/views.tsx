'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import type { AgentScheduled, AgentUpcoming, ScheduledState } from '@repo/core/ai-agents';
import type { HubRecommendation } from '@repo/core/live-hub';
import type { AutomationRow } from '@repo/core/recurring';
import hub from '../live-hub/live-hub.module.css';
import { dayParts, priorityTone, PRIORITY_WORDS, ReminderDialog, scheduledTone, SCHEDULED_WORDS, ScheduledDialog, shortWhen, UpcomingDialog, upcomingTone, UPCOMING_WORDS, weekdayTime } from './dialogs';
import { RoutineToggle } from './routine-toggle';
import type { AgentsSurface } from './paths';
import s from './ai-agents.module.css';

/**
 * The four View All pages (ADR 0132; mocks upcoming, scheduled, reminders, routines). Each list arrives whole from the
 * server (at most 100 rows), so search, filter and sort run here, at once, with no round trip; a reload starts them
 * fresh, which is why they are not in the URL. Every row opens the same popup as the side panel.
 */

const norm = (v: string | null | undefined) => (v ?? '').toLowerCase();

function Controls({ query, setQuery, placeholder, children, end }: { query: string; setQuery: (v: string) => void; placeholder: string; children?: ReactNode; end?: ReactNode }) {
  return (
    <div className={s.controls}>
      <div className={s.controlsRow}>
        <label className={s.search}>
          <span className={s.glyph} aria-hidden>
            search
          </span>
          <input className={s.searchInput} type="search" placeholder={placeholder} aria-label={placeholder} value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {end}
      </div>
      {children}
    </div>
  );
}

function Filters<T extends string>({ value, options, onChange, label }: { value: T; options: readonly { key: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className={s.pills} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} type="button" className={`${s.pill} ${value === o.key ? s.pillOn : ''}`} aria-pressed={value === o.key} onClick={() => onChange(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <div className={s.emptyBox}>{children}</div>;
}

// ── Upcoming ───────────────────────────────────────────

const UPCOMING_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'scheduled', label: 'Confirmed' },
  { key: 'rescheduled', label: 'Rescheduled' },
] as const;

function ymd(at: Date, timeZone: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).formatToParts(at);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function UpcomingView({ rows, surface, timeZone, now }: { rows: AgentUpcoming[]; surface: AgentsSurface; timeZone: string; now: Date }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<(typeof UPCOMING_FILTERS)[number]['key']>('all');
  const [order, setOrder] = useState<'asc' | 'desc'>('asc');
  const [mode, setMode] = useState<'list' | 'calendar'>('list');
  const [open, setOpen] = useState<AgentUpcoming | null>(null);
  const q = norm(query);
  const shown = rows
    .filter((r) => (filter === 'all' || r.status === filter) && (!q || [r.title, r.contactName, r.location, r.type].some((v) => norm(v).includes(q))))
    .sort((a, b) => (order === 'asc' ? 1 : -1) * (a.startsAt.getTime() - b.startsAt.getTime()));

  // Five weeks from this week's Monday, in the agency's clock.
  const days = useMemo(() => {
    const today = new Date(`${ymd(now, timeZone)}T12:00:00Z`);
    const monday = new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * 86_400_000);
    return Array.from({ length: 35 }, (_, i) => new Date(monday.getTime() + i * 86_400_000));
  }, [now, timeZone]);

  return (
    <>
      <Controls
        query={query}
        setQuery={setQuery}
        placeholder="Search events, contacts or places"
        end={
          <span className={s.pills}>
            <select className={s.nativeSelect} aria-label="Sort events" value={order} onChange={(e) => setOrder(e.target.value as 'asc' | 'desc')}>
              <option value="asc">Soonest first</option>
              <option value="desc">Latest first</option>
            </select>
            <span className={s.seg} role="group" aria-label="View">
              <button type="button" className={`${s.segBtn} ${mode === 'list' ? s.segOn : ''}`} aria-pressed={mode === 'list'} onClick={() => setMode('list')}>
                List
              </button>
              <button type="button" className={`${s.segBtn} ${mode === 'calendar' ? s.segOn : ''}`} aria-pressed={mode === 'calendar'} onClick={() => setMode('calendar')}>
                Calendar
              </button>
            </span>
          </span>
        }
      >
        <Filters label="Filter by status" value={filter} options={UPCOMING_FILTERS} onChange={setFilter} />
      </Controls>
      {mode === 'list' ? (
        <div className={s.list}>
          {shown.length === 0 ? <Empty>No upcoming events match this.</Empty> : null}
          {shown.map((r) => {
            const tz = r.timezone || timeZone;
            const d = dayParts(r.startsAt, tz);
            return (
              <button key={r.id} type="button" className={s.row} onClick={() => setOpen(r)}>
                <span className={s.rowLeft}>
                  <span className={s.dateBox}>
                    <span className={s.dateDay}>{d.day}</span>
                    <span className={s.dateMon}>{d.mon}</span>
                  </span>
                  <span className={s.rowMain}>
                    <span className={s.itemTitle}>{r.title}</span>
                    <span className={s.itemText}>{[r.contactName, r.type, r.agentName].filter(Boolean).join(' · ')}</span>
                    <span className={s.itemText}>{[weekdayTime(r.startsAt, tz), r.location ?? r.meetingUrl].filter(Boolean).join(' · ')}</span>
                  </span>
                </span>
                <span className={s.rowRight}>
                  <span className={`${hub.chip} ${upcomingTone(r.status)}`}>{UPCOMING_WORDS[r.status] ?? r.status}</span>
                  <span className={s.glyph} aria-hidden>
                    chevron_right
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className={s.cal}>
          <div className={s.calHead}>
            <h2 className={hub.modalTitle}>Next five weeks</h2>
            <span className={s.sideSub}>{shown.length === 1 ? '1 event' : `${shown.length} events`}</span>
          </div>
          <div className={s.calGrid}>
            {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((d) => (
              <span key={d} className={s.calDow}>
                {d}
              </span>
            ))}
            {days.map((day) => {
              const key = day.toISOString().slice(0, 10);
              const on = shown.filter((r) => ymd(r.startsAt, r.timezone || timeZone) === key);
              return (
                <div key={key} className={`${s.calDay} ${on.length ? s.calDayBusy : ''}`}>
                  <span className={s.calNum}>{Number(key.slice(8))}</span>
                  {on.map((r) => (
                    <button key={r.id} type="button" className={s.calEvent} title={r.title} onClick={() => setOpen(r)}>
                      {new Intl.DateTimeFormat('en-AU', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: r.timezone || timeZone }).format(r.startsAt)} {r.title}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {open ? <UpcomingDialog item={open} surface={surface} timeZone={timeZone} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

// ── Scheduled ──────────────────────────────────────────

const SCHEDULED_FILTERS: readonly { key: 'all' | ScheduledState; label: string }[] = [
  { key: 'all', label: 'All scheduled' },
  { key: 'awaiting', label: 'Awaiting approval' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'sent', label: 'Sent' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'failed', label: 'Failed' },
];

export function ScheduledView({ rows, surface, agentHref, timeZone }: { rows: AgentScheduled[]; surface: AgentsSurface; agentHref: string; timeZone: string }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | ScheduledState>('all');
  const [order, setOrder] = useState<'asc' | 'desc'>('asc');
  const [open, setOpen] = useState<AgentScheduled | null>(null);
  const q = norm(query);
  const filtered = rows.filter((r) => (filter === 'all' || r.state === filter) && (!q || [r.title, r.kind, r.card?.contact?.name].some((v) => norm(v).includes(q))));
  const shown = order === 'asc' ? filtered : [...filtered].reverse();
  return (
    <>
      <Controls
        query={query}
        setQuery={setQuery}
        placeholder="Search scheduled work or people"
        end={
          <select className={s.nativeSelect} aria-label="Sort" value={order} onChange={(e) => setOrder(e.target.value as 'asc' | 'desc')}>
            <option value="asc">Waiting and soonest first</option>
            <option value="desc">Oldest first</option>
          </select>
        }
      >
        <Filters label="Filter scheduled work" value={filter} options={SCHEDULED_FILTERS} onChange={setFilter} />
      </Controls>
      <div className={s.list}>
        {shown.length === 0 ? <Empty>Nothing scheduled matches this.</Empty> : null}
        {shown.map((r) => (
          <button key={r.key} type="button" className={s.row} onClick={() => setOpen(r)}>
            <span className={s.rowMain}>
              <span className={s.rowTitleLine}>
                <span className={s.itemTitle}>{r.title}</span>
                <span className={s.typeTag}>{r.source === 'routine' ? 'Routine' : 'Card'}</span>
              </span>
              <span className={s.itemText}>{r.card?.contact?.name ? `For ${r.card.contact.name}` : r.kind}</span>
              <span className={s.itemText}>{r.at ? shortWhen(r.at, timeZone) : '—'}</span>
            </span>
            <span className={s.rowRight}>
              <span className={`${hub.chip} ${scheduledTone(r.state)}`}>{SCHEDULED_WORDS[r.state]}</span>
              <span className={s.glyph} aria-hidden>
                chevron_right
              </span>
            </span>
          </button>
        ))}
      </div>
      {open ? <ScheduledDialog item={open} surface={surface} base={agentHref} timeZone={timeZone} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

// ── Reminders ──────────────────────────────────────────

const REMINDER_FILTERS: readonly { key: 'all' | HubRecommendation['priority']; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'high', label: 'Urgent' },
  { key: 'medium', label: 'Review' },
  { key: 'low', label: 'When you can' },
];
const RANK = { high: 0, medium: 1, low: 2 } as const;

export function RemindersView({ rows, surface, agentSlug }: { rows: HubRecommendation[]; surface: AgentsSurface; agentSlug: string }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | HubRecommendation['priority']>('all');
  const [order, setOrder] = useState<'priority' | 'recent'>('priority');
  const [open, setOpen] = useState<HubRecommendation | null>(null);
  const q = norm(query);
  const shown = rows
    .filter((r) => (filter === 'all' || r.priority === filter) && (!q || [r.title, r.detail, r.contactName, r.label].some((v) => norm(v).includes(q))))
    .sort((a, b) => (order === 'priority' ? RANK[a.priority] - RANK[b.priority] : 0) || b.createdAt.getTime() - a.createdAt.getTime());
  return (
    <>
      <Controls
        query={query}
        setQuery={setQuery}
        placeholder="Search reminders or people"
        end={
          <select className={s.nativeSelect} aria-label="Sort reminders" value={order} onChange={(e) => setOrder(e.target.value as 'priority' | 'recent')}>
            <option value="priority">Urgent first</option>
            <option value="recent">Most recent</option>
          </select>
        }
      >
        <Filters label="Filter reminders" value={filter} options={REMINDER_FILTERS} onChange={setFilter} />
      </Controls>
      <div className={s.list}>
        {shown.length === 0 ? <Empty>No reminders match this.</Empty> : null}
        {shown.map((r) => (
          <button key={r.id} type="button" className={s.row} onClick={() => setOpen(r)}>
            <span className={s.rowMain}>
              <span className={s.rowTitleLine}>
                <span className={s.itemTitle}>{r.title}</span>
                <span className={`${hub.chip} ${priorityTone(r.priority)}`}>{PRIORITY_WORDS[r.priority]}</span>
              </span>
              <span className={s.itemText}>{r.detail}</span>
              <span className={s.itemText}>{[r.contactName, r.label].filter(Boolean).join(' · ')}</span>
            </span>
            <span className={s.glyph} aria-hidden>
              chevron_right
            </span>
          </button>
        ))}
      </div>
      {open ? <ReminderDialog item={open} surface={surface} agentSlug={agentSlug} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

// ── Routines ───────────────────────────────────────────

const ROUTINE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'on', label: 'Active (ON)' },
  { key: 'off', label: 'Paused (OFF)' },
] as const;

/** The design's Create Routine form, in words for the agent's chat: the chat proposes it as a card, and nothing repeats until it is approved. */
export function routineInstruction(f: { name: string; what: string; who: string; often: string; when: string; permission: string }): string {
  return [
    `Set up a routine${f.name ? ` called “${f.name}”` : ''}: ${f.what}`,
    f.who ? `Send it to: ${f.who}.` : '',
    `How often: ${f.often}${f.when ? `, ${f.when}` : ''}.`,
    f.permission ? `Sending: ${f.permission}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function RoutinesView({ rows, agentHref, agentName, timeZone }: { rows: AutomationRow[]; agentHref: string; agentName: string; timeZone: string }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<(typeof ROUTINE_FILTERS)[number]['key']>('all');
  const [creating, setCreating] = useState(false);
  const q = norm(query);
  const shown = rows.filter((r) => (filter === 'all' || (filter === 'on') === (r.state === 'active')) && (!q || [r.name, r.what, r.when].some((v) => norm(v).includes(q))));

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = routineInstruction({
      name: String(f.get('name') ?? '').trim(),
      what: String(f.get('what') ?? '').trim(),
      who: String(f.get('who') ?? '').trim(),
      often: String(f.get('often') ?? 'Weekly'),
      when: String(f.get('when') ?? '').trim(),
      permission: String(f.get('permission') ?? ''),
    });
    router.push(`${agentHref}?ask=${encodeURIComponent(text)}`);
  }

  return (
    <>
      <Controls
        query={query}
        setQuery={setQuery}
        placeholder="Search routines"
        end={
          <button type="button" className={`${hub.btnFill} ${hub.btnPrimary}`} onClick={() => setCreating(true)}>
            <span className={hub.i} style={{ fontSize: 16 }} aria-hidden="true">add</span> Create Routine
          </button>
        }
      >
        <Filters label="Filter routines" value={filter} options={ROUTINE_FILTERS} onChange={setFilter} />
      </Controls>
      {shown.length === 0 ? <Empty>{rows.length ? 'No routines match this.' : `Nothing repeats yet. Create a routine and ${agentName} sets it up with you.`}</Empty> : null}
      <div className={s.routineGrid}>
        {shown.map((r) => (
          <article key={r.key} className={s.routineCard}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className={s.itemTop}>
                <Link href={`${agentHref}/routines/${encodeURIComponent(r.key)}`} className={s.itemTitle}>
                  {r.name}
                </Link>
                <span className={s.pills} style={{ alignItems: 'center' }}>
                  <span className={`${hub.chip} ${r.state === 'active' ? hub.toneOk : hub.toneQuiet}`}>{r.state === 'active' ? 'ON' : 'OFF'}</span>
                  <RoutineToggle row={r} />
                </span>
              </div>
              <p className={s.itemText}>{r.what}</p>
              {r.note ? <p className={s.itemText}>{r.note}</p> : null}
            </div>
            <div className={s.routineFoot}>
              <span className={s.dl}>
                <span>
                  {r.when}
                  {r.owner ? ` · ${r.owner}` : ''}
                </span>
                <strong className={s.itemText} style={{ color: 'var(--on-surface)' }}>
                  {r.state === 'active' ? (r.nextAt ? `Next run · ${shortWhen(new Date(r.nextAt), timeZone)}` : 'On') : 'Paused'}
                </strong>
              </span>
              <Link href={`${agentHref}/routines/${encodeURIComponent(r.key)}`} className={s.viewAll}>
                Details &amp; history →
              </Link>
            </div>
          </article>
        ))}
      </div>

      {creating ? (
        <div role="presentation" className={hub.backdrop} onMouseDown={(e) => e.target === e.currentTarget && setCreating(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="create-routine-title" className={hub.modal}>
            <header className={hub.modalHead}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className={s.eyebrow}>New routine</span>
                <h2 id="create-routine-title" className={hub.modalTitle}>
                  Create Routine
                </h2>
              </div>
              <button type="button" aria-label="Close" className={hub.roundBtn} onClick={() => setCreating(false)}>
                <span className={`${hub.i} ${hub.i18}`} aria-hidden="true">close</span>
              </button>
            </header>
            <form onSubmit={submit} style={{ display: 'contents' }}>
              <div className={hub.modalBody}>
                <div className={s.note}>
                  {agentName} sets this up in its chat and shows it to you as a card. Nothing repeats until you approve it.
                </div>
                <div className={s.formGrid}>
                  <label className={`${s.field} ${s.span2}`}>
                    <span className={s.label}>Routine name</span>
                    <input name="name" className={s.fieldInput} placeholder="Weekly market update" maxLength={80} />
                  </label>
                  <label className={`${s.field} ${s.span2}`}>
                    <span className={s.label}>What it should do</span>
                    <textarea name="what" required className={s.textarea} rows={3} maxLength={600} placeholder="Send my buyers list the weekly listings email template." />
                  </label>
                  <label className={`${s.field} ${s.span2}`}>
                    <span className={s.label}>Who it is for</span>
                    <input name="who" className={s.fieldInput} placeholder="A saved list, or names" maxLength={200} />
                  </label>
                  <label className={s.field}>
                    <span className={s.label}>Frequency</span>
                    <select name="often" className={s.fieldInput} defaultValue="Weekly">
                      <option>Daily</option>
                      <option>Weekly</option>
                      <option>Monthly</option>
                    </select>
                  </label>
                  <label className={s.field}>
                    <span className={s.label}>Day &amp; time</span>
                    <input name="when" className={s.fieldInput} defaultValue="Monday, 9:00 AM" maxLength={60} />
                  </label>
                  <label className={`${s.field} ${s.span2}`}>
                    <span className={s.label}>Sending permission</span>
                    <select name="permission" className={s.fieldInput} defaultValue="approve it once, then it sends by itself">
                      <option value="approve it once, then it sends by itself">Approve once, then it sends by itself</option>
                      <option value="draft only, I send each one">Draft only, I send each one</option>
                    </select>
                  </label>
                </div>
              </div>
              <footer className={hub.modalFoot}>
                <button type="button" className={hub.btn} onClick={() => setCreating(false)}>
                  Cancel
                </button>
                <button type="submit" className={`${hub.btnFill} ${hub.btnPrimary}`}>
                  Set it up in the chat
                </button>
              </footer>
            </form>
          </section>
        </div>
      ) : null}
    </>
  );
}
