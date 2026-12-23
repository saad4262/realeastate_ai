'use client';

import Link from 'next/link';
import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import { CHAT_SCOPE_FACE, type OpenChatScope } from '@repo/core/assistant/chat-scopes';
import type { HubConnection } from '@repo/core/live-hub';
import { FrameView } from '../assistant/assistant-panel';
import { RichText } from '../assistant/rich-text';
import { useAssistant } from '../assistant/use-assistant';
import hub from '../live-hub/live-hub.module.css';
import { assistantHome, type AgentsSurface } from './paths';
import s from './ai-agents.module.css';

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
  expired: () => 'The connection ran out. Reconnect it in Connectors.',
  error: () => 'The last sync failed. Reconnect it in Connectors.',
  permission_missing: () => 'A permission is missing. Reconnect it in Connectors.',
  not_connected: () => 'Not connected yet. Connect it in Connectors.',
};
const QUICK = [
  { label: 'Search', icon: 'search' },
  { label: 'Draft', icon: 'edit_note' },
  { label: 'Summarise', icon: 'subject' },
  { label: 'Schedule', icon: 'event' },
] as const;

export type AgentChatProps = {
  surface: AgentsSurface;
  agentKey: string;
  name: string;
  icon: string;
  description: string;
  on: boolean;
  scope: OpenChatScope | null;
  asks: readonly { title: string; prompt: string }[];
  connections: HubConnection[];
  latestChatId: string | null;
  /** "Create Routine" and an Ask from a reminder: typed into the box, never sent — the person sends it. */
  ask: string | null;
};

/**
 * One agent's chat (ADR 0132; mock agent-open.html): the assistant itself (`useAssistant`, `/api/assistant`) — the same
 * rules, limits and approval cards — in the agent's ADR 0088 chat where it has one, else the everyday chat. The browser
 * remembers which conversation is this agent's; the server checks it is still this person's before it opens.
 */
