'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { LocalTime } from '@repo/ui';
import type { AutomationBoard } from '@repo/core/automation-agent';
import { AutomationSwitch } from '@/components/automations/automation-controls';
import { reminderState, VIEW_FACE, type AgentView } from './board-items';
import styles from './automation-agent.module.css';

const SHOWN = 2;

/**
 * The Automation Agent's panel beside its chat (ADR 0131): what is coming up, what is scheduled and how far it has got, the
 * reminders, and the routines with their switches. Two of each, and "View all" opens the page. It reads again after each
 * answer (`version`), so a card just approved shows up, and every 30 seconds while the tab is visible.
 */
export function AutomationAgentPanel({ base, calendar, version }: { base: string; calendar: string; version: number }) {
  const [board, setBoard] = useState<AutomationBoard | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch('/api/automations?view=board', { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<AutomationBoard>) : null))
        .catch(() => null)
        .then((b) => {
          if (live && b) setBoard(b);
        });
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 30_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [version]);

  const upcoming = board?.meetings ?? [];
  const tasks = (board?.tasks ?? []).filter((t) => t.status === 'active');
  const reminders = (board?.reminders ?? []).filter((r) => r.status === 'due');
  const routines = board?.routines ?? [];

  return (
    <>
      <button type="button" className={styles.toggle} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={styles.glyph} aria-hidden>
          autorenew
        </span>
        Automations
      </button>
      <aside className={styles.side} data-open={open || undefined} data-chat-side aria-label="Automations">
        <div className={styles.sideHead}>
          <div>
            <p className={styles.eyebrow}>Automations</p>
            <p className={styles.sideTitle}>Live agent overview</p>
          </div>
          <button type="button" className={styles.close} aria-label="Close" onClick={() => setOpen(false)}>
            <span className={styles.glyph} aria-hidden>
              close
            </span>
          </button>
        </div>
        <div className={styles.sideBody}>
          <Section loaded={board !== null} view="upcoming" count={upcoming.length} href={`${base}/upcoming`} empty="Nothing booked.">
            {upcoming.slice(0, SHOWN).map((m) => (
              <Link key={m.id} href={calendar} className={styles.mini}>
                <span className={styles.miniRow}>
                  <span className={styles.cardTitle}>{m.title}</span>
                  <span className={styles.badge} data-tone={m.rescheduled ? 'warn' : 'good'}>
                    {m.rescheduled ? 'Rescheduled' : m.type}
                  </span>
                </span>
                <span className={styles.small}>
                  {m.who ? `${m.who} · ` : ''}
                  <LocalTime iso={m.startsAt} style="full" />
                </span>
              </Link>
            ))}
          </Section>

          <Section loaded={board !== null} view="scheduled" count={tasks.length} href={`${base}/scheduled`} empty="No task is running.">
            {tasks.slice(0, SHOWN).map((t) => (
              <Link key={t.key} href={`${base}/scheduled?open=${t.key}`} className={styles.mini}>
                <span className={styles.miniRow}>
                  <span className={styles.cardTitle}>{t.title}</span>
                  <span className={styles.badge}>{t.percent}%</span>
                </span>
                <span className={styles.track} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={t.percent} aria-label={`${t.title}: ${t.percent}% done`}>
                  <span className={styles.fill} style={{ width: `${t.percent}%` }} />
                </span>
                <span className={styles.small}>
                  {t.done} of {t.total} steps done
                  {t.nextAt ? (
                    <>
                      {' · next '}
                      <LocalTime iso={t.nextAt} style="short" />
                    </>
                  ) : null}
                </span>
              </Link>
            ))}
          </Section>

          <Section loaded={board !== null} view="reminders" count={reminders.length} href={`${base}/reminders`} empty="No reminder is due.">
            {reminders.slice(0, SHOWN).map((r) => {
              const state = reminderState(r);
              return (
                <Link key={r.id} href={`${base}/reminders?open=${r.taskKey}`} className={styles.mini}>
                  <span className={styles.miniRow}>
                    <span className={styles.cardTitle}>{r.text}</span>
                    <span className={styles.badge} data-tone={state.tone}>
                      {state.text}
                    </span>
                  </span>
                  {r.at ? (
                    <span className={styles.small}>
                      <LocalTime iso={r.at} style="full" />
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </Section>

          <Section loaded={board !== null} view="routines" count={routines.length} href={`${base}/routines`} empty="No routine yet. Ask me to set one up.">
            {routines.slice(0, SHOWN).map((r) => (
              <div key={r.key} className={styles.mini}>
                <span className={styles.miniRow}>
                  <Link href={`${base}/routines?open=${r.key}`} className={styles.cardTitle}>
                    {r.name}
                  </Link>
                  {r.state !== 'finished' ? <AutomationSwitch source={r.source} id={r.id} name={r.name} on={r.state === 'active'} disabled={!r.canToggle} className={styles.switch ?? ''} /> : null}
                </span>
                <span className={styles.small}>
                  {r.skill} · {r.when}
                </span>
              </div>
            ))}
          </Section>
        </div>
      </aside>
    </>
  );
}

function Section({ loaded, view, count, href, empty, children }: { loaded: boolean; view: AgentView; count: number; href: string; empty: string; children: ReactNode }) {
  const face = VIEW_FACE[view];
  return (
    <section className={styles.section} aria-label={face.title}>
      <div className={styles.sectionHead}>
        <h2 className={styles.sectionTitle}>
          <span className={styles.glyph} aria-hidden>
            {face.icon}
          </span>
          {face.title}
          <span className={styles.count}>{count}</span>
        </h2>
        <Link href={href} className={styles.link}>
          View all →
        </Link>
      </div>
      {count ? children : loaded ? <p className={styles.none}>{empty}</p> : null}
    </section>
  );
}
