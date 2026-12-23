'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CHAT_SCOPE_FACE, chatAssistantName, isOpenChatScope, OVERVIEW_FACE } from '@repo/core/assistant/chat-scopes';
import { AutomationAgentPanel } from '@/components/automation-agent/agent-panel';
import { ChatAutomations } from '@/components/automations/chat-automations';
import { clearPicks } from './picks';
import { SocialAttach } from './social-attach';
import { TurnList, type Surface } from './assistant-panel';
import { useAssistant } from './use-assistant';
import styles from './assistant-home.module.css';

const CONTACT_ID = /^[0-9a-f-]{36}$/i;

/**
 * The assistant home of both consoles (/overview, /assistant): the assistant
 * as the page, not a panel over it.
 *
 * Which conversation is open lives in the URL (`?c=`), so the sidebar's
 * Recents are plain links, Back works, and "New" is a link to this page with
 * no `c`. A conversation this page starts gets its id written into the URL
 * with replaceState once the server names it — no navigation, so the stream
 * in flight is not interrupted — and the layout is refreshed once the first
 * answer ends, which is what puts it into Recents.
 */
export function AssistantHome({
  surface,
  home,
  name,
  notices,
  below,
}: {
  surface: Surface;
  /** This page's own path — "start a new one" links here. */
  home: string;
  name: string | null;
  notices?: ReactNode;
  below?: ReactNode;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const c = params.get('c');
  // "Ask the assistant" on a contact's page (`?contact=`). Only a well-formed id is
  // passed on; the server still checks this person may see it, exactly as for the panel.
  const contact = params.get('contact');
  const contactId = contact && CONTACT_ID.test(contact) ? contact : null;
  // A Skills card opens its chat here (`?chat=`, ADR 0088). Only a chat that exists is passed on; the server checks again.
  const chatParam = params.get('chat');
  const a = useAssistant({ contactId, newChatScope: !c && isOpenChatScope(chatParam) ? chatParam : null });
  const skillChat = isOpenChatScope(a.chatScope) ? a.chatScope : null;
  const face = skillChat ? CHAT_SCOPE_FACE[skillChat] : null;
  const { picks, turns, conversationId, full, draft, setDraft, busy, useSelection, setUseSelection, endRef, send } = a;
  const [missing, setMissing] = useState(false);

  // "Ask the assistant" on an opportunity (ADR 0054): the question is typed into the box, never
  // sent — the person reads it, changes it if they like, and presses Send. Once per question.
  const ask = params.get('ask');
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!ask || c || asked.current === ask) return;
    asked.current = ask;
    setDraft(ask.slice(0, 1000));
  }, [ask, c, setDraft]);

  /** The conversation the URL last pointed at, so a URL change is told apart from a stream naming one. */
  const seen = useRef<string | null>(null);
  /** Set when this page started the conversation, until the sidebar has been refreshed for it. */
  const fresh = useRef(false);

  // URL → conversation. Keyed on `c` alone on purpose: the stream naming a new
  // conversation must not be read as "the URL lost its conversation".
  useEffect(() => {
    if (c === seen.current) return;
    seen.current = c;
    setMissing(false);
    if (c) {
      if (c === conversationId) return;
      a.stop();
      void a.openConversation(c).then((ok) => setMissing(ok === false));
    } else {
      a.startNew();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c]);

  // Conversation → URL, the first time the server names one this page started.
  useEffect(() => {
    if (!conversationId || conversationId === seen.current) return;
    seen.current = conversationId;
    fresh.current = true;
    window.history.replaceState(null, '', `?c=${conversationId}${contactId ? `&contact=${contactId}` : ''}`);
  }, [conversationId, contactId]);

  useEffect(() => {
    if (busy || !fresh.current) return;
    fresh.current = false;
    router.refresh();
  }, [busy, router]);
  // Leaving mid-answer: the server still finishes the turn, so Recents still needs the new conversation.
  useEffect(
    () => () => {
      if (fresh.current) router.refresh();
    },
    [router],
  );

  const started = turns.length > 0;
  // ADR 0131: the Automation Agent's panel is beside its chat from the first screen; it lists what this chat made too.
  const agentPanel =
    skillChat === 'automation' ? <AutomationAgentPanel base={surface === 'agency' ? '/automations' : '/my-automations'} calendar={surface === 'agency' ? '/calendar' : '/my-calendar'} version={busy ? -1 : turns.length} /> : null;

  const composer = (
    <form
      className={styles.composer}
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      {picks.length ? (
        <div className={styles.chip}>
          Using {picks.length} picked {picks.length === 1 ? 'contact' : 'contacts'}
          <button type="button" onClick={clearPicks} aria-label="Clear the picked contacts">
            ×
          </button>
        </div>
      ) : contactId && useSelection ? (
        <div className={styles.chip}>
          Using this contact
          <button type="button" onClick={() => setUseSelection(false)} aria-label="Don’t use this contact">
            ×
          </button>
        </div>
      ) : null}
      <textarea
        className={styles.input}
        value={draft}
        maxLength={2000}
        rows={2}
        placeholder={started ? 'Reply to the assistant…' : face ? 'Say who it is for, or what to write…' : 'How can I help you today?'}
        aria-label="Ask the assistant"
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void send();
          }
        }}
        disabled={full}
      />
      <div className={styles.composerFoot}>
        {skillChat === 'social' ? <SocialAttach disabled={busy || full} onAttached={(lines) => setDraft((d) => (d.trim() ? `${d.trimEnd()}\n${lines}` : lines))} /> : null}
        <span className={styles.hint}>{face ? face.hint : OVERVIEW_FACE.hint}</span>
        {busy ? (
          <button type="button" className={styles.send} onClick={a.stop} aria-label="Stop">
            <span className={styles.glyph} aria-hidden>
              stop
            </span>
          </button>
        ) : (
          <button type="submit" className={styles.send} disabled={!draft.trim() || full} aria-label="Send">
            <span className={styles.glyph} aria-hidden>
              arrow_upward
            </span>
          </button>
        )}
      </div>
    </form>
  );

  // What says this is not the Overview chat, at the top of it from the first word to the last.
  const skillBar =
    face && skillChat ? (
      <div className={styles.skillBar}>
        <span className={styles.glyph} aria-hidden>
          {face.icon}
        </span>
        <strong>{chatAssistantName(skillChat)}</strong>
        <span className={styles.skillBarTag}>Skill chat</span>
        <Link href={home} className={styles.skillBarLeave}>
          Back to Overview
        </Link>
      </div>
    ) : null;

  // A skill chat opens on who it is, what it does and three ways to start; Overview's empty page below is unchanged.
  if (!started && face && skillChat) {
    return (
      <div className={styles.home} data-full-bleed data-skill-chat={skillChat}>
        {agentPanel}
        <div className={`${styles.stage} ${styles.skillStage}`}>
          {skillBar}
          {notices}
          {missing ? (
            <p className={styles.note} role="status">
              That conversation is no longer available — they are kept for 30 days.
            </p>
          ) : null}
          <header className={styles.intro}>
            <span className={styles.introBadge} aria-hidden>
              <span className={styles.glyph}>{face.icon}</span>
            </span>
            <p className={styles.introHello}>Hi{name ? ` ${name}` : ''}, I’m your</p>
            <h1 className={styles.introName}>{chatAssistantName(skillChat)}</h1>
            <p className={styles.introText}>{face.intro}</p>
          </header>
          <section aria-labelledby="skill-options">
            <h2 id="skill-options" className={styles.optionsLabel}>
              Pick one to start
            </h2>
            <div className={styles.options}>
              {face.options.map((o) => (
                <button key={o.title} type="button" className={styles.option} disabled={busy || full} onClick={() => void send(o.prompt)}>
                  <span className={styles.optionIcon} aria-hidden>
                    <span className={styles.glyph}>{o.icon}</span>
                  </span>
                  <strong className={styles.optionTitle}>{o.title}</strong>
                  <span className={styles.optionDetail}>{o.detail}</span>
                  <span className={`${styles.glyph} ${styles.optionGo}`} aria-hidden>
                    arrow_forward
                  </span>
                </button>
              ))}
            </div>
          </section>
          <p className={styles.orLabel}>or tell me in your own words</p>
          {composer}
        </div>
      </div>
    );
  }

  if (!started) {
    return (
      <div className={styles.home} data-full-bleed data-skill-chat={skillChat ?? undefined}>
        <div className={styles.stage}>
          {skillBar}
          {notices}
          {missing ? (
            <p className={styles.note} role="status">
              That conversation is no longer available — they are kept for 30 days.
            </p>
          ) : null}
          <h1 className={styles.greeting}>
            <span className={`${styles.glyph} ${styles.mark}`} aria-hidden>
              auto_awesome
            </span>
            What’s on today{name ? `, ${name}` : ''}?
          </h1>
          {composer}
          <div className={styles.suggestions} aria-label="Suggestions">
            {OVERVIEW_FACE.suggestions.map((s) => (
              <button key={s} type="button" className={styles.suggestion} onClick={() => setDraft(s)}>
                {s}
              </button>
            ))}
          </div>
          {below}
        </div>
      </div>
    );
  }

  return (
    <div className={`${styles.home} ${styles.homeStarted}`} data-full-bleed data-skill-chat={skillChat ?? undefined}>
      {skillBar}
      {agentPanel}
      {conversationId && !agentPanel ? (
        <ChatAutomations
          conversationId={conversationId}
          version={busy ? -1 : turns.length}
          initial={params.get('automation')}
          paths={{ home, email: surface === 'agency' ? '/bulk-email' : '/my-bulk-email', sms: surface === 'agency' ? '/bulk-sms' : '/my-bulk-sms', skills: surface === 'agency' ? '/skills' : '/my-skills' }}
        />
      ) : null}
      {/* Its own scroller: the shell's content area is a scroll container, so a sticky composer would not stick. */}
      <div className={styles.scroller}>
        <div className={styles.thread}>
          <TurnList turns={turns} surface={surface} />
          <div ref={endRef} />
        </div>
      </div>
      <div className={styles.dock}>
        {full ? (
          <p className={styles.note}>
            This conversation is full — <Link href={home}>start a new one</Link>.
          </p>
        ) : null}
        {composer}
      </div>
    </div>
  );
}
