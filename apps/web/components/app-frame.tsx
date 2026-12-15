import type { ReactNode } from 'react';
import { loadSidebar } from '../lib/sidebar';
import { currentWebUser } from '../lib/session';
import styles from './sidebar.module.css';
import { WebShell } from './web-shell';
import { SidebarSeed } from './workspace';

/**
 * A workspace page's frame (2026-12-14). The sidebar itself is the layout's (components/workspace.tsx); this hands
 * it the rows for whoever is signed in. `staticPage`: the page reads no session (`/home`, ARCHITECTURE § 11), so
 * the sidebar fetches its own rows in the browser instead.
 */
export async function AppFrame({
  children,
  staticPage = false,
  wide = false,
}: {
  children: ReactNode;
  staticPage?: boolean;
  /** Full-bleed, as AppShell's `wide`: the page sets its own width and padding. */
  wide?: boolean;
}) {
  const content = wide ? children : <div className={styles.frameContent}>{children}</div>;
  if (staticPage) return <WebShell bare>{content}</WebShell>;
  const user = await currentWebUser();
  return (
    <WebShell bare account={{ signedIn: Boolean(user) }}>
      <SidebarSeed data={await loadSidebar(user)} />
      {content}
    </WebShell>
  );
}
