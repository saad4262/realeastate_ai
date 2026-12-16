'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useTransition, type MouseEvent } from 'react';
import { deleteThreadAction, renameThreadAction } from '../app/(workspace)/chat/thread-actions';
import { Icon } from './icons';
import type { SidebarThread } from './sidebar';
import styles from './sidebar.module.css';

/**
 * The sidebar's past searches, each with a "…" menu: Rename (in place) and Delete (asks first). One menu for the whole
 * list, in the browser's own popover: Escape, a click elsewhere and the keyboard work without code here, and it is
 * drawn above the sidebar's scroll box instead of being cut off by it.
 */
export function SidebarSearches({
  threads,
  activeId,
  pendingHref,
  onOpen,
  onChanged,
}: {
  threads: SidebarThread[];
  activeId: string | null;
  pendingHref: string | null;
  onOpen: (event: MouseEvent<HTMLAnchorElement>, href: string) => void;
  /** A row was renamed, or (null) deleted. */
  onChanged: (id: string, title: string | null) => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const [chosen, setChosen] = useState<SidebarThread | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function openMenu(button: HTMLButtonElement, thread: SidebarThread) {
    const at = button.getBoundingClientRect();
    opener.current = button;
    setChosen(thread);
    setError(null);
    const el = menu.current!;
    el.style.left = `${Math.max(8, at.right - 144)}px`;
    // Above the button when there is no room under it.
    el.style.top = `${at.bottom + 92 > window.innerHeight ? at.top - 88 : at.bottom + 4}px`;
    el.showPopover();
    // So the keyboard lands in the menu; Escape gives the focus back to the button.
    el.querySelector('button')?.focus();
  }

  function remove(thread: SidebarThread) {
    menu.current?.hidePopover();
    if (!window.confirm(`Delete “${thread.title}”? This cannot be undone.`)) return;
    startTransition(async () => {
      const { ok } = await deleteThreadAction(thread.id, true);
      if (ok) onChanged(thread.id, null);
      else setError('That could not be deleted. Try again.');
    });
  }

  function rename(thread: SidebarThread, title: string) {
    setRenaming(null);
    opener.current?.focus();
    if (!title.trim() || title.trim() === thread.title) return;
    startTransition(async () => {
      const result = await renameThreadAction(thread.id, title);
      if (result.ok) onChanged(thread.id, result.title);
      else setError(result.error);
    });
  }

  return (
    <>
      {error ? (
        <p role="alert" className={styles.railNoteBody}>
          {error}
        </p>
      ) : null}
      <ul className={styles.railItems} aria-busy={pending || undefined}>
        {threads.map((thread) => {
          const href = `/chat?thread=${thread.id}`;
          const active = thread.id === activeId;
          // Marked the moment it is clicked: a click that leaves no mark for two seconds is made twice.
          const opening = pendingHref === href;
          if (renaming === thread.id)
            return (
              <li key={thread.id}>
                <RenameBox title={thread.title} onDone={(title) => rename(thread, title)} />
              </li>
            );
          return (
            <li key={thread.id} className={styles.railRow}>
              <Link
                href={href}
                className={`${styles.railItem} ${active || opening ? styles.railItemActive : ''} ${opening ? styles.railItemOpening : ''}`}
                aria-current={active ? 'page' : undefined}
                aria-busy={opening || undefined}
                onClick={(event) => onOpen(event, href)}
                title={thread.tag ? `${thread.tag}: ${thread.title}` : thread.title}
                // /chat is force-dynamic: prefetching every row would render one guide per conversation.
                prefetch={false}
              >
                {thread.tag ? <span className={styles.railTag}>{thread.tag}</span> : null}
                <span className={styles.railItemTitle}>{thread.title}</span>
              </Link>
              <button type="button" className={styles.railMore} aria-label={`Options for ${thread.title}`} aria-haspopup="true" onClick={(e) => openMenu(e.currentTarget, thread)}>
                <Icon name="more" className="size-4" />
              </button>
            </li>
          );
        })}
      </ul>
      <div ref={menu} popover="auto" className={styles.railMenu}>
        <button
          type="button"
          onClick={() => {
            menu.current?.hidePopover();
            setRenaming(chosen?.id ?? null);
          }}
        >
          Rename
        </button>
        <button type="button" className={styles.railMenuDanger} onClick={() => chosen && remove(chosen)}>
          Delete
        </button>
      </div>
    </>
  );
}

/** Enter or leaving the box saves; Escape keeps the old name. */
function RenameBox({ title, onDone }: { title: string; onDone: (title: string) => void }) {
  const box = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => box.current?.select(), []);
  const finish = (value: string) => {
    if (done.current) return;
    done.current = true;
    onDone(value);
  };
  return (
    <input
      ref={box}
      className={styles.railSearchInput}
      defaultValue={title}
      maxLength={80}
      aria-label="New name"
      onBlur={(e) => finish(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(e.currentTarget.value);
        if (e.key === 'Escape') {
          e.stopPropagation();
          finish(title);
        }
      }}
    />
  );
}
