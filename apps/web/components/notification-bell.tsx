'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LocalTime } from '@repo/ui';
import type { Notice } from '../lib/notifications';
import { Glyph, Icon } from './icons';
import styles from './sidebar.module.css';

// shortcut: "read" lives in this browser's localStorage, so another device shows the dot again; move it to a
// user column when notifications grow past meetings and emails.
const SEEN = 'pp:notifications-seen';

function readSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

/** The sidebar's bell: a red dot while something is unseen, a popup of the latest, "See all" for the full page. */
export function NotificationBell({ onNavigate }: { onNavigate?: () => void }) {
  const [items, setItems] = useState<Notice[] | null>(null);
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSeen(readSeen());
    let live = true;
    fetch('/api/notifications')
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((d: { items: Notice[] }) => live && setItems(d.items))
      .catch(() => live && setItems([]));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  const markAll = useCallback(() => {
    const keys = (items ?? []).map((n) => n.key);
    localStorage.setItem(SEEN, JSON.stringify(keys));
    setSeen(new Set(keys));
  }, [items]);

  const unread = (items ?? []).filter((n) => !seen.has(n.key)).length;
  const go = () => {
    setOpen(false);
    onNavigate?.();
  };

  return (
    <div ref={box} className={styles.bellWrap}>
      <button
        type="button"
        className={`${styles.railIconBtn} ${open ? styles.railIconBtnOn : ''}`}
        aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}
        title="Notifications"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Glyph name="notifications" className="size-5" />
        {unread ? <span className={styles.bellDot} aria-hidden /> : null}
      </button>

      {open ? (
        <div className={styles.bellPop} role="dialog" aria-label="Notifications">
          <div className={styles.bellHead}>
            <span className={styles.bellTitle}>Notifications</span>
            {unread ? (
              <button type="button" className={styles.bellMark} onClick={markAll}>
                Mark all read
              </button>
            ) : null}
          </div>
          {items === null ? (
            <p className={styles.bellEmpty}>Loading…</p>
          ) : items.length === 0 ? (
            <p className={styles.bellEmpty}>Nothing new. Meetings and emails from agencies show up here.</p>
          ) : (
            <ul className={styles.bellList}>
              {items.map((n) => (
                <li key={n.key}>
                  <Link href={n.href} className={styles.bellItem} onClick={go}>
                    <span className={styles.bellIcon} aria-hidden>
                      <Icon name={n.kind === 'meeting' ? 'calendar' : 'mail'} className="size-4" />
                    </span>
                    <span className={styles.bellText}>
                      <span className={styles.bellItemTitle}>
                        {seen.has(n.key) ? null : <span className={styles.bellNew} aria-label="New" />}
                        {n.title}
                      </span>
                      <span className={styles.bellMeta}>
                        {n.kind === 'meeting' ? 'Meeting · ' : ''}
                        {n.detail} · <LocalTime iso={n.at} style="short" />
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/account/meetings" className={styles.bellAll} onClick={go}>
            See all
          </Link>
        </div>
      ) : null}
    </div>
  );
}
