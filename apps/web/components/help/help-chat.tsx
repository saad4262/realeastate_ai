'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { allBuyerArticles, searchBuyerHelp } from '@repo/core/help/buyer';
import { apiErrorMessage } from '@repo/core/http/api-error';
import { Glyph, Icon } from '../icons';
import { HelpMarkdown } from './help-markdown';

/**
 * The help centre's chat window, in the corner of every /help page. Home: search the articles or start a question.
 * Messages: the conversation with the help assistant (/api/help). Kept only in this tab: reloading ends it.
 * A page opens it with `AskHelpButton`, and `/help#chat` opens it on arrival (the account menu's link).
 */

type Line = { role: 'user' | 'assistant'; text: string; links: readonly string[] };
type Tab = 'home' | 'messages';

const OPEN_EVENT = 'help-chat:open';
/** The request allows 12 messages and must end on the person's: 11 sent, plus room for the next. */
const MAX_SENT = 11;
const SUGGESTIONS = ['How do I save a search?', 'Where are my favourites?', 'How do scheduled tasks work?', 'How do I switch to dark mode?'];
const POPULAR = ['/help/getting-started/browse-or-ai-search', '/help/finding-homes/save-a-search', '/help/ai-guide/what-are-agents', '/help/account/forgot-password'];