export function AgentChat({ surface, agentKey, name, icon, description, on, scope, asks, connections, latestChatId, ask }: AgentChatProps) {
  const chat = useAssistant({ contactId: null, newChatScope: scope });
  const input = useRef<HTMLTextAreaElement>(null);
  const memoryKey = `ai-agent-chat:${agentKey}`;
  const [fresh, setFresh] = useState(false);
  const opened = useRef(false);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (ask) {
      // An instruction to send: a new conversation, so it is not lost at the bottom of an old one.
      chat.setDraft(ask.slice(0, 1000));
      input.current?.focus();
      return;
    }
    let kept: string | null = null;
    try {
      kept = window.localStorage.getItem(memoryKey);
    } catch {
      kept = null;
    }
    const id = kept ?? latestChatId;
    if (id) {
      void chat.openConversation(id).then((ok) => {
        if (ok === false && kept) window.localStorage.removeItem(memoryKey);
      });
    }
  }, [chat, memoryKey, latestChatId, ask]);
  useEffect(() => {
    if (!chat.conversationId) return;
    try {
      window.localStorage.setItem(memoryKey, chat.conversationId);
    } catch {
      // Private windows may refuse storage: the chat still works, it is only not reopened next time.
    }
  }, [chat.conversationId, memoryKey]);

  const face = scope ? CHAT_SCOPE_FACE[scope] : null;
  const starters = face ? face.options.map((o) => ({ title: o.title, prompt: o.prompt })) : asks;
  const intro = face ? face.intro : `${description} Ask me about it, or tell me what to do next.`;
  const thinking = chat.turns.find((t) => t.pending && !t.error) ?? null;

  function send(e: FormEvent) {
    e.preventDefault();
    void chat.send();
  }

  function startNew() {
    chat.stop();
    chat.startNew();
    try {
      window.localStorage.removeItem(memoryKey);
    } catch {
      // Nothing kept: nothing to forget.
    }
    setFresh(true);
    input.current?.focus();
  }

  return (
    <div className={s.chatCol}>
      <div className={hub.agentPane}>
        <div className={hub.streamBar}>
          <div className={hub.cardName}>
            <span className={hub.avatarSm}>
              <span className={`${hub.i} ${hub.i15}`} aria-hidden="true">{icon}</span>
            </span>
            <span className={`${hub.rowTitle} ${hub.truncate}`}>{name}</span>
            <span className={`${hub.chip} ${on ? hub.toneOk : hub.toneQuiet}`}>{on ? 'On' : 'Off'}</span>
          </div>
          <span className={hub.streamBarEnd}>
            {chat.turns.length || fresh ? (
              <button type="button" className={hub.quietLink} onClick={startNew}>
                New chat
              </button>
            ) : null}
            {chat.conversationId ? (
              <Link href={`${assistantHome(surface)}?c=${chat.conversationId}`} className={hub.quietLink}>
                Open full chat
              </Link>
            ) : null}
          </span>
        </div>

        <div className={hub.stream} aria-live="polite">
          <div className={hub.bubble}>{intro}</div>
          {!on ? (
            <div className={`${hub.bubble} ${hub.bubbleBad}`}>
              {name} is off, so it cannot do its work yet. Switch it on from the AI Agents page, or ask an owner or admin.
            </div>
          ) : null}
          {connections.map((c) => (
            <div key={c.provider} className={hub.connCard}>
              <span className={hub.iconBox}>
                <span className={`${hub.i} ${hub.i17}`} aria-hidden="true">{CONNECTION_ICON[c.provider] ?? 'link'}</span>
              </span>
              <span className={hub.connText}>
                <span className={hub.connName}>
                  {c.label}
                  {c.state === 'connected' ? <span className={`${hub.i} ${hub.connTick}`} aria-label="Verified">verified</span> : null}
                </span>
                <span className={`${hub.rowTextVariant} ${hub.truncate}`}>{CONNECTION_WORDS[c.state](c.account)}</span>
              </span>
              {c.state === 'connected' ? (
                <span className={hub.connPill}>Connected</span>
              ) : (
                <Link href={surface === 'agency' ? '/settings/integrations' : '/my-integrations'} className={`${hub.btn} ${hub.btnSm}`}>
                  {c.state === 'not_connected' ? 'Connect' : 'Reconnect'}
                </Link>
              )}
            </div>
          ))}
          {chat.turns.length === 0 && starters.length ? (
            <div className={s.tags} style={{ gap: 6 }}>
              {starters.map((o) => (
                <button key={o.title} type="button" className={hub.quickBtn} disabled={chat.busy || chat.full} onClick={() => void chat.send(o.prompt)}>
                  <span>{o.title}</span>
                </button>
              ))}
            </div>
          ) : null}
          {chat.turns.map((t) => (
            <Fragment key={t.key}>
              <div className={hub.bubbleMe}>{t.userText}</div>
              {t.pending && !t.error && !t.answer ? (
                <div className={hub.routine}>
                  <span className={`${hub.i} ${hub.i15}`} aria-hidden="true">schedule</span>
                  <span>{t.status ?? 'Thinking…'}</span>
                </div>
              ) : null}
              {t.answer ? (
                <div className={hub.bubble}>
                  <RichText text={t.answer} />
                </div>
              ) : null}
              {t.frames.map((f, i) => (
                <div key={i} className={hub.frameBox}>
                  <FrameView frame={f} surface={surface} />
                </div>
              ))}
              {t.error ? (
                <div role="alert" className={`${hub.bubble} ${hub.bubbleBad}`}>
                  {t.error}
                </div>
              ) : null}
            </Fragment>
          ))}
          <div ref={chat.endRef} />
        </div>

        {thinking ? (
          <div className={hub.liveLine}>
            <span className={hub.avatarXs}>{name.slice(0, 1)}</span>
            <span className={hub.truncate}>{thinking.status ?? 'Thinking…'}</span>
            <span className={hub.liveDot} />
          </div>
        ) : null}

        <div className={hub.composerWrap}>
          <form className={hub.composer} onSubmit={send}>
            <div className={hub.composerRow}>
              <textarea
                ref={input}
                rows={1}
                aria-label={`Ask ${name}`}
                placeholder={chat.full ? 'This chat is full. Start a new chat.' : `Ask ${name} anything`}
                className={hub.composerInput}
                style={{ resize: 'none' }}
                value={chat.draft}
                maxLength={1000}
                disabled={chat.full}
                onChange={(e) => chat.setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void chat.send();
                  }
                }}
              />
              {chat.busy ? (
                <button type="button" aria-label="Stop" className={hub.sendBtn} onClick={chat.stop}>
                  <span className={`${hub.i} ${hub.i17}`} aria-hidden="true">stop</span>
                </button>
              ) : (
                <button type="submit" aria-label="Send" className={hub.sendBtn} disabled={!chat.draft.trim() || chat.full}>
                  <span className={`${hub.i} ${hub.i17}`} aria-hidden="true">arrow_upward</span>
                </button>
              )}
            </div>
            <div className={hub.composerRow} style={{ gap: 6 }}>
              {QUICK.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  className={hub.quickBtn}
                  onClick={() => {
                    chat.setDraft(`${q.label}: `);
                    input.current?.focus();
                  }}
                >
                  <span className={hub.i} style={{ fontSize: 13 }} aria-hidden="true">{q.icon}</span>
                  <span>{q.label}</span>
                </button>
              ))}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
