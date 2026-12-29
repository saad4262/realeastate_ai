'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import w from '@/components/team/workspace.module.css';
import { tabsFor, type WorkspaceKind } from './tabs';

/** The workspace's own tab bar; the one the URL is on is lit. Counts ride in the label where the design has them. */
export function WorkspaceTabs({
  kind,
  base,
  counts,
}: {
  kind: WorkspaceKind;
  base: string;
  counts: Partial<Record<string, number>>;
}) {
  const path = usePathname() ?? base;
  const nav = useRef<HTMLElement>(null);
  // The row scrolls sideways when narrower than its tabs; keep the lit one in view.
  useEffect(() => {
    nav.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [path]);
  return (
    <nav ref={nav} className={w.subtabs} aria-label="Workspace">
      {tabsFor(kind).map((t) => {
        const href = t.slug ? `${base}/${t.slug}` : base;
        const on = t.slug ? path === href || path.startsWith(`${href}/`) : path === base;
        const count = counts[t.slug];
        return (
          <Link
            key={t.slug || 'overview'}
            href={href}
            className={`${w.subtab} ${on ? w.subtabOn : ''}`}
            aria-current={on ? 'page' : undefined}
          >
            {t.label}
            {count !== undefined ? ` (${count})` : ''}
          </Link>
        );
      })}
    </nav>
  );
}
