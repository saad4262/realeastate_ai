'use client';

import { useEffect, useRef } from 'react';

/**
 * The workspace's tabs on one line, as drawn: the strip scrolls sideways when it is wider than the page, and the
 * current tab is brought into view on arrival (Next and Back land on tabs that may sit past the edge).
 */
export function TabStrip({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current;
    const on = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !on) return;
    const left = on.getBoundingClientRect().left - nav.getBoundingClientRect().left + nav.scrollLeft;
    if (left < nav.scrollLeft || left + on.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollLeft = left - (nav.clientWidth - on.offsetWidth) / 2;
    }
  }, []);
  return (
    <nav ref={ref} className={className} aria-label="Lead workspace sections">
      {children}
    </nav>
  );
}
