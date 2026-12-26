'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { changedLiveParts, type LivePart } from '@repo/core/mail/live-stamp';
import type { HeaderCounts } from '@/lib/load-actor';
import { setLiveCounts } from './shell/live-counts';

/** Every few seconds while the tab is visible — one small query, no data. */
const EVERY_MS = 5_000;

/**
 * The pages that draw each part (P1-3), on both consoles and an agency's own host alike. A part not listed (`bell`)
 * refreshes every page: a new lead or offer arrives as a notification, and notifications are personal and rare.
 */
const SHOWN_ON: Partial<Record<LivePart, RegExp>> = {
  mail: /^\/(inbox|my-inbox|communication|my-communication|customers|my-contacts|leads|my-leads)(\/|$)/,
  team: /^\/(messages|my-messages)(\/|$)/,
  chats: /^\/(communication|my-communication|social|missed-calls|my-missed-calls|my-phone|customers|my-contacts)(\/|$)/,
};
const pageShows = (part: LivePart, path: string) => SHOWN_ON[part]?.test(path) ?? true;

/**
 * Keeps an open console current (ADR 0035, instant delivery): when an email
 * arrives (the webhook stores it), a colleague writes, or the bell rings, the
 * badges move by themselves, and the page refreshes only when it shows what
 * moved — an owner's Reports is no longer drawn again for every text the agency
 * receives. Never on the first answer.
 *
 * Asked with a plain GET (api/live), never a Server Action: a click while a
 * polled action was in flight made the router empty its cache, so the page
 * just left and every prefetched skeleton had to come back from the server.
 */
export function LiveRefresh() {
  const router = useRouter();
  const path = useRef('');
  path.current = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let busy = false;
    const tick = () => {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      const q = new URLSearchParams();
      if (last.current !== null) q.set('since', last.current);
      void fetch(`/api/live?${q}`, { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<{ stamp: string; counts?: HeaderCounts | null }>) : { stamp: '', counts: null }))
        .then(({ stamp, counts }) => {
          if (stopped || !stamp) return;
          if (counts) setLiveCounts(counts);
          const before = last.current;
          last.current = stamp;
          if (before === null || before === stamp) return;
          if ([...changedLiveParts(before, stamp)].some((part) => pageShows(part, path.current))) router.refresh();
        })
        .catch(() => {})
        .finally(() => {
          busy = false;
        });
    };
    tick();
    const timer = setInterval(tick, EVERY_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [router]);

  return null;
}
