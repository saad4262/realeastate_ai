import Link from 'next/link';
import { LocalTime } from '@repo/ui';
import type { BoardMeeting, BoardReminder, BoardTask } from '@repo/core/automation-agent';
import type { AutomationRow } from '@repo/core/recurring';
import { AutomationSwitch } from '@/components/automations/automation-controls';
import styles from './automation-agent.module.css';

/** One row of each of the Automation Agent's four lists (ADR 0131), shared by its panel and its pages. No hooks: both may render it. */

export const AGENT_VIEWS = ['upcoming', 'scheduled', 'reminders', 'routines'] as const;
export type AgentView = (typeof AGENT_VIEWS)[number];
export const VIEW_FACE: Readonly<Record<AgentView, { title: string; icon: string }>> = {
  upcoming: { title: 'Upcoming', icon: 'calendar_today' },
  scheduled: { title: 'Scheduled', icon: 'schedule_send' },
  reminders: { title: 'Reminders', icon: 'notifications' },
  routines: { title: 'Routines', icon: 'autorenew' },
};

const TASK_STATE: Readonly<Record<string, { text: string; tone?: 'good' | 'warn' | 'bad' }>> = {
  active: { text: 'Running' },
  done: { text: 'Done', tone: 'good' },
  failed: { text: 'Failed', tone: 'bad' },
  cancelled: { text: 'Stopped' },
  expired: { text: 'Expired' },
};

export function reminderState(r: BoardReminder): { text: string; tone?: 'good' | 'warn' | 'bad' } {
  if (r.status === 'due') return r.overdue ? { text: 'Overdue', tone: 'warn' } : { text: 'Due' };
  if (r.status === 'done') return { text: 'Done', tone: 'good' };
  return r.status === 'failed' ? { text: 'Failed', tone: 'bad' } : { text: 'Cancelled' };
}

function DateTile({ iso, timezone }: { iso: string; timezone: string }) {
  const d = new Date(iso);
  const zone = (o: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat('en-AU', { ...o, timeZone: timezone }).format(d);
    } catch {
      return new Intl.DateTimeFormat('en-AU', o).format(d);
    }
  };
  return (
    <span className={styles.date} aria-hidden>
      <span className={styles.dateDay}>{zone({ day: 'numeric' })}</span>
      <span className={styles.dateMonth}>{zone({ month: 'short' })}</span>
    </span>
  );
}

const When = ({ iso }: { iso: string }) => (
  <time dateTime={iso}>
    <LocalTime iso={iso} style="full" />
  </time>
);

export function MeetingCard({ m, href }: { m: BoardMeeting; href: string }) {
  return (
    <Link href={href} className={styles.card}>
      <span className={styles.cardMain}>
        <DateTile iso={m.startsAt} timezone={m.timezone} />
        <span className={styles.cardText}>
          <span className={styles.cardTitle}>{m.title}</span>
          {m.who ? <span className={styles.line}>{m.who}</span> : null}
          <span className={styles.small}>
            <When iso={m.startsAt} />
            {m.place ? ` · ${m.place}` : ''}
          </span>
        </span>
      </span>
      <span className={styles.cardEnd}>
        <span className={styles.badge} data-tone={m.rescheduled ? 'warn' : 'good'}>
          {m.rescheduled ? 'Rescheduled' : m.type}
        </span>
        <span className={styles.glyph} aria-hidden>
          chevron_right
        </span>
      </span>
    </Link>
  );
}

export function TaskCard({ t, href }: { t: BoardTask; href: string }) {
  const state = TASK_STATE[t.status] ?? { text: t.status };
  return (
    <Link href={href} className={styles.card}>
      <span className={styles.cardText}>
        <span className={styles.cardTitle}>
          {t.title}
          <span className={styles.badge}>
            {t.total} {t.total === 1 ? 'step' : 'steps'}
          </span>
        </span>
        <span className={styles.small}>
          {t.nextAt ? (
            <>
              Next step <When iso={t.nextAt} />
            </>
          ) : t.finishedAt ? (
            <>
              Ended <When iso={t.finishedAt} />
            </>
          ) : (
            'Waiting for its next step'
          )}
          {t.owner ? ` · ${t.owner}` : ''}
        </span>
        {t.error ? <span className={styles.small}>{t.error}</span> : null}
      </span>
      <span className={styles.cardEnd}>
        <span className={styles.progress}>
          <span className={styles.small}>
            {t.done} of {t.total} done · {t.percent}%
          </span>
          <span className={styles.track} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={t.percent} aria-label={`${t.title}: ${t.percent}% done`}>
            <span className={styles.fill} style={{ width: `${t.percent}%` }} />
          </span>
        </span>
        <span className={styles.badge} data-tone={state.tone}>
          {state.text}
        </span>
      </span>
    </Link>
  );
}

export function ReminderCard({ r, href }: { r: BoardReminder; href: string }) {
  const state = reminderState(r);
  return (
    <Link href={href} className={styles.card}>
      <span className={styles.cardText}>
        <span className={styles.cardTitle}>{r.text}</span>
        <span className={styles.small}>
          {r.at ? <When iso={r.at} /> : 'After the step before it'}
          {r.owner ? ` · ${r.owner}` : ''}
        </span>
      </span>
      <span className={styles.cardEnd}>
        <span className={styles.badge} data-tone={state.tone}>
          {state.text}
        </span>
        <span className={styles.glyph} aria-hidden>
          chevron_right
        </span>
      </span>
    </Link>
  );
}

export function RoutineCard({ r, href }: { r: AutomationRow; href: string }) {
  const on = r.state === 'active';
  return (
    <article className={styles.routine}>
      <div className={styles.routineHead}>
        <Link href={href} className={styles.cardTitle}>
          {r.name}
        </Link>
        <span className={styles.cardEnd}>
          <span className={styles.badge} data-tone={on ? 'good' : undefined}>
            {on ? 'ON' : r.state === 'finished' ? 'Finished' : 'OFF'}
          </span>
          {r.source !== 'task' && r.state !== 'finished' ? <AutomationSwitch source={r.source} id={r.id} name={r.name} on={on} disabled={!r.canToggle} className={styles.switch ?? ''} /> : null}
        </span>
      </div>
      <p className={styles.line}>{r.what}</p>
      <div className={styles.routineFoot}>
        <span className={styles.cardText}>
          <span className={styles.small}>
            {r.skill} · {r.when}
            {r.owner ? ` · ${r.owner}` : ''}
          </span>
          <span className={styles.small}>
            {on && r.nextAt ? (
              <>
                Next run <When iso={r.nextAt} />
              </>
            ) : on ? (
              'On'
            ) : (
              (r.note ?? 'Paused')
            )}
          </span>
        </span>
        <Link href={href} className={styles.link}>
          Details &amp; history →
        </Link>
      </div>
    </article>
  );
}
