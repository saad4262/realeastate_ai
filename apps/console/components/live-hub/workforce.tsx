'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useRef, useState, useTransition, type FormEvent } from 'react';
import { CHAT_SCOPE_FACE } from '@repo/core/assistant/chat-scopes';
import type { HubAgentStatus, HubAgentView, HubConnection, HubEventState } from '@repo/core/live-hub';
import { pauseHubAgentAction } from '@/lib/live-hub-actions';
import { FrameView } from '../assistant/assistant-panel';
import { RichText } from '../assistant/rich-text';
import { useAssistant } from '../assistant/use-assistant';
import { ago, clock } from './format';
import { STATUS } from './status';
import { useHubHref, useHubSurface } from './surface';
import { useHubToast } from './toast';
import s from './live-hub.module.css';

/**
 * "Your AI Workforce": the six agents (ADR 0130) — the Home's compact cards and side drawer, the tab's rows and its
 * workspace dialog. Every count is today's events; Pause switches the agent's skills off; Resume is on Skills;
 * "Ask" types the question into the assistant's box, where the person sends it.
 */

const STATE_WORDS: Record<HubEventState, string> = {
  done: 'Completed',
  running: 'Running',
  wait: 'Awaiting approval',
  todo: 'Scheduled',
  bad: 'Failed',
  cancelled: 'Cancelled',
};

type Props = { agents: HubAgentView[]; now: Date; timeZone: string; mayPause: boolean };

function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
}

