'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import type { ConsumerSkillKey } from '@repo/core/consumer-skills/catalog';
import { agentGlyph, agentIcon } from '../../../components/agent-icons';
import { Glyph, Icon } from '../../../components/icons';
import { InfoPanel } from '../../../components/info-panel';
import styles from '../../../components/sidebar.module.css';
import type { ScheduledData, ScheduledRow } from '../../../lib/scheduled';
import { deleteScheduledAction, switchScheduledAction, undoScheduledAction, type ScheduledResult } from '../../../lib/scheduled-actions';
import { SkillSwitch } from '../account/skills/skill-switch';

/** The agent a chat was opened with (`/chat?agent=…`, or stored on the thread), resolved on the server (page.tsx). */
export type ChatAgent = {
  key: ConsumerSkillKey;
  name: string;
  description: string;
  group: string;
  kind: 'answers' | 'acts';
  /** Scheduled tasks (ADR 0115): the chat that sets up whatever runs by itself, with any of the agents. */
  scheduler: boolean;
  /** Running for this person right now. */
  on: boolean;
  /** The buyer's own switch; null signed out, when there is no switch to show. */
  chosen: boolean | null;
  /** Where its work is done, when the guide has no tool for it. */
  page: { href: string; label: string } | null;
  /** Works only signed in. */
  account: boolean;
  /** Can put its own work on a schedule. */
  schedules: boolean;
};

export type PanelThread = { id: string; title: string; agentKey: string | null; group: string };

/** The reference's Library headings, from the day groups the page already worked out on the server (page.tsx). */
const LIBRARY_GROUPS = ['Today', 'This week', 'Older'] as const;
const libraryGroup = (group: string) => (group === 'Today' ? 'Today' : group === 'Yesterday' || group === 'Previous 7 days' ? 'This week' : 'Older');

/**
 * The right-hand panel of an agent's chat and of Scheduled tasks (ADR 0115). Activity: what ran, newest first, by day.
 * Library: what is set up, each with its switch, then past chats. Details: the open task, or what this page does.
 */
