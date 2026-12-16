'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { Glyph } from './icons';
import styles from './sidebar.module.css';

export type InfoTab = { id: string; label: string; content: ReactNode };

/**
 * The right-hand panel shared by an agent's chat and, next, a scheduled task (2026-12-14): a head, then
 * Activity | Library | Details tabs. Docked beside the page on a wide screen; a drawer from the right otherwise.
 */
export function InfoPanel({
  title,
  icon,
  tabs,
  tab: chosen,
  onTab,
  initialTab,
  docked,
  open,
  onClose,
}: {
  title: string;
  icon: ReactNode;
  tabs: InfoTab[];
  initialTab?: string;
  /** The open tab, when the page decides it; with `onTab`. */
  tab?: string;
  onTab?: (id: string) => void;
  /** In the layout on a wide screen (it still becomes a drawer below 1280px). */
  docked: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const [own, setOwn] = useState(initialTab ?? tabs[0]?.id);
  const tab = chosen ?? own;
  const setTab = onTab ?? setOwn;
  const id = useId();
  const current = tabs.find((t) => t.id === tab) ?? tabs[0];

  // Escape closes the drawer, as it does the sidebar's.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <>
      {open ? <div className={styles.infoScrim} onClick={onClose} aria-hidden /> : null}
      <aside
        className={`${styles.info} ${docked ? styles.infoDocked : ''} ${open ? styles.infoOpen : ''}`}
        aria-label={`${title}: details`}
      >
        <button type="button" className={styles.infoClose} onClick={onClose} aria-label="Close the panel">
          <Glyph name="close" className="size-[18px]" />
        </button>
        <div className={styles.infoHead}>
          <span className={styles.infoIcon}>{icon}</span>
          <h2 className={styles.infoTitle}>{title}</h2>
        </div>
        <div className={styles.infoTabs} role="tablist" aria-label={title}>
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`${id}-${t.id}`}
              aria-selected={t.id === current?.id}
              aria-controls={`${id}-panel`}
              className={`${styles.infoTab} ${t.id === current?.id ? styles.infoTabActive : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${current?.id}`} className={styles.infoBody}>
          {current?.content}
        </div>
      </aside>
    </>
  );
}
