'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Glyph } from './icons';
import { Sidebar, type SidebarAccount, type SidebarAgent, type SidebarData, type SidebarThread } from './sidebar';
import { SettingsWindow } from './settings-window';
import styles from './sidebar.module.css';

/** What the guide's page tells the sidebar while it is on screen: its own rows, and how to open and start chats. */
export type ChatBinding = {
  signedIn: boolean;
  /** See SidebarData. */
  unsure: boolean;
  account: SidebarAccount | null;
  agents: SidebarAgent[];
  threads: SidebarThread[];
  activeId: string | null;
  historyOpen: boolean;
  newActive: boolean;
  activeAgent: string | null;
  pendingHref: string | null;
  onOpen: (href: string) => void;
  onNewChat: () => void;
};

type Workspace = {
  /** A page that read the session hands over the sidebar's rows (AppFrame). */
  seed: (data: SidebarData) => void;
  bindChat: (binding: ChatBinding | null) => void;
  openRail: () => void;
  closeRail: () => void;
  /** Desktop: hidden by its panel button. */
  hidden: boolean;
};

/** How long to wait before each new try at confirming a session. */
const RETRY_MS = [1_500, 4_000, 10_000, 30_000];

const WorkspaceContext = createContext<Workspace | null>(null);

/** Null outside the workspace layout. */
export const useWorkspace = () => useContext(WorkspaceContext);

/** Hands a page's sidebar rows to the layout's sidebar. Renders nothing. */
export function SidebarSeed({ data }: { data: SidebarData }) {
  const workspace = useWorkspace();
  useEffect(() => workspace?.seed(data), [workspace, data]);
  return null;
}

/**
 * The sidebar every workspace page shares (2026-12-14): it lives in the route group's layout, so moving between
 * the guide, Home, Agents, Scheduled tasks, Favourites and the account pages swaps only the page beside it — the
 * sidebar, its scroll and its open sections stay, as ChatGPT's and Gemini's do. Its rows come from the page when
 * the page read the session (AppFrame, the guide), else from /api/sidebar once (`/home` is static).
 */
export function WorkspaceShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [data, setData] = useState<SidebarData | null>(null);
  const [chat, setChat] = useState<ChatBinding | null>(null);
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const seeded = useRef(false);

  const seed = useCallback((rows: SidebarData) => {
    seeded.current = true;
    setData(rows);
  }, []);

  const bindChat = useCallback((binding: ChatBinding | null) => {
    setChat(binding);
    if (binding) {
      seeded.current = true;
      setData({ signedIn: binding.signedIn, unsure: binding.unsure, account: binding.account, agents: binding.agents, threads: binding.threads });
    }
  }, []);

  // Children's effects run first, so a page that seeds has done it by now and nothing is fetched.
  useEffect(() => {
    if (seeded.current) return;
    let live = true;
    fetch('/api/sidebar')
      .then((res) => (res.ok ? (res.json() as Promise<SidebarData>) : null))
      .then((rows) => live && rows && !seeded.current && setData(rows))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  // A session that could not be confirmed is asked about again, a few times and further apart; once it is, the page is
  // read again too, as it was drawn for nobody. A failed answer leaves the neutral "Account" at the foot.
  const unsure = data?.unsure ?? false;
  useEffect(() => {
    if (!unsure) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const waits = RETRY_MS.values();
    const next = () => {
      const wait = waits.next();
      if (wait.done) return;
      timer = setTimeout(() => {
        fetch('/api/sidebar')
          .then((res) => (res.ok ? (res.json() as Promise<SidebarData>) : null))
          .catch(() => null)
          .then((rows) => {
            if (!live) return;
            if (!rows || rows.unsure) return next();
            setData(rows);
            if (rows.signedIn) router.refresh();
          });
      }, wait.value);
    };
    next();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [unsure, router]);

  const openRail = useCallback(() => {
    setOpen(true);
    setHidden(false);
  }, []);
  const closeRail = useCallback(() => setOpen(false), []);
  const collapse = useCallback(() => {
    setOpen(false);
    setHidden(true);
  }, []);
  const newChat = useCallback(() => router.push('/chat'), [router]);
  const activeId = chat?.activeId ?? null;
  const changeThread = useCallback(
    (id: string, title: string | null) => {
      // At once here; the chat's own page re-reads its rows (the action revalidates it).
      setData((d) => d && { ...d, threads: title === null ? d.threads.filter((t) => t.id !== id) : d.threads.map((t) => (t.id === id ? { ...t, title } : t)) });
      if (title === null && id === activeId) router.push('/chat');
    },
    [router, activeId],
  );
  const go = useCallback((href: string) => router.push(href), [router]);

  const workspace = useMemo(() => ({ seed, bindChat, openRail, closeRail, hidden }), [seed, bindChat, openRail, closeRail, hidden]);
  // The guide draws its own menu button in its toolbar.
  const isChat = path === '/' || path.startsWith('/chat');

  return (
    <WorkspaceContext.Provider value={workspace}>
      <div className={styles.frame}>
        <Sidebar
          threads={data?.threads ?? []}
          signedIn={data?.signedIn ?? false}
          account={data?.account ?? null}
          agents={data?.agents ?? []}
          loading={!data || unsure}
          activeId={activeId}
          historyOpen={chat?.historyOpen ?? false}
          newActive={chat?.newActive ?? false}
          activeAgent={chat?.activeAgent ?? null}
          open={open}
          hidden={hidden}
          onClose={closeRail}
          onCollapse={collapse}
          onNewChat={chat?.onNewChat ?? newChat}
          pendingHref={chat?.pendingHref ?? null}
          onOpen={chat?.onOpen ?? go}
          onThreadChanged={changeThread}
        />
        <div className={`${styles.frameMain} ${hidden ? styles.frameMainBar : ''}`}>
          {isChat ? null : (
            <div className={`${styles.frameBar} ${hidden ? styles.frameBarShown : ''}`}>
              <button type="button" className={styles.railIconBtn} aria-label="Open the menu" onClick={openRail}>
                <Glyph name="menu" className="size-5" />
              </button>
            </div>
          )}
          {children}
        </div>
        <SettingsWindow account={data?.account ?? null} />
      </div>
    </WorkspaceContext.Provider>
  );
}