/** A button anywhere on a help page that opens the chat on its Messages tab. */
export function AskHelpButton({ className = '' }: { className?: string }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-body-sm font-semibold text-card hover:opacity-90 ${className}`}
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
    >
      Ask the help assistant
      <Icon name="arrowUp" className="size-4 rotate-90" />
    </button>
  );
}

export function HelpChat() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [writing, setWriting] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const launcher = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  const toMessages = () => {
    setOpen(true);
    setTab('messages');
    setWriting(true);
  };

  useEffect(() => {
    const openMessages = () => {
      setOpen(true);
      setTab('messages');
      setWriting(true);
    };
    if (window.location.hash === '#chat') openMessages();
    window.addEventListener(OPEN_EVENT, openMessages);
    return () => window.removeEventListener(OPEN_EVENT, openMessages);
  }, []);

  // Closing hands the keyboard back to the button that opened it.
  useEffect(() => {
    if (wasOpen.current && !open) launcher.current?.focus();
    wasOpen.current = open;
  }, [open]);

  useEffect(() => {
    if (open && tab === 'messages' && writing) box.current?.focus();
  }, [open, tab, writing]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [lines, busy]);

  const hits = useMemo(() => searchBuyerHelp(find, 5), [find]);
  const popular = useMemo(() => allBuyerArticles().filter((a) => POPULAR.includes(a.href)), []);

  const ask = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    const next: Line[] = [...lines, { role: 'user', text, links: [] }];
    setLines(next);
    setDraft('');
    setBusy(true);
    setProblem(null);
    // A window that starts on the person's message: the oldest answer goes with its question.
    let recent = next.slice(-MAX_SENT);
    if (recent[0]?.role === 'assistant') recent = recent.slice(1);
    const res = await fetch('/api/help', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: pathname, messages: recent.map((l) => ({ role: l.role, text: l.text })) }),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { text?: string; links?: string[] } | null | undefined;
    setBusy(false);
    if (res?.ok && body?.text) setLines((l) => [...l, { role: 'assistant', text: body.text!, links: body.links ?? [] }]);
    else setProblem(apiErrorMessage(body, 'Help chat is not available right now. Please try again.'));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void ask(draft);
  };

  const close = () => {
    setOpen(false);
    if (window.location.hash === '#chat') history.replaceState(null, '', window.location.pathname + window.location.search);
  };

  return (
    <>
      {open ? (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape from any control inside closes the window (keydown bubbles)
        <section
          aria-label="Help chat"
          className="fixed bottom-20 right-4 z-50 flex h-[min(40rem,calc(100dvh-7rem))] w-[24rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-[0_12px_40px_rgb(0_0_0/0.18)]"
          onKeyDown={(e) => e.key === 'Escape' && close()}
        >
          <header className="relative flex h-14 shrink-0 items-center justify-center border-b border-line-subtle px-12">
            <h2 className="text-title-sm text-ink">{tab === 'home' ? 'Help' : 'Messages'}</h2>
            {tab === 'messages' && lines.length ? (
              <button
                type="button"
                className="absolute left-3 rounded-full p-2 text-ink-soft hover:bg-hover hover:text-ink"
                aria-label="Start a new conversation"
                title="New conversation"
                onClick={() => {
                  setLines([]);
                  setProblem(null);
                }}
              >
                <Icon name="edit" className="size-4" />
              </button>
            ) : null}
            <button type="button" className="absolute right-3 rounded-full p-2 text-ink-soft hover:bg-hover hover:text-ink" aria-label="Close help chat" onClick={close}>
              <Glyph name="close" className="size-4" />
            </button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === 'home' ? (
              <div className="space-y-4 p-5">
                <div className="pt-2">
                  <p className="font-display text-headline-lg text-ink">Hi there</p>
                  <p className="font-display text-headline-lg text-ink-soft">How can we help?</p>
                </div>
                <button
                  type="button"
                  onClick={toMessages}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-line px-4 py-3.5 text-left hover:border-line-strong hover:shadow-sm"
                >
                  <span>
                    <span className="block text-body-md font-semibold text-ink">Ask a question</span>
                    <span className="block text-body-sm text-ink-soft">The help assistant answers in seconds</span>
                  </span>
                  <Icon name="arrowUp" className="size-4 rotate-90 text-ink" />
                </button>
                <div className="rounded-xl border border-line">
                  <label className="flex h-11 items-center gap-2.5 border-b border-line-subtle px-4">
                    <Icon name="search" className="size-4 text-ink-faint" />
                    <input
                      type="search"
                      value={find}
                      onChange={(e) => setFind(e.target.value)}
                      placeholder="Search for help"
                      aria-label="Search for help"
                      className="h-full w-full bg-transparent text-body-md text-ink outline-none placeholder:text-ink-faint"
                    />
                  </label>
                  <ul>
                    {(find.trim().length > 1 ? hits : popular).map((h) => (
                      <li key={h.href}>
                        <Link href={h.href} className="flex items-center justify-between gap-3 px-4 py-2.5 text-body-sm text-ink hover:bg-hover">
                          {h.title}
                          <Glyph name="chevron_right" className="size-4 text-ink-faint" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {find.trim().length > 1 && !hits.length ? <p className="px-4 py-3 text-body-sm text-ink-soft">No articles match. Ask a question instead.</p> : null}
                </div>
              </div>
            ) : !writing && !lines.length ? (
              <div className="flex h-full flex-col items-center justify-center px-8 text-center">
                <Glyph name="chat_bubble" className="size-7 text-ink" />
                <p className="mt-3 text-title-sm text-ink">No messages</p>
                <p className="mt-1 text-body-sm text-ink-soft">Ask the help assistant anything about using Property Platform.</p>
              </div>
            ) : (
              <div className="space-y-4 p-4" aria-live="polite">
                {!lines.length ? (
                  <div>
                    <p className="text-body-sm text-ink-soft">Ask where something is or how to do it. For questions about a home or a suburb, use AI Search.</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {SUGGESTIONS.map((s) => (
                        <button key={s} type="button" className="rounded-full border border-line px-3 py-1.5 text-body-sm text-ink hover:border-line-strong" onClick={() => void ask(s)}>
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
                {lines.map((l, i) =>
                  l.role === 'user' ? (
                    <p key={i} className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-ink px-3.5 py-2 text-body-sm text-card">
                      {l.text}
                    </p>
                  ) : (
                    <div key={i} className="max-w-[92%] rounded-2xl rounded-bl-md bg-panel px-3.5 py-2.5 text-body-sm text-copy">
                      <HelpMarkdown text={l.text} allowed={new Set(l.links)} className="space-y-2" />
                    </div>
                  ),
                )}
                {busy ? (
                  <p className="w-fit rounded-2xl bg-panel px-3.5 py-2 text-body-sm text-ink-soft" role="status">
                    Thinking…
                  </p>
                ) : null}
                {problem ? (
                  <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-body-sm text-danger">
                    {problem}
                  </p>
                ) : null}
                <div ref={end} />
              </div>
            )}
          </div>

          {tab === 'messages' ? (
            writing || lines.length ? (
              <form onSubmit={submit} className="flex shrink-0 items-end gap-2 border-t border-line-subtle p-3">
                <textarea
                  ref={box}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void ask(draft);
                    }
                  }}
                  rows={1}
                  maxLength={1000}
                  placeholder="Ask a question…"
                  aria-label="Your question"
                  className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-line bg-card px-3 py-2 text-body-sm text-ink outline-none placeholder:text-ink-faint focus:border-ink"
                />
                <button type="submit" disabled={busy || !draft.trim()} aria-label="Send" className="grid size-10 place-items-center rounded-full bg-ink text-card disabled:opacity-40">
                  <Icon name="arrowUp" className="size-4" />
                </button>
              </form>
            ) : (
              <div className="flex shrink-0 justify-center pb-4">
                <button type="button" onClick={() => setWriting(true)} className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-body-sm font-semibold text-card hover:opacity-90">
                  Send us a message
                  <Icon name="arrowUp" className="size-4 rotate-90" />
                </button>
              </div>
            )
          ) : null}

          <nav className="grid shrink-0 grid-cols-2 border-t border-line-subtle" aria-label="Help chat">
            {(
              [
                { id: 'home', label: 'Home', icon: 'home' },
                { id: 'messages', label: 'Messages', icon: 'chat_bubble' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                aria-current={tab === t.id ? 'page' : undefined}
                onClick={() => setTab(t.id)}
                className={`flex flex-col items-center gap-1 py-2.5 text-label-md ${tab === t.id ? 'text-ink' : 'font-normal text-ink-faint hover:text-ink'}`}
              >
                <Glyph name={t.icon} className="size-5" />
                {t.label}
              </button>
            ))}
          </nav>
        </section>
      ) : null}

      <button
        ref={launcher}
        type="button"
        aria-label={open ? 'Close help chat' : 'Open help chat'}
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        className="fixed bottom-4 right-4 z-50 grid size-12 place-items-center rounded-full bg-ink text-card shadow-[0_6px_20px_rgb(0_0_0/0.25)] hover:opacity-90"
      >
        <Glyph name={open ? 'close' : 'chat_bubble'} className="size-5" />
      </button>
    </>
  );
}
