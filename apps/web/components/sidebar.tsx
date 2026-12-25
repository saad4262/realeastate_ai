'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { agentGlyph, agentIcon } from './agent-icons';
import { AccountMenu } from './account-menu';
import { NotificationBell } from './notification-bell';
import { Glyph, Icon, type GlyphName } from './icons';
import { SidebarSearches } from './sidebar-searches';
import styles from './sidebar.module.css';

/**
 * The guide's sidebar (2026-12-14): the site's name, its sections, the buyer's agents, their past
 * searches, and their account at the foot. It grew out of the conversations rail, below.
 *
 * Past conversations, permanently on the left.
 *
 * ## Why a rail and not only the History screen
 *
 * `/chat?history=1` still exists and still works — it is where a
 * conversation gets deleted, and it is the whole screen on a phone. What it
 * could not be is a PLACE: getting to it meant leaving the conversation you
 * were in, and coming back meant leaving the list. On a desktop there is
 * room for both at once, so the list stopped being a destination and became
 * furniture.
 *
 * ## Why this is memoised
 *
 * ChatView re-renders on every token of a streaming answer — dozens of times
 * a sentence — and none of them change this list. Without `memo` the rail
 * would reconcile its whole list on each one, which is the same shape of
 * problem the Composer's local draft state was moved to solve. It only pays
 * off while every prop is referentially stable, which is why `onClose` and
 * `onNewChat` are `useCallback`s over in ChatView rather than inline arrows.
 */
/** The sections, in the order the user asked for (2026-12-14). */
const NAV: readonly { href: string; label: string; icon: GlyphName; also?: string; agent?: string }[] = [
  // A chat (ADR 0122); a task's own report page is under it.
  { href: '/chat?agent=tasks', label: 'Scheduled tasks', icon: 'hub', also: '/account/tasks', agent: 'tasks' },
  { href: '/account/hub', label: 'Property Hub', icon: 'apartment' },
  { href: '/account/skills', label: 'Agents', icon: 'smart_toy' },
];

/** The two ways to search (2026-12-16): by hand, on the old Home and the pages it leads to, or by asking. */
const BROWSE = ['/home', '/search', '/sold', '/suburb', '/listing', '/property', '/compare', '/agents', '/agent', '/agency', '/affordability', '/inspections', '/opportunities', '/renovation'];

const under = (path: string, href?: string) => Boolean(href) && (path === href || path.startsWith(`${href}/`));

export type SidebarAccount = { name: string; firstName: string | null; email: string };
export type SidebarAgent = { key: string; name: string };
/** `tag` names the agent the chat was with, or "Scheduled"; null for New search. */
export type SidebarThread = { id: string; title: string; tag: string | null; lastMessageAt: string };
/** Everything the sidebar shows that depends on who is looking (lib/sidebar.ts). */
/**
 * `unsure`: nobody could be confirmed, but this browser holds a session. The Auth server or the database did not answer
 * in time; a session that is really over has its cookie removed. Never drawn as signed out (the shell asks again).
 */
export type SidebarData = { signedIn: boolean; unsure?: boolean; account: SidebarAccount | null; agents: SidebarAgent[]; threads: SidebarThread[] };

