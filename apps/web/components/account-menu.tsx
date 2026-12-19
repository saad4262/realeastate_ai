'use client';

import { useEffect, useRef, useState } from 'react';
import { setTheme, THEME_TEXT, THEMES, type Theme } from '../lib/theme';
import { Glyph, type GlyphName } from './icons';
import { openSettings } from './settings-window';
import type { SidebarAccount } from './sidebar';
import styles from './sidebar.module.css';
import { useTheme } from './use-site-look';

const THEME_ICON: Record<Theme, GlyphName> = { light: 'light_mode', dark: 'dark_mode', system: 'computer' };

/** The help box's rows: each opens in a new tab, so the chat or search the buyer is in stays where it was. */
const HELP_LINKS: readonly { href: string; label: string; icon: GlyphName }[] = [
  { href: '/help', label: 'Help center', icon: 'help' },
  { href: '/help#chat', label: 'Chat with help', icon: 'chat_bubble' },
  { href: '/terms-of-service', label: 'Terms of service', icon: 'info' },
  { href: '/privacy-policy', label: 'Privacy policy', icon: 'info' },
];

/**
 * The foot of the sidebar (2026-12-16): the buyer's name opens who is signed in, All settings, Appearance, Help and Sign out.
 * Signed out, Appearance and the help centre. A second box opens beside a row; on a phone it opens under it. Escape and a click
 * elsewhere close it.
 */
export function AccountMenu({ account, onNavigate }: { account: SidebarAccount | null; onNavigate: () => void }) {
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<'account' | 'look' | 'help' | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const theme = useTheme();

  useEffect(() => {
    if (!open) return;
    const close = (back: boolean) => {
      setOpen(false);
      setSide(null);
      if (back) opener.current?.focus();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close(true);
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && close(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  const toggle = (which: 'account' | 'look' | 'help') => setSide((was) => (was === which ? null : which));
  const looks = (
    <div className={styles.menuSide} role="group" aria-label="Appearance">
      {THEMES.map((t) => (
        <button key={t} type="button" className={styles.menuRow} aria-pressed={theme === t} onClick={() => setTheme(t)}>
          <Glyph name={THEME_ICON[t]} className="size-[17px]" />
          <span className={styles.menuText}>{THEME_TEXT[t]}</span>
          {theme === t ? <Glyph name="check" className="size-4" /> : null}
        </button>
      ))}
    </div>
  );

  const helpRow = (link: (typeof HELP_LINKS)[number]) => (
    <a key={link.href} href={link.href} target="_blank" rel="noopener" className={styles.menuRow} onClick={() => setOpen(false)}>
      <Glyph name={link.icon} className="size-[17px]" />
      <span className={styles.menuText}>{link.label}</span>
      <Glyph name="open_in_new" className="size-[15px]" />
    </a>
  );

  return (
    <div ref={root} className={account ? styles.menuWrap : undefined}>
      {account ? (
        <button ref={opener} type="button" className={styles.railMe} aria-expanded={open} aria-label={`${account.name}: account and settings`} onClick={() => setOpen((was) => !was)}>
          <span className={styles.railAvatar} aria-hidden>
            {(account.name.trim()[0] ?? '?').toUpperCase()}
          </span>
          <span className={styles.railMeName}>{account.name}</span>
        </button>
      ) : (
        <button ref={opener} type="button" className={styles.railIconBtn} aria-expanded={open} aria-label="Appearance" onClick={() => setOpen((was) => !was)}>
          <Glyph name={THEME_ICON[theme]} className="size-5" />
        </button>
      )}

      {open ? (
        <div className={styles.menu}>
          {account ? (
            <>
              <div className={styles.menuSlot}>
                <button type="button" className={`${styles.menuRow} ${styles.menuWho}`} aria-expanded={side === 'account'} onClick={() => toggle('account')}>
                  <span className={styles.railAvatar} aria-hidden>
                    {(account.name.trim()[0] ?? '?').toUpperCase()}
                  </span>
                  <span className={styles.menuText}>
                    <b>{account.name}</b>
                    <small>{account.email}</small>
                  </span>
                  <Glyph name="chevron_right" className="size-[17px]" />
                </button>
                {side === 'account' ? (
                  <div className={styles.menuSide} role="group" aria-label="Accounts">
                    {/* Drawn, not built: more than one account in a browser is a later step (docs/USERSIDE-UI-PLAN-2.md). */}
                    <button type="button" className={styles.menuRow} disabled>
                      <Glyph name="add" className="size-[18px]" />
                      <span className={styles.menuText}>Add account</span>
                      <span className={styles.soon}>Soon</span>
                    </button>
                  </div>
                ) : null}
              </div>
              <hr className={styles.menuLine} />
              <button
                type="button"
                className={styles.menuRow}
                onClick={() => {
                  setOpen(false);
                  onNavigate();
                  openSettings('account');
                }}
              >
                <Glyph name="settings" className="size-[17px]" />
                <span className={styles.menuText}>All settings</span>
                <small>Shift+Ctrl+,</small>
              </button>
              <hr className={styles.menuLine} />
            </>
          ) : null}
          {account ? (
            <div className={styles.menuSlot}>
              <button type="button" className={styles.menuRow} aria-expanded={side === 'look'} onClick={() => toggle('look')}>
                <Glyph name={THEME_ICON[theme]} className="size-[17px]" />
                <span className={styles.menuText}>
                  Appearance
                  <small>{THEME_TEXT[theme]}</small>
                </span>
                <Glyph name="chevron_right" className="size-[17px]" />
              </button>
              {side === 'look' ? looks : null}
            </div>
          ) : (
            <div className={styles.menuPlain}>
              {looks}
              <hr className={styles.menuLine} />
              {helpRow(HELP_LINKS[0]!)}
            </div>
          )}
          {account ? (
            <>
              <hr className={styles.menuLine} />
              <div className={styles.menuSlot}>
                <button type="button" className={styles.menuRow} aria-expanded={side === 'help'} onClick={() => toggle('help')}>
                  <Glyph name="help" className="size-[17px]" />
                  <span className={styles.menuText}>Help</span>
                  <Glyph name="chevron_right" className="size-[17px]" />
                </button>
                {side === 'help' ? (
                  <div className={`${styles.menuSide} ${styles.menuSideUp}`} role="group" aria-label="Help">
                    {HELP_LINKS.map(helpRow)}
                  </div>
                ) : null}
              </div>
              <hr className={styles.menuLine} />
              {/* A form: /sign-out is POST only, so nothing can follow it as a link. */}
              <form method="post" action="/sign-out">
                <button type="submit" className={styles.menuRow}>
                  <Glyph name="logout" className="size-[17px]" />
                  <span className={styles.menuText}>Sign out</span>
                </button>
              </form>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
