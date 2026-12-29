'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { SignOutButton } from '@/components/sign-out-button';
import { SHELLS } from '@/components/shell/surfaces';
import styles from './os.module.css';

/**
 * The admin console's frame in the Stitch "Admin OS" design (ADR 0146): the grouped sidebar, the header's top tabs and
 * its status chip. A client island because the active item must follow navigation (layouts do not re-render) and the
 * sidebar collapses. The page and the counts are server-rendered and passed in.
 */

const TOP_TABS = [
  { href: '/platform', label: 'Platform Intelligence', icon: 'monitoring', count: null },
  { href: '/agencies', label: 'Agencies', icon: 'corporate_fare', count: 'agencies' },
  { href: '/users', label: 'Property Search Users', icon: 'person_search', count: 'users' },
  { href: '/users/visitors', label: 'Visitor Intelligence', icon: 'visibility', count: null },
  { href: '/site-activity', label: 'Audience Segments', icon: 'workspaces', count: null },
  { href: '/access-log', label: 'Privacy & Audit', icon: 'verified_user', count: null },
] as const;

/** The longest plain href the path sits under; `#` and `?` shortcuts never light up. */
function activeOf(pathname: string, hrefs: readonly string[]): string | null {
  let best: string | null = null;
  for (const href of hrefs) {
    if (/[#?]/.test(href)) continue;
    if ((pathname === href || pathname.startsWith(`${href}/`)) && href.length > (best?.length ?? 0)) best = href;
  }
  return best;
}

export type AdminChips = { platform: ReactNode; agencies: ReactNode; users: ReactNode; profile: ReactNode; other: ReactNode };

export function AdminFrame({
  userLabel,
  counts,
  chips,
  children,
}: {
  userLabel: string;
  counts: { agencies: ReactNode; users: ReactNode };
  chips: AdminChips;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { groups, navLabel, home } = SHELLS.admin;
  const items = groups.flatMap((g) => g.items);
  const activeNav = activeOf(pathname, items.map((i) => i.href));
  const activeTab = activeOf(pathname, TOP_TABS.map((t) => t.href));
  // Open on a wide screen, closed on a narrow one; a nav click closes the narrow drawer.
  const [open, setOpen] = useState(true);
  useEffect(() => {
    if (window.matchMedia('(max-width: 899px)').matches) setOpen(false);
  }, [pathname]);

  const chip =
    pathname.startsWith('/platform') ? chips.platform
    : pathname === '/agencies' ? chips.agencies
    : pathname === '/users' ? chips.users
    : /^\/users\/(?!visitors)[^/]+/.test(pathname) ? chips.profile
    : chips.other;
  const initial = userLabel.trim().charAt(0).toUpperCase() || 'A';

  return (
    <>
      {open ? (
        <aside id="admin-sidebar" className={styles.aside}>
          <div className={styles.asideTop}>
            <div className={styles.brandRow}>
              <Link href={home} className={styles.brand}>
                <svg className={styles.brandMark} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v0" />
                  <path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2" />
                  <path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8" />
                  <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
                </svg>
                <span>
                  <span className={styles.brandName}>LocalAgentHub</span>
                  <span className={styles.brandSub}>Admin · Global platform admin</span>
                </span>
              </Link>
              <button type="button" className={styles.iconBtn} aria-label="Collapse sidebar" aria-controls="admin-sidebar" aria-expanded onClick={() => setOpen(false)}>
                <span className={styles.icon} style={{ fontSize: 18 }} aria-hidden>dock_to_right</span>
              </button>
            </div>

            <nav aria-label={navLabel} className={styles.nav}>
              {groups.map((g) => (
                <div key={g.label} className={styles.navGroup}>
                  <span className={styles.navHead}>{g.label}</span>
                  {g.items.map((item) => {
                    if (item.soon) {
                      return (
                        <span key={item.label} className={`${styles.navLink} ${styles.navLinkOff}`} aria-disabled="true" title="Not available yet">
                          <span className={styles.icon} aria-hidden>{item.icon}</span>
                          <span>{item.label}</span>
                        </span>
                      );
                    }
                    const on = item.href === activeNav;
                    return (
                      <Link
                        key={item.label}
                        href={item.href}
                        className={`${styles.navLink}${on ? ` ${styles.navLinkOn}` : ''}`}
                        aria-current={on ? 'page' : undefined}
                      >
                        <span className={styles.icon} aria-hidden>{item.icon}</span>
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
          </div>

          <div className={styles.asideFoot}>
            <div className={styles.who}>
              <div className={styles.whoAvatar} aria-hidden>{initial}</div>
              <div style={{ minWidth: 0 }}>
                <span className={styles.whoName}>{userLabel}</span>
                <span className={styles.whoRole}>Platform Admin</span>
              </div>
            </div>
            <div className={styles.footBtns}>
              <Link href="/security" className={styles.iconBtn} aria-label="Security" title="Security">
                <span className={styles.icon} aria-hidden>shield</span>
              </Link>
              <SignOutButton className={styles.iconBtn} title="Sign out">
                <span className={styles.icon} aria-hidden>logout</span>
              </SignOutButton>
            </div>
          </div>
        </aside>
      ) : null}
      {open ? <button type="button" className={styles.scrim} aria-label="Close menu" onClick={() => setOpen(false)} /> : null}

      <main className={styles.main}>
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            {open ? null : (
              <button type="button" className={styles.expandBtn} aria-label="Expand sidebar" aria-controls="admin-sidebar" aria-expanded={false} onClick={() => setOpen(true)}>
                <span className={styles.icon} style={{ fontSize: 18 }} aria-hidden>dock_to_right</span>
              </button>
            )}
            <nav aria-label="Admin top views" className={styles.topTabs}>
              {TOP_TABS.map((t) => {
                const on = t.href === activeTab;
                return (
                  <Link key={t.href} href={t.href} className={`${styles.topTab}${on ? ` ${styles.topTabOn}` : ''}`} aria-current={on ? 'page' : undefined}>
                    <span className={styles.icon} aria-hidden>{t.icon}</span>
                    <span>
                      {t.label}
                      {t.count ? <> ({counts[t.count]})</> : null}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>
          {chip}
        </header>
        {children}
      </main>
    </>
  );
}