export const Sidebar = memo(function Sidebar({
  threads,
  signedIn,
  account,
  agents,
  loading = false,
  activeId,
  historyOpen,
  newActive,
  activeAgent = null,
  open,
  hidden = false,
  onClose,
  onCollapse,
  onNewChat,
  pendingHref,
  onOpen,
  onThreadChanged,
}: {
  threads: SidebarThread[];
  signedIn: boolean;
  /** Who is signed in, for the foot of the sidebar; null signed out. */
  account: SidebarAccount | null;
  /** Every agent that is on, in order (lib/sidebar.ts); three show until "Show all". */
  agents: SidebarAgent[];
  /** The rows are still on their way (a static page's sidebar fetches them): draw no account or searches yet. */
  loading?: boolean;
  /** The thread the URL has open, so the rail can mark its own row. */
  activeId: string | null;
  /** True on `/chat?history=1` — the full-screen list is the active view. */
  historyOpen: boolean;
  /** A blank chat is on screen, so "New search" is the active item. */
  newActive: boolean;
  /** The agent whose chat is on screen (`/chat?agent=…`), so its row is marked. */
  activeAgent?: string | null;
  /**
   * Drawer state, and MOBILE ONLY.
   *
   * Above 1024px the rail is part of the layout and this is ignored by the
   * stylesheet entirely, which is why it can default to `false` without the
   * rail vanishing on a desktop. A single "is it open" flag that meant both
   * things would have to be `true` on load for the desktop and `false` on
   * load for the phone, and the server cannot know which it is rendering
   * for.
   */
  open: boolean;
  /** Desktop: hidden by its panel button. */
  hidden?: boolean;
  onClose: () => void;
  /** The panel button: hides the sidebar on a desktop, closes the drawer on a phone. */
  onCollapse: () => void;
  /** Clear the draft in place — see the note on ChatToolbar's own handler. */
  onNewChat: () => void;
  /**
   * The row whose conversation is being fetched right now, or null.
   *
   * An href rather than a thread id, so the footer link to the history
   * screen can be in the same state without a second prop meaning the same
   * thing about a different kind of row.
   */
  pendingHref: string | null;
  /** Navigate inside a transition — see the note in ChatView. */
  onOpen: (href: string) => void;
  /** A past search was renamed, or (null) deleted. */
  onThreadChanged: (id: string, title: string | null) => void;
}) {
  const path = usePathname();
  const [filter, setFilter] = useState('');
  const [searching, setSearching] = useState(false);
  const [allAgents, setAllAgents] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searching) searchRef.current?.focus();
  }, [searching]);

  /**
   * Open a row through the router instead of letting the anchor do it.
   *
   * These stay `<Link>`s — the href is real, middle-click and "open in new
   * tab" and a copied address all have to keep working, and an onClick on a
   * `<button>` would have thrown all of that away. So a plain left click is
   * the only one taken over: anything with a modifier on it is the visitor
   * asking the BROWSER for something, and the default is what does it.
   *
   * The handover is what buys the pending state. A Link navigates outside
   * any transition, so React never reports the wait and there is nothing to
   * draw a skeleton from; ChatView's `go` puts the same push inside
   * `startTransition`.
   */
  const openHref = useCallback(
    (event: MouseEvent<HTMLAnchorElement>, href: string) => {
      onClose();
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      onOpen(href);
    },
    [onClose, onOpen],
  );

  /**
   * Escape closes the drawer.
   *
   * A panel that covers the screen and can only be dismissed by finding a
   * particular × is a panel somebody gets stuck behind — and Escape is the
   * first thing a keyboard user tries, before they go looking. Bound only
   * while it is open, so the rest of the time there is no listener on the
   * document at all.
   */
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  /**
   * The rows already here answer at once; the server's answer, over every kept chat and not only these, replaces them
   * after a pause in typing.
   */
  const needle = filter.trim();
  const [found, setFound] = useState<{ for: string; threads: SidebarThread[] } | null>(null);
  useEffect(() => {
    if (!needle) return;
    const stop = new AbortController();
    const wait = setTimeout(() => {
      fetch(`/api/searches?q=${encodeURIComponent(needle)}`, { signal: stop.signal })
        .then((r) => (r.ok ? (r.json() as Promise<{ threads: SidebarThread[] }>) : null))
        .then((r) => r && setFound({ for: needle, threads: r.threads }))
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(wait);
      stop.abort();
    };
  }, [needle, threads]);
  const matching = useMemo(() => {
    if (!needle) return threads;
    return found?.for === needle ? found.threads : threads.filter((thread) => thread.title.toLowerCase().includes(needle.toLowerCase()));
  }, [needle, found, threads]);

  const browsing = BROWSE.some((href) => under(path, href));

  return (
    <>
      {/*
        The scrim. Rendered only while the drawer is open, and only visible
        below 1024px — above it the rail is in the layout and has nothing to
        sit on top of. A click anywhere on it closes, which is the gesture
        people try before they look for the ×.
      */}
      {open ? (
        <button type="button" className={styles.railScrim} aria-label="Close the menu" onClick={onClose} />
      ) : null}

      <aside
        className={`${styles.rail} ${open ? styles.railOpen : ''} ${hidden ? styles.railHidden : ''}`}
        aria-label="Main menu"
      >
        <div className={styles.railHead}>
          <Link href="/" className={styles.railBrand} onClick={onClose}>
            Property Platform
          </Link>
          <button
            type="button"
            className={`${styles.railIconBtn} ${searching ? styles.railIconBtnOn : ''}`}
            aria-label="Search your searches"
            aria-pressed={searching}
            onClick={() => {
              setSearching((on) => !on);
              setFilter('');
            }}
          >
            <Glyph name="search" className="size-5" />
          </button>
          <button type="button" className={styles.railIconBtn} aria-label="Hide the menu" onClick={onCollapse}>
            <Glyph name="dock_to_right" className="size-5" />
          </button>
        </div>

        <div className={styles.railScroll}>
          <nav className={styles.railModes} aria-label="Way of searching">
            {(
              [
                { href: '/home', label: 'Browse', icon: 'home', on: browsing },
                { href: '/', label: 'AI Search', icon: 'auto_awesome', on: !browsing },
              ] as const
            ).map((m) => (
              <Link key={m.href} href={m.href} className={`${styles.railMode} ${m.on ? styles.railModeOn : ''}`} aria-current={m.on ? 'true' : undefined} onClick={onClose}>
                <Glyph name={m.icon} className="size-[15px]" />
                {m.label}
              </Link>
            ))}
          </nav>
          <nav className={styles.railNav} aria-label="Sections">
            <button
              type="button"
              className={`${styles.railLink} ${newActive ? styles.railLinkActive : ''}`}
              aria-current={newActive ? 'page' : undefined}
              onClick={() => {
                onNewChat();
                onClose();
              }}
            >
              <Glyph name="edit_square" className={styles.railLinkIcon} />
              New search
            </button>
            {NAV.map((item) => {
              const active = under(path, item.href) || under(path, item.also) || (item.agent !== undefined && item.agent === activeAgent);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`${styles.railLink} ${active ? styles.railLinkActive : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={onClose}
                >
                  <Glyph name={item.icon} className={styles.railLinkIcon} />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {!loading && (!signedIn || agents.length > 0) ? (
            <section className={styles.railSection} aria-labelledby="rail-agents">
              <h2 id="rail-agents" className={styles.railSectionLabel}>
                My agents
              </h2>
              {/* Signed out: a way in, not the catalog (the user, 2026-12-25). */}
              {!signedIn ? (
                <Link href={`/login?next=${encodeURIComponent(path)}`} className={styles.railChip} onClick={onClose}>
                  Sign in
                </Link>
              ) : (
              <>
              {(allAgents ? agents : agents.slice(0, 3)).map((agent) => (
                <Link
                  key={agent.key}
                  href={`/chat?agent=${agent.key}`}
                  className={`${styles.railLink} ${activeAgent === agent.key ? styles.railLinkActive : ''}`}
                  aria-current={activeAgent === agent.key ? 'page' : undefined}
                  onClick={onClose}
                >
                  {agentGlyph(agent.key) ? (
                    <Glyph name={agentGlyph(agent.key)!} className={styles.railLinkIcon} />
                  ) : (
                    <Icon name={agentIcon(agent.key)} className={styles.railLinkIcon} />
                  )}
                  <span className={styles.railLinkText}>{agent.name}</span>
                </Link>
              ))}
              {agents.length > 3 ? (
                <button type="button" className={styles.railShowAll} aria-expanded={allAgents} onClick={() => setAllAgents((was) => !was)}>
                  {allAgents ? 'Show less' : `Show all (${agents.length})`}
                </button>
              ) : null}
              </>
              )}
            </section>
          ) : null}

          <section className={styles.railSection} aria-labelledby="rail-searches">
            <h2 id="rail-searches" className={styles.railSectionLabel}>
              Searches
            </h2>

            {searching ? (
              <input
                ref={searchRef}
                type="search"
                className={styles.railSearchInput}
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder="Search your searches"
                aria-label="Search your searches by title"
              />
            ) : null}

            {loading ? null : !signedIn && threads.length === 0 ? (
              <p className={styles.railNoteBody}>
                Your searches are kept on this browser for 90 days.{' '}
                <Link href={`/login?next=${encodeURIComponent('/chat')}`} className={styles.railNoteLink}>
                  Sign in
                </Link>{' '}
                to keep them on any device.
              </p>
            ) : threads.length === 0 && !needle ? (
              <p className={styles.railNoteBody}>Ask the guide something and it will show up here.</p>
            ) : matching.length === 0 ? (
              <p className={styles.railNoteBody}>No search matches “{needle}”.</p>
            ) : (
              <SidebarSearches threads={matching} activeId={historyOpen ? null : activeId} pendingHref={pendingHref} onOpen={openHref} onChanged={onThreadChanged} />
            )}

          </section>
        </div>

        <div className={styles.railFoot}>
          {loading ? (
            // A static page cannot tell yet who is looking: a neutral way in, as AppShell's header draws one.
            <Link href="/account" className={styles.railMe} onClick={onClose}>
              <span className={styles.railAvatar} aria-hidden>
                <Icon name="user" className="size-4" />
              </span>
              <span className={styles.railMeName}>Account</span>
            </Link>
          ) : account ? (
            <>
              <AccountMenu account={account} onNavigate={onClose} />
              <NotificationBell onNavigate={onClose} />
            </>
          ) : (
            <>
              <Link href={`/login?next=${encodeURIComponent('/chat')}`} className={styles.railSignIn}>
                Sign in
              </Link>
              <AccountMenu account={null} onNavigate={onClose} />
            </>
          )}
        </div>
      </aside>
    </>
  );
});
