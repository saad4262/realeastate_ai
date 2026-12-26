'use client';

import { TabLink } from '@/components/tab-link';
import { usePathname } from 'next/navigation';
import { useHubHref } from './surface';
import s from './live-hub.module.css';

/** The hub's tab bar, the design's five views. The URL is the state: each tab is a page. */
const TABS = [
  { href: '/live-hub', label: 'Home', icon: 'space_dashboard' },
  { href: '/live-hub/approvals', label: 'AI Approval', icon: 'task_alt' },
  { href: '/live-hub/recommendations', label: 'AI Recommendation', icon: 'auto_awesome' },
  { href: '/live-hub/dashboards', label: 'Custom Dashboard', icon: 'tune' },
  { href: '/live-hub/workforce', label: 'Your AI Workforce', icon: 'smart_toy' },
] as const;

export function HubTabs() {
  const path = usePathname();
  const at = useHubHref();
  return (
    <header className={s.tabsBar}>
      <div className={s.tabsInner}>
        <nav aria-label="Workspace views" className={s.tabs}>
          {TABS.map((t) => {
            const href = at(t.href);
            const on = t.href === '/live-hub' ? path === href : path === href || path.startsWith(`${href}/`);
            return (
              <TabLink key={t.href} href={href} aria-current={on ? 'page' : undefined} className={`${s.tab} ${on ? s.tabOn : ''}`}>
                <span className={`${s.i} ${s.i16}`} aria-hidden="true">{t.icon}</span>
                <span>{t.label}</span>
              </TabLink>
            );
          })}
        </nav>
        <span className={s.liveSync} title="Every figure here is read from the database when the page loads">
          <span className={s.liveDot} />
          <span>Live Sync</span>
        </span>
      </div>
    </header>
  );
}
