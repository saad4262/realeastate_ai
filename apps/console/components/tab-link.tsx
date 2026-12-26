'use client';

import Link, { useLinkStatus } from 'next/link';
import type { ComponentProps } from 'react';
import styles from './tab-link.module.css';

/**
 * A tab or filter that is a link (the URL is the state), with a ring while its page is on the way (P1-4).
 *
 * A tab's page is the same route with another `?tab=`: nothing changes on screen until the server answers, which
 * reads as "my click did nothing" and gets clicked again. The nav already did this (NavPending); this is the same
 * useLinkStatus, scoped to the Link it renders in, so only the clicked tab shows it.
 */
export function TabLink({ children, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link {...props}>
      {children}
      <Pending />
    </Link>
  );
}

function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span className={styles.spinner} role="status" aria-label="Loading" /> : null;
}
