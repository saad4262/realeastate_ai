'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { AgentIntelligence, AgentScheduled, AgentUpcoming } from '@repo/core/ai-agents';
import type { HubRecommendation } from '@repo/core/live-hub';
import hub from '../live-hub/live-hub.module.css';
import { dayParts, priorityTone, PRIORITY_WORDS, ReminderDialog, scheduledTone, SCHEDULED_WORDS, ScheduledDialog, shortWhen, UpcomingDialog, upcomingTone, UPCOMING_WORDS, weekdayTime } from './dialogs';
import { RoutineToggle } from './routine-toggle';
import type { AgentsSurface } from './paths';
import s from './ai-agents.module.css';

const SHOWN = 2;

type Open = { kind: 'upcoming'; item: AgentUpcoming } | { kind: 'scheduled'; item: AgentScheduled } | { kind: 'reminder'; item: HubRecommendation } | null;

function Head({ icon, title, count, href }: { icon: string; title: string; count: number; href: string }) {
  return (
    <div className={s.sectionHead}>
      <h2 className={s.sectionTitle}>
        <span className={s.glyph} aria-hidden>
          {icon}
        </span>
        {title}
        <span className={s.count}>{count}</span>
      </h2>
      <Link href={href} className={s.viewAll}>
        View All →
      </Link>
    </div>
  );
}

/**
 * "Intelligence · Live agent overview" (ADR 0132; mock agent-open.html): the agent's four sections, two of each, every
 * row opening its popup and every section its View All page. All rows came from the server (core/ai-agents).
 */
export function IntelligencePanel({ surface, base, agentSlug, data, timeZone }: { surface: AgentsSurface; base: string; agentSlug: string; data: AgentIntelligence; timeZone: string }) {
  const [open, setOpen] = useState<Open>(null);
  const href = (section: string) => `${base}/${agentSlug}/${section}`;
  const ahead = data.scheduled.filter((r) => r.state === 'awaiting' || r.state === 'scheduled' || r.state === 'running');
  const close = () => setOpen(null);

  return (
    <aside className={s.side} aria-label="Intelligence">
      <div className={s.sideHead}>
        <span className={s.sideTitle}>Intelligence</span>
        <span className={s.sideSub}>Live agent overview</span>
      </div>

      <section className={s.section}>
        <Head icon="calendar_today" title="Upcoming" count={data.upcoming.length} href={href('upcoming')} />
        {data.upcoming.length === 0 ? <p className={s.sideEmpty}>Nothing booked ahead. Meetings and appointments show here.</p> : null}
        {data.upcoming.slice(0, SHOWN).map((u) => {
          const d = dayParts(u.startsAt, u.timezone || timeZone);
          return (
            <button key={u.id} type="button" className={s.item} onClick={() => setOpen({ kind: 'upcoming', item: u })}>
              <span className={s.dateBox}>
                <span className={s.dateDay}>{d.day}</span>
                <span className={s.dateMon}>{d.mon}</span>
              </span>
              <span className={s.itemMain}>
                <span className={s.itemTitle}>{u.title}</span>
                <span className={s.itemText}>{[u.contactName, u.location ?? u.type].filter(Boolean).join(' · ')}</span>
                <span className={s.itemTop} style={{ alignItems: 'center' }}>
                  <span className={s.itemText}>{weekdayTime(u.startsAt, u.timezone || timeZone)}</span>
                  <span className={`${hub.chip} ${upcomingTone(u.status)}`}>{UPCOMING_WORDS[u.status] ?? u.status}</span>
                </span>
              </span>
            </button>
          );
        })}
      </section>

      <section className={s.section}>
        <Head icon="schedule_send" title="Scheduled" count={ahead.length} href={href('scheduled')} />
        {ahead.length === 0 ? <p className={s.sideEmpty}>Nothing waiting or set for later. Work this agent schedules shows here.</p> : null}
        {ahead.slice(0, SHOWN).map((r) => (
          <button key={r.key} type="button" className={s.item} onClick={() => setOpen({ kind: 'scheduled', item: r })}>
            <span className={s.itemMain}>
              <span className={s.itemTop}>
                <span className={s.itemTitle}>{r.title}</span>
                <span className={s.typeTag}>{r.source === 'routine' ? 'Routine' : 'Card'}</span>
              </span>
              {r.card?.contact?.name ? <span className={s.itemText}>For {r.card.contact.name}</span> : <span className={s.itemText}>{r.kind}</span>}
              <span className={s.itemFoot}>
                <span>{r.at ? shortWhen(r.at, timeZone) : '—'}</span>
                <span className={`${hub.chip} ${scheduledTone(r.state)}`}>{SCHEDULED_WORDS[r.state]}</span>
              </span>
            </span>
          </button>
        ))}
      </section>

      <section className={s.section}>
        <Head icon="notifications" title="Reminders" count={data.reminders.length} href={href('reminders')} />
        {data.reminders.length === 0 ? <p className={s.sideEmpty}>No reminders right now. What this agent spots for you shows here.</p> : null}
        {data.reminders.slice(0, SHOWN).map((r) => (
          <button key={r.id} type="button" className={s.item} onClick={() => setOpen({ kind: 'reminder', item: r })}>
            <span className={s.itemMain}>
              <span className={s.itemTop}>
                <span className={s.itemTitle}>{r.title}</span>
                <span className={`${hub.chip} ${priorityTone(r.priority)}`}>{PRIORITY_WORDS[r.priority]}</span>
              </span>
              <span className={s.itemText}>{r.detail}</span>
              <span className={s.itemFoot}>
                <span>{r.contactName ?? r.label}</span>
                <strong>{r.label}</strong>
              </span>
            </span>
          </button>
        ))}
      </section>

      <section className={s.section}>
        <Head icon="autorenew" title="Routines" count={data.routines.length} href={href('routines')} />
        {data.routines.length === 0 ? <p className={s.sideEmpty}>Nothing repeats yet. Ask this agent to do something every week and it shows here.</p> : null}
        {data.routines.slice(0, SHOWN).map((r) => (
          <div key={r.key} className={s.item}>
            <span className={s.itemMain}>
              <span className={s.itemTop}>
                <Link href={`${base}/${agentSlug}/routines/${encodeURIComponent(r.key)}`} className={s.itemTitle}>
                  {r.name}
                </Link>
                <RoutineToggle row={r} />
              </span>
              <span className={s.itemText}>{r.when}</span>
              <span className={s.itemFoot}>
                <span>{r.state === 'active' ? (r.nextAt ? `Next · ${shortWhen(new Date(r.nextAt), timeZone)}` : 'On') : 'Paused'}</span>
                <span className={`${hub.chip} ${r.state === 'active' ? hub.toneOk : hub.toneQuiet}`}>{r.state === 'active' ? 'ON' : 'OFF'}</span>
              </span>
            </span>
          </div>
        ))}
      </section>

      {open?.kind === 'upcoming' ? <UpcomingDialog item={open.item} surface={surface} timeZone={timeZone} onClose={close} /> : null}
      {open?.kind === 'scheduled' ? <ScheduledDialog item={open.item} surface={surface} base={`${base}/${agentSlug}`} timeZone={timeZone} onClose={close} /> : null}
      {open?.kind === 'reminder' ? <ReminderDialog item={open.item} surface={surface} agentSlug={agentSlug} onClose={close} /> : null}
    </aside>
  );
}
