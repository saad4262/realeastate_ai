'use client';

import Link from 'next/link';
import { useId, useMemo, useState } from 'react';
import { searchBuyerHelp } from '@repo/core/help/buyer';
import { Icon } from '../icons';

/** The help centre's search box: the articles are in the bundle (about 40), so it answers as you type, with no request. */
export function HelpSearch({ compact = false }: { compact?: boolean }) {
  const [query, setQuery] = useState('');
  const hits = useMemo(() => searchBuyerHelp(query), [query]);
  const list = useId();
  const typed = query.trim().length > 1;

  return (
    <div className="relative w-full">
      <label className={`flex items-center gap-2.5 rounded-xl border border-line bg-card px-4 shadow-sm focus-within:border-ink ${compact ? 'h-10' : 'h-12'}`}>
        <Icon name="search" className="size-4 text-ink-faint" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
          placeholder="Search for articles..."
          aria-label="Search for articles"
          aria-controls={typed ? list : undefined}
          className="h-full w-full bg-transparent text-body-md text-ink outline-none placeholder:text-ink-faint"
        />
      </label>
      {typed ? (
        <div id={list} className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-xl border border-line bg-card text-left shadow-lg">
          {hits.length ? (
            <ul>
              {hits.map((h) => (
                <li key={h.href}>
                  <Link href={h.href} className="block border-b border-line-subtle px-4 py-3 last:border-0 hover:bg-hover" onClick={() => setQuery('')}>
                    <span className="block text-body-md font-semibold text-ink">{h.title}</span>
                    <span className="block text-body-sm text-ink-soft">
                      {h.category} · {h.summary}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-4 text-body-sm text-ink-soft">No articles match “{query.trim()}”. Try other words, or ask the help chat in the corner.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
