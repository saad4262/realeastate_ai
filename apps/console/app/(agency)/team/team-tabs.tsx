'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';

type Counts = { agents: number; staff: number; online: number; users: number; offices: number };

/** ADR 0144: the Stitch workspace's tab bar. A link per tab; the one the URL is under is lit. */
export function TeamTabs({ counts }: { counts: Counts }) {
  const path = usePathname() ?? '/team';
  const nav = useRef<HTMLElement>(null);
  // The row scrolls sideways when narrower than its tabs; keep the lit one in view.
  useEffect(() => {
    nav.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [path]);
  const tabs = [
    { href: '/team', icon: 'dashboard', label: 'Agency Dashboard', on: path === '/team' },
    { href: '/team/agents', icon: 'badge', label: `Agents (${counts.agents})` },
    { href: '/team/staff', icon: 'support_agent', label: `Staff (${counts.staff})` },
    { href: '/team/roles', icon: 'admin_panel_settings', label: 'Roles & Permissions' },
    { href: '/team/teams', icon: 'groups', label: 'Teams & Office' },
    { href: '/team/chat', icon: 'forum', label: `Team Chat (${counts.online} online)` },
    { href: '/team/settings', icon: 'tune', label: 'Agency Settings' },
  ];
  return (
    <nav ref={nav} className={`${f.root} ${w.tabbar}`} aria-label="Agency and team">
      {tabs.map((t) => {
        const on = t.on ?? (path === t.href || path.startsWith(`${t.href}/`));
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`${w.tab} ${on ? w.tabOn : ''}`}
            aria-current={on ? 'page' : undefined}
          >
            <span className={f.glyph} style={{ fontSize: 16 }} aria-hidden>
              {t.icon}
            </span>
            {t.label}
          </Link>
        );
      })}
      <span className={w.tabChip}>
        <span className={w.dot} aria-hidden />
        {counts.offices
          ? `${counts.offices} Office${counts.offices === 1 ? '' : 's'}`
          : 'No office set'}{' '}
        · {counts.users} Users · {counts.online} Online
      </span>
    </nav>
  );
}
