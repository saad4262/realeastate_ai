'use client';

import { forwardRef, memo, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { agentGlyph, agentIcon } from '../../../components/agent-icons';
import { Glyph, Icon } from '../../../components/icons';
import type { SidebarAgent } from '../../../components/sidebar';
import styles from './chat.module.css';
import { useDictation } from './use-dictation';

const MAX_MESSAGE = 1000;

/**
 * The message box, and the draft that lives in it.
 *
 * ## Why the draft is state HERE and not in ChatView
 *
 * It used to be `useState` on ChatView, which meant every keystroke
 * re-rendered the whole page: the transcript, the sidebar, the results
 * panel and the Google map inside it. Reported as "the pins refresh when I
 * type" and read as the page reloading, which is almost what it was — a
 * full React re-render of an expensive tree, thirty times a sentence.
 *
 * Keeping it here is the fix, and it is the ordinary one: state belongs at
 * the lowest node that needs it. Typing now re-renders a textarea and a
 * send button. The parent hears about the draft exactly once, when it is
 * submitted.
 *
 * `memo` matters as much as the move — without it the parent's own
 * re-renders (a streaming token arriving, say) would re-render this too,
 * and the textarea would be reconciled on every frame of the answer.
 */
export type ComposerProps = {
  empty: boolean;
  streaming: boolean;
  /** The buyer's agents that are on, for the "/" menu. Must be stable. */
  agents: readonly SidebarAgent[];
  /** The box's prompt, when an agent's chat wants its own. */
  /** Buttons for what to ask next, from the last answer; pressing one sends it. */
  next: { label: string; send: string }[];
  placeholder?: string;
  /** Must be stable — wrap it in useCallback, or memo here buys nothing. */
  onSend: (message: string) => void;
  onStop: () => void;
  /** Signed out: Send keeps the words in the box, since the parent opens sign-in instead of sending. */
  signedOut?: boolean;
};

type MenuItem = { key: string; label: string; hint: string; insert: string };

// shortcut: a fixed short set and no search, upgrade to a full picker if buyers ask for more.
const EMOJIS = ['😀', '😊', '😍', '🤔', '😅', '🙏', '👍', '👎', '👏', '🎉', '❤️', '🔥', '✨', '✅', '❌', '⭐', '🏠', '🏡', '🏢', '🏘️', '🔑', '🛏️', '🛁', '🚗', '🌳', '🏖️', '🏫', '🚆', '💰', '📍', '📅', '📈'];

export const Composer = memo(
  forwardRef<HTMLTextAreaElement, ComposerProps>(function Composer(
    { empty, streaming, agents, next, placeholder, onSend, onStop, signedOut },
    ref,
  ) {
    const [draft, setDraft] = useState('');
    const [plusOpen, setPlusOpen] = useState(false);
    const [emojiOpen, setEmojiOpen] = useState(false);
    const [active, setActive] = useState(0);
    const box = useRef<HTMLTextAreaElement | null>(null);
    const menuId = useId();
    const mic = useDictation(setDraft, MAX_MESSAGE);

    /*
      The "/" menu (2026-12-14): what the guide can be told to do, written into the box as the start of a
      sentence — the guide is the one place every agent and schedule is run from, and it still says when a
      skill is off. Opened by typing "/" first, or by the + button.
    */
    const slash = draft.startsWith('/') && !draft.includes('\n');
    const open = (slash || plusOpen) && !streaming;
    const query = slash ? draft.slice(1).trim().toLowerCase() : '';
    const items: MenuItem[] = [
      { key: 'schedule', label: 'Schedule a task', hint: 'Runs on its own and emails you the result', insert: 'Schedule a task: ' },
      ...agents.map((a) => ({ key: a.key, label: a.name, hint: 'Agent', insert: `Ask ${a.name}: ` })),
    ].filter((item) => !query || item.label.toLowerCase().includes(query));
    const current = Math.min(active, Math.max(items.length - 1, 0));

    function setBox(node: HTMLTextAreaElement | null) {
      box.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    }

    function pick(item: MenuItem) {
      mic.cancel();
      setDraft(item.insert);
      setPlusOpen(false);
      setActive(0);
      requestAnimationFrame(() => box.current?.focus());
    }

    // Puts the emoji where the cursor is (replacing a selection), then puts the cursor after it.
    function insertEmoji(emoji: string) {
      mic.cancel();
      const node = box.current;
      const start = node?.selectionStart ?? draft.length;
      const end = node?.selectionEnd ?? draft.length;
      const next = (draft.slice(0, start) + emoji + draft.slice(end)).slice(0, MAX_MESSAGE);
      setDraft(next);
      requestAnimationFrame(() => {
        const at = Math.min(start + emoji.length, next.length);
        node?.focus();
        node?.setSelectionRange(at, at);
      });
    }

    function submit() {
      const message = draft.trim();
      if (!message) return;
      mic.cancel();
      // Cleared here rather than by the parent: the parent no longer knows
      // what is in the box, which is the whole point.
      if (!signedOut) setDraft('');
      onSend(message);
    }

    function onSubmit(event: FormEvent) {
      event.preventDefault();
      submit();
    }

    function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
      if (open && items.length > 0) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const step = event.key === 'ArrowDown' ? 1 : -1;
          setActive((current + step + items.length) % items.length);
          return;
        }
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          pick(items[current]!);
          return;
        }
      }
      if (emojiOpen && event.key === 'Escape') {
        event.preventDefault();
        setEmojiOpen(false);
        return;
      }
      if (open && event.key === 'Escape') {
        event.preventDefault();
        setPlusOpen(false);
        if (slash) setDraft('');
        return;
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        submit();
      }
    }

    const menu = open ? (
      <ul id={menuId} role="listbox" aria-label="Assign a task" className={`${styles.slashMenu} ${empty ? '' : styles.slashMenuUp}`}>
        {items.length === 0 ? (
          <li className={styles.slashEmpty}>No agent called “{query}”</li>
        ) : (
          items.map((item, i) => {
            const glyph = item.key === 'schedule' ? 'hub' : agentGlyph(item.key);
            return (
              <li
                key={item.key}
                id={`${menuId}-${i}`}
                role="option"
                aria-selected={i === current}
                className={`${styles.slashItem} ${i === current ? styles.slashItemActive : ''}`}
                // mousedown, not click: the box keeps focus, so the menu does not close under the pointer first.
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(item);
                }}
                onMouseEnter={() => setActive(i)}
              >
                {glyph ? <Glyph name={glyph} className="size-[18px]" /> : <Icon name={agentIcon(item.key)} className="size-[18px]" />}
                <span className={styles.slashLabel}>{item.label}</span>
                <span className={styles.slashHint}>{item.hint}</span>
              </li>
            );
          })
        )}
      </ul>
    ) : null;

    const micButton = mic.supported && !streaming ? (
      <button
        type="button"
        className={`${styles.composeGhost} ${mic.listening ? styles.micOn : ''}`}
        aria-label={mic.listening ? 'Stop listening' : 'Speak your message'}
        title={mic.listening ? 'Stop listening' : 'Speak your message'}
        onClick={() => mic.toggle(draft)}
      >
        <Icon name="mic" className="size-5" />
      </button>
    ) : null;

    return (
      <div className={empty ? styles.heroComposer : styles.composer}>
        <form className={empty ? styles.heroComposeBox : styles.composeBox} onSubmit={onSubmit}>
          {/* In a chat the words and their buttons are one row, with what to ask next under it. */}
          <div className={empty ? styles.contents : styles.composeRow}>
          <textarea
            ref={setBox}
            className={styles.input}
            value={draft}
            onChange={(e) => {
              // Typing takes over: what is heard next would replace it.
              mic.cancel();
              setDraft(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            onBlur={() => {
              setPlusOpen(false);
              setEmojiOpen(false);
            }}
            placeholder={mic.listening ? 'Listening…' : placeholder ?? (empty ? 'Assign a task or type / for more' : 'Ask a follow-up, or type / for more')}
            maxLength={MAX_MESSAGE}
            rows={empty ? 2 : 1}
            aria-label="Message the property guide"
            aria-controls={open ? menuId : undefined}
            aria-activedescendant={open && items.length ? `${menuId}-${current}` : undefined}
            disabled={streaming}
          />

          {menu}

          {emojiOpen && empty && !streaming ? (
            <div role="group" aria-label="Emoji" className={styles.emojiMenu}>
              {EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className={styles.emojiItem}
                  aria-label={`Insert ${emoji}`}
                  // mousedown keeps the box focused, so the picker stays open for a second pick.
                  onMouseDown={(event) => {
                    event.preventDefault();
                    insertEmoji(emoji);
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          ) : null}

          {empty ? (
            <div className={styles.composeToolbar}>
              <button
                type="button"
                className={styles.composeRound}
                aria-label="Assign a task"
                aria-expanded={open}
                // mousedown keeps the box focused, so its blur does not close what this opens.
                onMouseDown={(event) => {
                  event.preventDefault();
                  setPlusOpen((was) => !was);
                  setEmojiOpen(false);
                  box.current?.focus();
                }}
              >
                <Icon name="plus" className="size-[18px]" />
              </button>
              <button
                type="button"
                className={`${styles.composeGhost} ${styles.composePush}`}
                aria-label="Add an emoji"
                aria-expanded={emojiOpen}
                disabled={streaming}
                onMouseDown={(event) => {
                  event.preventDefault();
                  setEmojiOpen((was) => !was);
                  setPlusOpen(false);
                  box.current?.focus();
                }}
              >
                <Glyph name="sentiment_satisfied" className="size-5" />
              </button>
              {micButton}
              {streaming ? (
                <button type="button" className={styles.stop} onClick={onStop}>
                  Stop
                </button>
              ) : (
                <button type="submit" className={styles.sendRound} disabled={!draft.trim()} aria-label="Send">
                  <Icon name="arrowUp" className="size-[18px]" />
                </button>
              )}
            </div>
          ) : streaming ? (
            <button type="button" className={styles.stop} onClick={onStop}>
              Stop
            </button>
          ) : (
            <>
              {micButton}
              <button type="submit" className={styles.sendRound} disabled={!draft.trim()} aria-label="Send">
                <Icon name="arrowUp" className="size-[18px]" />
              </button>
            </>
          )}
          </div>
          {empty || streaming || !next.length ? null : (
            <div className={styles.nextRow} role="group" aria-label="Ask next">
              {next.map((n) => (
                <button key={n.label} type="button" className={styles.nextChip} title={n.send} onClick={() => onSend(n.send)}>
                  {n.label}
                </button>
              ))}
              <button
                type="button"
                className={styles.nextChip}
                aria-expanded={open}
                // mousedown keeps the box focused, so its blur does not close what this opens.
                onMouseDown={(event) => {
                  event.preventDefault();
                  setPlusOpen((was) => !was);
                  box.current?.focus();
                }}
              >
                <Icon name="more" className="size-4" /> More
              </button>
            </div>
          )}
        </form>
        {mic.error ? (
          <p role="alert" className={styles.micError}>
            {mic.error}
          </p>
        ) : null}
      </div>
    );
  }),
);
