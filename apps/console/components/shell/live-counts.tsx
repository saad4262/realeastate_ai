'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { HeaderCounts } from '@/lib/load-actor';

/**
 * The shell's badge numbers (P1-3), shared by the nav and the ticker. Two writers, the latest wins: the server's
 * render (LiveCountsSeed, whenever the shell is drawn again) and LiveRefresh's poll (when the stamp moved). So a new
 * email moves the Inbox badge without the page being drawn again.
 */
let counts: HeaderCounts | null = null;
const listeners = new Set<() => void>();

export function setLiveCounts(next: HeaderCounts): void {
  counts = next;
  listeners.forEach((l) => l());
}

export function useLiveCounts(): HeaderCounts | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => counts,
    () => null,
  );
}

/** The counts the server just drew; a new render brings a new object, so it is written again. */
export function LiveCountsSeed({ counts: drawn }: { counts: HeaderCounts }) {
  useEffect(() => setLiveCounts(drawn), [drawn]);
  return null;
}

/** One number of the ticker: the server's until the store has one. */
export function LiveCount({ name, initial }: { name: keyof HeaderCounts; initial: number }) {
  return <>{useLiveCounts()?.[name] ?? initial}</>;
}