export function AgentPanel({
  agent,
  data,
  onData,
  threads,
  activeThread,
  tab,
  onTab,
  selected,
  onSelect,
  docked,
  open,
  onClose,
}: {
  agent: ChatAgent;
  data: ScheduledData;
  onData: (data: ScheduledData) => void;
  /** This agent's past chats. */
  threads: PanelThread[];
  activeThread: string | null;
  tab: string;
  onTab: (tab: string) => void;
  /** The task whose details are open. */
  selected: string | null;
  onSelect: (id: string | null) => void;
  docked: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const glyph = agentGlyph(agent.key);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // The switch moves when it is pressed; the server's answer, or its refusal, decides where it stays.
  const [flipped, setFlipped] = useState<string | null>(null);
  const run = (action: () => Promise<ScheduledResult>) =>
    start(async () => {
      setError(null);
      const r = await action();
      setFlipped(null);
      if (r.ok) onData(r.data);
      else setError(r.error);
    });
  const show = (id: string) => {
    onSelect(id);
    onTab('details');
  };

  const on = data.items.filter((i) => i.on);
  const off = data.items.filter((i) => !i.on);
  const item = data.items.find((i) => i.id === selected) ?? null;
  const next = on.filter((i) => i.next).slice(0, 2);

  const toggle = (i: ScheduledRow) =>
    i.done ? null : (
      <button type="button" role="switch" aria-checked={i.on !== (flipped === i.id)} aria-label={i.name} disabled={pending} className={styles.infoSwitch} onClick={() => {
        setFlipped(i.id);
        run(() => switchScheduledAction(agent.key, i.kind, i.id, !i.on));
      }} />
    );
  const row = (i: ScheduledRow) => (
    <li key={i.id} className={styles.infoItem}>
      <div>
        <button type="button" className={styles.infoName} title={i.name} onClick={() => show(i.id)}>
          {i.name}
        </button>
        <p className={styles.infoSub} title={i.when}>
          {i.done ? i.status : i.when}
        </p>
      </div>
      {toggle(i)}
    </li>
  );

  const activity = (
    <>
      {next.length ? (
        <section className={styles.infoGroup}>
          <div className={styles.infoHeadRow}>
            <h3 className={styles.infoGroupTitle} style={{ margin: 0 }}>
              Scheduled ({on.length})
            </h3>
            <button type="button" className={`${styles.infoName} ${styles.infoTime}`} onClick={() => onTab('library')}>
              View all →
            </button>
          </div>
          <ul className={styles.infoCard}>
            {next.map((i) => (
              <li key={i.id} className={styles.infoItem}>
                <div>
                  <button type="button" className={styles.infoName} title={i.name} onClick={() => show(i.id)}>
                    {i.name}
                  </button>
                  <p className={styles.infoSub}>Next: {i.next}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {data.days.map(({ day, rows }) => (
        <section key={day} className={styles.infoGroup}>
          <h3 className={styles.infoGroupTitle}>{day}</h3>
          <ul className={styles.infoCard}>
            {rows.map((a) => (
              <li key={a.id} className={styles.infoItem}>
                <div>
                  {a.href ? (
                    <a href={a.href} className={styles.infoName} title={a.name}>
                      {a.name}
                    </a>
                  ) : (
                    <span className={styles.infoName} title={a.name} style={{ cursor: 'default' }}>
                      {a.name}
                    </span>
                  )}
                  <p className={styles.infoNote}>{a.text}</p>
                </div>
                {a.undo ? (
                  <button type="button" className={styles.infoButton} disabled={pending} onClick={() => run(() => undoScheduledAction(agent.key, a.id))}>
                    Undo
                  </button>
                ) : null}
                <span className={styles.infoTime}>{a.time}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {data.days.length ? null : (
        <p className={styles.infoNote} style={{ marginTop: next.length ? '0.75rem' : 0 }}>
          {on.length
            ? 'Nothing has run yet. Each result shows here, the newest at the top.'
            : agent.scheduler || agent.schedules
              ? 'Nothing runs by itself yet. When something does, each result shows here, the newest at the top.'
              : `${agent.name} answers when you ask. Its work cannot be put on a schedule, so nothing runs here by itself.`}
        </p>
      )}
    </>
  );

  const library = (
    <>
      {[
        { title: agent.scheduler ? `On (${on.length} of ${data.max})` : 'Scheduled, on', rows: on },
        { title: 'Off', rows: off },
      ].map((g) =>
        g.rows.length ? (
          <section key={g.title} className={styles.infoGroup}>
            <h3 className={styles.infoGroupTitle}>{g.title}</h3>
            <ul className={styles.infoCard}>{g.rows.map(row)}</ul>
          </section>
        ) : null,
      )}
      {LIBRARY_GROUPS.map((heading) => {
        const rows = threads.filter((t) => libraryGroup(t.group) === heading);
        return rows.length ? (
          <section key={heading} className={styles.infoGroup}>
            <h3 className={styles.infoGroupTitle}>{data.items.length ? `Chats, ${heading.toLowerCase()}` : heading}</h3>
            <ul className={styles.infoCard}>
              {rows.map((t) => (
                <li key={t.id}>
                  <Link href={`/chat?thread=${t.id}`} onClick={onClose} title={t.title} aria-current={t.id === activeThread ? 'page' : undefined}>
                    <Glyph name="chat_bubble" className="size-[17px]" />
                    <span>{t.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null;
      })}
      {data.items.length || threads.length ? null : (
        <p className={styles.infoNote}>
          {agent.scheduler ? 'No scheduled tasks yet. Say what you want done and when, and it is kept here with its chat.' : `No chats with ${agent.name} yet. Ask it something and the chat is kept here.`}
        </p>
      )}
    </>
  );

  const about = (
    <div className={styles.infoCard}>
      <p className={styles.infoLabel} style={{ marginTop: '0.25rem' }}>
        What it does
      </p>
      <p className="m-0">{agent.description}</p>
      {agent.scheduler ? (
        <ul className="m-0 mt-3 grid gap-1.5 pl-4">
          <li>On a clock: once, every day, every week, or every few hours.</li>
          <li>When something happens to a home you follow: a price cut, a sale, a new open home.</li>
          <li>With one agent or several, up to four steps in one task.</li>
          <li>{data.max} can be on at one time. It never writes to an agent.</li>
        </ul>
      ) : (
        <p className={styles.infoNote} style={{ marginTop: '0.75rem' }}>
          {agent.schedules ? 'You can also ask for its work regularly, like “every morning at 6”.' : 'Its work cannot be put on a schedule.'}
        </p>
      )}
      <div className={styles.infoRow}>
        <div>
          <p className={styles.infoLabel}>{agent.scheduler ? 'Scheduled tasks' : agent.group}</p>
          <p className="m-0">{agent.scheduler ? 'Runs by itself' : agent.kind === 'acts' ? 'Acts for you' : 'Answers your questions'}</p>
        </div>
        {agent.chosen === null ? null : <SkillSwitch skillKey={agent.key} name={agent.name} on={agent.chosen} />}
      </div>
      <p className={styles.infoNote} style={{ marginTop: '1rem' }}>
        {agent.chosen === null
          ? agent.account
            ? `${agent.name} needs an account. `
            : 'Sign in to switch it on or off. '
          : !agent.on
            ? 'It is off, so it does nothing until you switch it on. '
            : agent.scheduler
              ? ''
              : `Here ${agent.name} does only its own work. For anything else, use New search. `}
        {agent.chosen === null ? (
          <Link href={`/login?next=${encodeURIComponent(`/chat?agent=${agent.key}`)}`} className={styles.infoLink}>
            Sign in
          </Link>
        ) : agent.scheduler ? null : (
          <Link href="/account/skills" className={styles.infoLink}>
            All agents
          </Link>
        )}
      </p>
    </div>
  );

  const details = item ? (
    <div className={styles.infoCard}>
      <div className={styles.infoHeadRow} style={{ marginTop: '0.25rem' }}>
        <b className="min-w-0 font-semibold">{item.name}</b>
        {toggle(item)}
      </div>
      <p className={styles.infoNote}>{item.status}</p>
      {item.asked ? (
        <>
          <p className={styles.infoLabel} style={{ marginTop: '0.75rem' }}>
            You asked for
          </p>
          <p className="m-0">&ldquo;{item.asked}&rdquo;</p>
        </>
      ) : null}
      <p className={styles.infoLabel} style={{ marginTop: '0.75rem' }}>
        What it does
      </p>
      <ul className="m-0 grid list-none gap-1.5 p-0">
        {item.does.map((s) => (
          <li key={s.text} className="flex gap-2">
            <Icon name={agentIcon(s.agentKey)} className="mt-0.5 size-4" />
            <span>
              <b className="font-medium">{s.agent}</b>
              <br />
              {s.text}
            </span>
          </li>
        ))}
      </ul>
      {item.area ? (
        <>
          <p className={styles.infoLabel} style={{ marginTop: '0.75rem' }}>
            Where
          </p>
          <p className="m-0 first-letter:uppercase">{item.area}</p>
        </>
      ) : null}
      <p className={styles.infoLabel} style={{ marginTop: '0.75rem' }}>
        When
      </p>
      <p className="m-0">{item.when}</p>
      {item.next ? <p className={styles.infoNote}>Next: {item.next}</p> : null}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {item.threadId && item.threadId !== activeThread ? (
          <Link href={`/chat?thread=${item.threadId}`} className={styles.infoButton}>
            Open chat
          </Link>
        ) : null}
        {item.kind === 'task' ? (
          <Link href={`/account/tasks/${item.id}`} className={styles.infoButton}>
            Reports
          </Link>
        ) : null}
        <button
          type="button"
          className={styles.infoButton}
          disabled={pending}
          onClick={() => {
            if (window.confirm(`Delete “${item.name}” and its results? This cannot be undone.`)) run(() => deleteScheduledAction(agent.key, item.kind, item.id));
          }}
        >
          Delete
        </button>
      </div>
      <button type="button" className={`${styles.infoName} ${styles.infoNote}`} style={{ marginTop: '0.75rem' }} onClick={() => onSelect(null)}>
        About {agent.name}
      </button>
    </div>
  ) : (
    about
  );

  const alert = error ? (
    <p role="alert" className="m-0 mb-2 text-danger">
      {error}
    </p>
  ) : null;
  const withAlert = (content: React.ReactNode) => (
    <>
      {alert}
      {content}
    </>
  );

  return (
    <InfoPanel
      title={agent.name}
      icon={agent.scheduler ? <Glyph name="hub" className="size-[18px]" /> : glyph ? <Glyph name={glyph} className="size-[18px]" /> : <Icon name={agentIcon(agent.key)} className="size-[18px]" />}
      docked={docked}
      open={open}
      onClose={onClose}
      tab={tab}
      onTab={onTab}
      tabs={[
        { id: 'activity', label: 'Activity', content: withAlert(activity) },
        { id: 'library', label: 'Library', content: withAlert(library) },
        { id: 'details', label: 'Details', content: withAlert(details) },
      ]}
    />
  );
}
