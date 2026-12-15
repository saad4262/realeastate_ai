'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { LocalTime } from '@repo/ui';
import { markNotificationsSeenAction } from '../lib/notification-action';
import type { Notice } from '../lib/notifications';
import { Glyph, Icon, type IconName } from './icons';
import styles from './sidebar.module.css';

const KIND: Record<Notice['kind'], { icon: IconName; label: string }> = {
  meeting: { icon: 'calendar', label: 'Meeting · ' },
  email: { icon: 'mail', label: '' },
  task: { icon: 'doc', label: 'Scheduled task · ' },
};

/** The sidebar's bell: a red dot while something is unseen, a popup of the latest, "See all" for the full page. */
export function NotificationBell({ onNavigate }: { onNavigate?: () => void }) {
  const [items, setItems] = useState<Notice[] | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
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

  // The dots go when the server has saved it; a failed press leaves them, to press again.
  const markAll = async () => {
    if (await markNotificationsSeenAction().catch(() => false)) setItems((now) => now && now.map((n) => ({ ...n, isNew: false })));
  };

  const unread = (items ?? []).filter((n) => n.isNew).length;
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
            <p className={styles.bellEmpty}>Nothing new. Meetings, emails from agencies and your scheduled tasks&rsquo; reports show up here.</p>
          ) : (
            <ul className={styles.bellList}>
              {items.map((n) => (
                <li key={n.key}>
                  <Link href={n.href} className={styles.bellItem} onClick={go}>
                    <span className={styles.bellIcon} aria-hidden>
                      <Icon name={KIND[n.kind].icon} className="size-4" />
                    </span>
                    <span className={styles.bellText}>
                      <span className={styles.bellItemTitle}>
                        {n.isNew ? <span className={styles.bellNew} role="img" aria-label="New" /> : null}
                        {n.title}
                      </span>
                      <span className={styles.bellMeta}>
                        {KIND[n.kind].label}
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