function Bar({ agent, thick }: { agent: HubAgentView; thick?: boolean }) {
  return (
    <div
      className={`${s.track} ${thick ? s.trackThick : ''}`}
      role="progressbar"
      aria-valuenow={agent.progress}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${agent.name} progress`}
    >
      <div className={`${s.fill} ${STATUS[agent.status].fill}`} style={{ width: `${agent.progress}%` }} />
    </div>
  );
}

/** "Last run 2m ago", "Next scan 5:15 PM", or nothing today. */
function whenLine(a: HubAgentView, now: Date, timeZone: string): string {
  if (a.status === 'sleeping' && a.nextAt) return `Next run ${clock(a.nextAt, timeZone)}`;
  if (a.lastAt) return `Last run ${ago(a.lastAt, now, timeZone)}`;
  if (a.nextAt) return `Next run ${clock(a.nextAt, timeZone)}`;
  return 'Nothing yet today';
}

function usePause(agent: HubAgentView, done: () => void) {
  const router = useRouter();
  const toast = useHubToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function pause() {
    setError(null);
    start(async () => {
      const r = await pauseHubAgentAction(agent.key);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      toast(`${agent.name} paused`);
      done();
      router.refresh();
    });
  }
  return { pending, error, pause };
}

function PauseControl({ agent, mayPause, onDone, className }: { agent: HubAgentView; mayPause: boolean; onDone: () => void; className: string }) {
  const { pending, error, pause } = usePause(agent, onDone);
  const at = useHubHref();
  if (agent.status === 'paused' || agent.skillsOn === 0) {
    return (
      <Link href={at('/skills')} className={className} title="Switch its skills back on one by one, so nothing starts that you did not choose">
        Resume Agent
      </Link>
    );
  }
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={pending || !mayPause}
        title={mayPause ? `Switches off ${agent.skillsOn} skill${agent.skillsOn === 1 ? '' : 's'}` : 'Only someone who manages skills can pause an agent.'}
        onClick={pause}
      >
        Pause Agent
      </button>
      {error ? (
        <span role="alert" className={s.error}>
          {error}
        </span>
      ) : null}
    </>
  );
}

/* ── Home: compact cards + drawer ───────────────────────── */

export function WorkforceCompact({ agents, timeZone, mayPause }: Omit<Props, 'now'>) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open = agents.find((a) => a.key === openKey) ?? null;
  return (
    <>
      <div className={s.panel}>
        {agents.map((a) => (
          <button key={a.key} type="button" className={`${s.card} ${s.cardTight}`} style={{ textAlign: 'left' }} onClick={() => setOpenKey(a.key)}>
            <div className={s.cardTop}>
              <div className={s.cardName}>
                <span className={`${s.i} ${s.i17} ${s.metaIcon}`} aria-hidden="true">{a.icon}</span>
                <span className={s.agentName}>{a.name}</span>
              </div>
              <span className={`${s.chip} ${STATUS[a.status].chip}`}>{STATUS[a.status].label}</span>
            </div>
            <p className={`${s.rowTextVariant} ${s.truncate}`}>{a.task}</p>
            <Bar agent={a} />
          </button>
        ))}
      </div>
      {open ? <AgentDrawer agent={open} timeZone={timeZone} mayPause={mayPause} onClose={() => setOpenKey(null)} /> : null}
    </>
  );
}

function AgentDrawer({ agent, timeZone, mayPause, onClose }: { agent: HubAgentView; timeZone: string; mayPause: boolean; onClose: () => void }) {
  const at = useHubHref();
  useEscape(onClose);
  return (
    <>
      <div role="presentation" className={s.drawerBackdrop} onClick={onClose} />
      <aside aria-label="Agent Activity Details" className={s.drawer}>
        <div className={s.drawerScroll}>
          <div className={s.drawerHead}>
            <div className={s.cardName}>
              <span className={`${s.iconBox} ${s.iconBoxLg}`}>
                <span className={`${s.i} ${s.i20}`} aria-hidden="true">{agent.icon}</span>
              </span>
              <div className={s.stack} style={{ gap: 2 }}>
                <h3 className={s.rowTitle}>{agent.name}</h3>
                <span className={`${s.chip} ${STATUS[agent.status].chip}`} style={{ width: 'fit-content' }}>
                  {STATUS[agent.status].label}
                </span>
              </div>
            </div>
            <button type="button" aria-label="Close drawer" className={s.iconBtn} onClick={onClose}>
              <span className={`${s.i} ${s.i18}`} aria-hidden="true">close</span>
            </button>
          </div>

          <div className={s.drawerBody}>
            <div className={s.stack}>
              <span className={s.kicker}>Current Task</span>
              <p className={s.rowTitle}>{agent.task}</p>
              <p className={s.modalSummary}>{agent.job}</p>
            </div>

            <div className={s.progressBox}>
              <div className={s.progressHead}>
                <span>Progress</span>
                <span style={{ fontWeight: 600 }}>{agent.progress}%</span>
              </div>
              <Bar agent={agent} thick />
              <div className={s.grid2}>
                <div className={s.stat}>
                  <span className={s.statLabel}>Completed tasks</span>
                  <span className={s.statValue}>{agent.completed}</span>
                </div>
                <div className={s.stat}>
                  <span className={s.statLabel}>Remaining tasks</span>
                  <span className={s.statValue}>{agent.remaining}</span>
                </div>
              </div>
            </div>

            <div className={s.stackSm}>
              <span className={s.kicker}>Recent Activity History</span>
              <ul className={s.stackSm}>
                {agent.history.length === 0 ? <li className={s.notice}>Nothing done yet today.</li> : null}
                {agent.history.map((h) => (
                  <li key={`${h.at.getTime()}-${h.what}`} className={s.historyItem}>
                    <span className={s.historyTime}>{clock(h.at, timeZone)}</span>
                    <span>{h.what}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className={s.stack}>
              <span className={s.kicker}>Errors / Issues</span>
              <div className={`${s.notice} ${agent.error ? s.noticeBad : ''}`}>{agent.error ?? 'No active issues detected.'}</div>
            </div>
          </div>
        </div>

        <div className={s.drawerFoot}>
          <PauseControl agent={agent} mayPause={mayPause} onDone={onClose} className={s.btn!} />
          <Link href={at(`/live-hub/schedule?agent=${agent.key}`)} className={`${s.btnFill} ${s.btnBlue}`}>
            View Full History
          </Link>
        </div>
      </aside>
    </>
  );
}

/* ── The tab: rows + workspace dialog ───────────────────── */

const FILTERS: { value: 'all' | HubAgentStatus; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'working', label: 'Working' },
  { value: 'sleeping', label: 'Sleeping' },
  { value: 'awaiting', label: 'Awaiting Approval' },
  { value: 'paused', label: 'Paused' },
];

export function WorkforcePage({ agents, now, timeZone, mayPause }: Props) {
  const [filter, setFilter] = useState<'all' | HubAgentStatus>('all');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const shown = filter === 'all' ? agents : agents.filter((a) => a.status === filter);
  const open = agents.find((a) => a.key === openKey) ?? null;
  return (
    <>
      <div className={s.pageHead}>
        <div className={s.pageHeadText}>
          <h1 className={s.h1}>Your AI Workforce</h1>
          <p className={s.sub}>All autonomous AI agents configured across your agency workflows.</p>
        </div>
        <div className={s.headActions}>
          <div className={s.selectWrap}>
            <label htmlFor="agent-status-filter" className="sr-only">
              Filter agents by status
            </label>
            <select id="agent-status-filter" className={s.select} value={filter} onChange={(e) => setFilter(e.target.value as 'all' | HubAgentStatus)}>
              {FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <span className={`${s.i} ${s.i16} ${s.selectCaret}`} aria-hidden="true">expand_more</span>
          </div>
          <span className={`${s.badge} ${s.toneOk}`}>
            {shown.length} agent{shown.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      <section aria-label="AI workforce agents" className={s.panel}>
        {shown.length === 0 ? <p className={s.empty}>No agent is {FILTERS.find((f) => f.value === filter)?.label.toLowerCase()} right now.</p> : null}
        {shown.map((a) => (
          <article key={a.key} className={s.row}>
            <div className={`${s.rowMain} ${s.rowMainLoose}`} style={{ flex: 1 }}>
              <div className={s.meta}>
                <span className={`${s.i} ${s.i17} ${s.metaIcon}`} aria-hidden="true">{a.icon}</span>
                <h2 className={s.rowTitle}>{a.name}</h2>
                <span className={`${s.chip} ${STATUS[a.status].chip}`}>{STATUS[a.status].label}</span>
                <span className={s.time}>{whenLine(a, now, timeZone)}</span>
              </div>
              <p className={s.rowTextVariant}>{a.task === a.job ? a.job : `${a.task}. ${a.job}`}</p>
              <div className={s.facts}>
                <span>Completed: {a.completed}</span>
                <span>·</span>
                <span>Remaining: {a.remaining}</span>
                <span>·</span>
                <span>Progress: {a.progress}%</span>
                <span>·</span>
                <span>
                  Skills on: {a.skillsOn} of {a.skillsTotal}
                </span>
                {a.failed ? (
                  <>
                    <span>·</span>
                    <span>Failed: {a.failed}</span>
                  </>
                ) : null}
              </div>
              <div className={s.trackWrap}>
                <Bar agent={a} />
              </div>
            </div>
            <button type="button" className={`${s.btn} ${s.stretch}`} onClick={() => setOpenKey(a.key)}>
              <span className={`${s.i} ${s.i16} ${s.btnIcon}`} aria-hidden="true">visibility</span>
              <span>View</span>
            </button>
          </article>
        ))}
      </section>

      {open ? <AgentDialog agent={open} timeZone={timeZone} mayPause={mayPause} onClose={() => setOpenKey(null)} /> : null}
    </>
  );
}

/** The design's account cards: what each provider is, and what its state means in a few words. */
const CONNECTION_ICON: Partial<Record<HubConnection['provider'], string>> = {
  gmail: 'mail',
  outlook_mail: 'mail',
  google_calendar: 'calendar_month',
  outlook_calendar: 'calendar_month',
  meta_pages: 'thumb_up',
  instagram: 'photo_camera',
  linkedin: 'work',
};
const CONNECTION_WORDS: Record<HubConnection['state'], (account: string | null) => string> = {
  connected: (account) => (account ? `Connected to ${account}` : 'Connected'),
  expired: () => 'The connection ran out. Reconnect it in Integrations.',
  error: () => 'The last sync failed. Reconnect it in Integrations.',
  permission_missing: () => 'A permission is missing. Reconnect it in Integrations.',
  not_connected: () => 'Not connected yet. Connect it in Integrations.',
};

const QUICK = [
  { label: 'Search', icon: 'search' },
  { label: 'Draft', icon: 'edit_note' },
  { label: 'Summarise', icon: 'subject' },
  { label: 'Schedule', icon: 'event' },
] as const;

function AgentDialog({ agent, timeZone, mayPause, onClose }: { agent: HubAgentView; timeZone: string; mayPause: boolean; onClose: () => void }) {
  const [panel, setPanel] = useState<'activity' | 'library' | 'details'>('activity');
  const at = useHubHref();
  const surface = useHubSurface();
  const input = useRef<HTMLInputElement>(null);
  useEscape(onClose);

  // The agent's own chat (ADR 0130 §8): the assistant itself, in the agent's chat scope where it has one (ADR 0088) —
  // the same server, the same rules, the same cards to approve. The browser remembers which conversation is this
  // agent's; the server checks it is still this person's before it opens.
  const chat = useAssistant({ contactId: null, newChatScope: agent.chat.scope });
  const memoryKey = `hub-chat:${agent.key}`;
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    let kept: string | null = null;
    try {
      kept = window.localStorage.getItem(memoryKey);
    } catch {
      kept = null;
    }
    const id = kept ?? agent.chat.latestId;
    if (id) {
      void chat.openConversation(id).then((ok) => {
        if (ok === false && kept) window.localStorage.removeItem(memoryKey);
      });
    }
  }, [chat, memoryKey, agent.chat.latestId]);
  useEffect(() => {
    if (!chat.conversationId) return;
    try {
      window.localStorage.setItem(memoryKey, chat.conversationId);
    } catch {
      // Private windows may refuse storage: the chat still works, it is only not reopened next time.
    }
  }, [chat.conversationId, memoryKey]);

  const scheduled = agent.today.filter((e) => e.state === 'todo' || e.state === 'wait' || e.state === 'running');
  const done = agent.today.filter((e) => e.state === 'done').reverse();
  const live = agent.today.find((e) => e.state === 'running') ?? agent.today.find((e) => e.state === 'wait') ?? null;
  const thinking = chat.turns.find((t) => t.pending && !t.error) ?? null;
  const intro = agent.chat.scope ? CHAT_SCOPE_FACE[agent.chat.scope].intro : `${agent.job} Ask me anything about it, or tell me what to do next.`;

  function send(e: FormEvent) {
    e.preventDefault();
    void chat.send();
  }

  return (
    <div role="presentation" className={s.backdrop} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section role="dialog" aria-modal="true" aria-labelledby="modal-agent-name" className={s.agentModal}>
        <div className={s.agentPane}>
          <div className={s.streamBar}>
            <div className={s.cardName}>
              <span className={s.avatarSm}>
                <span className={`${s.i} ${s.i15}`} aria-hidden="true">{agent.icon}</span>
              </span>
              <div className={s.cardName}>
                <span className={`${s.rowTitle} ${s.truncate}`}>{agent.name}</span>
                <span className={`${s.chip} ${STATUS[agent.status].chip}`}>{STATUS[agent.status].label}</span>
              </div>
            </div>
            <span className={s.streamBarEnd}>
              {chat.conversationId ? (
                <Link href={at(`/overview?c=${chat.conversationId}`)} className={s.quietLink}>
                  Open full chat
                </Link>
              ) : null}
              <span className={s.time}>{agent.progress}% complete</span>
            </span>
          </div>

          <div className={s.stream} aria-live="polite">
            <div className={s.bubble}>{intro}</div>
            {agent.connections.map((c) => (
              <div key={c.provider} className={s.connCard}>
                <span className={s.iconBox}>
                  <span className={`${s.i} ${s.i17}`} aria-hidden="true">{CONNECTION_ICON[c.provider] ?? 'link'}</span>
                </span>
                <span className={s.connText}>
                  <span className={s.connName}>
                    {c.label}
                    {c.state === 'connected' ? <span className={`${s.i} ${s.connTick}`} aria-label="Verified">verified</span> : null}
                  </span>
                  <span className={`${s.rowTextVariant} ${s.truncate}`}>{CONNECTION_WORDS[c.state](c.account)}</span>
                </span>
                {c.state === 'connected' ? (
                  <span className={s.connPill}>Connected</span>
                ) : (
                  <Link href={at('/settings/integrations')} className={`${s.btn} ${s.btnSm}`}>
                    {c.state === 'not_connected' ? 'Connect' : 'Reconnect'}
                  </Link>
                )}
              </div>
            ))}
            {chat.turns.map((t) => (
              <Fragment key={t.key}>
                <div className={s.bubbleMe}>{t.userText}</div>
                {t.pending && !t.error && !t.answer ? (
                  <div className={s.routine}>
                    <span className={`${s.i} ${s.i15}`} aria-hidden="true">schedule</span>
                    <span>{t.status ?? 'Thinking…'}</span>
                  </div>
                ) : null}
                {t.answer ? (
                  <div className={s.bubble}>
                    <RichText text={t.answer} />
                  </div>
                ) : null}
                {t.frames.map((f, i) => (
                  <div key={i} className={s.frameBox}>
                    <FrameView frame={f} surface={surface} />
                  </div>
                ))}
                {t.error ? (
                  <div role="alert" className={`${s.bubble} ${s.bubbleBad}`}>
                    {t.error}
                  </div>
                ) : null}
              </Fragment>
            ))}
            <div ref={chat.endRef} />
          </div>

          <div className={s.liveLine}>
            <span className={s.avatarXs}>{agent.name.slice(0, 1)}</span>
            <span className={s.truncate}>{thinking ? (thinking.status ?? 'Thinking…') : live ? `${STATE_WORDS[live.state]}: ${live.what}` : agent.task}</span>
            {thinking || agent.status === 'working' ? <span className={s.liveDot} /> : null}
          </div>

          <div className={s.composerWrap}>
            <form className={s.composer} onSubmit={send}>
              <div className={s.composerRow}>
                <input
                  ref={input}
                  type="text"
                  aria-label={`Ask ${agent.name}`}
                  placeholder={chat.full ? 'This chat is full. Open a new one in the assistant.' : `Ask ${agent.name} anything or steer this task...`}
                  className={s.composerInput}
                  value={chat.draft}
                  maxLength={1000}
                  disabled={chat.full}
                  onChange={(e) => chat.setDraft(e.target.value)}
                />
                {chat.busy ? (
                  <button type="button" aria-label="Stop" className={s.sendBtn} onClick={chat.stop}>
                    <span className={`${s.i} ${s.i17}`} aria-hidden="true">stop</span>
                  </button>
                ) : (
                  <button type="submit" aria-label="Send instruction" className={s.sendBtn} disabled={!chat.draft.trim() || chat.full}>
                    <span className={`${s.i} ${s.i17}`} aria-hidden="true">arrow_upward</span>
                  </button>
                )}
              </div>
              <div className={s.composerRow} style={{ gap: 6 }}>
                {QUICK.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    className={s.quickBtn}
                    onClick={() => {
                      chat.setDraft(`${q.label}: `);
                      input.current?.focus();
                    }}
                  >
                    <span className={`${s.i}`} style={{ fontSize: 13 }} aria-hidden="true">{q.icon}</span>
                    <span>{q.label}</span>
                  </button>
                ))}
              </div>
            </form>
          </div>
        </div>

        <aside className={s.agentSide}>
          <div className={s.sideScroll}>
            <div className={s.sideClose}>
              <button type="button" aria-label="Close popup" className={s.roundBtn} onClick={onClose}>
                <span className={`${s.i} ${s.i18}`} aria-hidden="true">close</span>
              </button>
            </div>
            <div className={s.sideHead}>
              <div className={s.avatarLg}>
                <span className={s.i} style={{ fontSize: 26 }} aria-hidden="true">{agent.icon}</span>
              </div>
              <div className={s.stack} style={{ alignItems: 'center', gap: 2 }}>
                <h3 id="modal-agent-name" className={s.sideName}>{agent.name}</h3>
                <span className={s.rowTextVariant}>{agent.role}</span>
              </div>
              <div role="tablist" aria-label="Agent workspace panels" className={s.panelTabs}>
                {(['activity', 'library', 'details'] as const).map((p) => (
                  <button key={p} type="button" role="tab" aria-selected={panel === p} className={`${s.panelTab} ${panel === p ? s.panelTabOn : ''}`} onClick={() => setPanel(p)}>
                    {p === 'activity' ? 'Activity' : p === 'library' ? 'Library' : 'Details'}
                  </button>
                ))}
              </div>
            </div>

            {panel === 'activity' ? (
              <div className={s.sidePanel}>
                <div className={s.sideRowHead}>
                  <div className={s.cardName} style={{ gap: 6 }}>
                    <span className={`${s.i} ${s.i16} ${s.metaIcon}`} aria-hidden="true">schedule_send</span>
                    <span className={s.rowTitle}>Scheduled</span>
                    <span className={s.count}>{scheduled.length}</span>
                  </div>
                  <Link href={at(`/live-hub/schedule?agent=${agent.key}`)} className={s.quietLink}>
                    <span>View All</span>
                    <span className={s.i} style={{ fontSize: 13 }} aria-hidden="true">arrow_forward</span>
                  </Link>
                </div>
                <div className={s.stackSm}>
                  {scheduled.length === 0 ? <p className={s.notice}>Nothing else is due today.</p> : null}
                  {scheduled.map((e) => (
                    <div key={e.key} className={s.schedCard}>
                      <div className={s.sideRowHead} style={{ alignItems: 'flex-start', gap: 8 }}>
                        <span className={s.rowTitle}>{e.what}</span>
                        <span className={s.schedTag}>{STATE_WORDS[e.state]}</span>
                      </div>
                      {e.note ? <p className={s.rowTextVariant}>{e.note}</p> : null}
                      <div className={s.schedMeta}>
                        <span className={s.truncate}>Today {clock(e.at, timeZone)}</span>
                        <span>{STATE_WORDS[e.state]}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {panel === 'library' ? (
              <div className={s.sidePanel}>
                <div className={s.stack}>
                  <span className={s.kicker}>Today</span>
                  {done.length === 0 ? <p className={s.notice}>Nothing finished yet today.</p> : null}
                  {done.map((e) => (
                    <div key={e.key} className={s.libItem}>
                      <span className={`${s.i} ${s.i16} ${s.metaIcon}`} aria-hidden="true">task_alt</span>
                      <span className={s.truncate}>{e.what}</span>
                    </div>
                  ))}
                </div>
                <div className={s.stack}>
                  <span className={s.kicker}>This week</span>
                  <Link href={at(`/live-hub/schedule?view=week&agent=${agent.key}`)} className={s.libItem}>
                    <span className={`${s.i} ${s.i16} ${s.metaIcon}`} aria-hidden="true">calendar_view_week</span>
                    <span className={s.truncate}>Open this week on the timeline</span>
                  </Link>
                </div>
              </div>
            ) : null}

            {panel === 'details' ? (
              <div className={s.sidePanel}>
                <div className={s.schedCard} style={{ gap: 8 }}>
                  <div className={s.progressHead}>
                    <span>Task Progress</span>
                    <span style={{ fontWeight: 600 }}>{agent.progress}%</span>
                  </div>
                  <Bar agent={agent} />
                  <div className={s.grid2}>
                    <div className={`${s.stat} ${s.statLow}`}>
                      <span className={s.statLabel}>Completed</span>
                      <span className={s.statValue}>{agent.completed}</span>
                    </div>
                    <div className={`${s.stat} ${s.statLow}`}>
                      <span className={s.statLabel}>Remaining</span>
                      <span className={s.statValue}>{agent.remaining}</span>
                    </div>
                  </div>
                </div>
                <div className={s.stack}>
                  <span className={s.kicker}>Errors / Issues</span>
                  <div className={`${s.notice} ${agent.error ? s.noticeBad : ''}`} style={agent.error ? undefined : { background: 'var(--surface)' }}>
                    {agent.error ?? 'No active issues detected.'}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <div className={s.sideFoot}>
            <PauseControl agent={agent} mayPause={mayPause} onDone={onClose} className={`${s.btn} ${s.btnSm}`} />
            <Link href={at(`/live-hub/schedule?agent=${agent.key}`)} className={`${s.btnFill} ${s.btnPrimary}`}>
              Full History
            </Link>
          </div>
        </aside>
      </section>
    </div>
  );
}
