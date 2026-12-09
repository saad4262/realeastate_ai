'use client';

import { useEffect } from 'react';
import { firstTouchFrom } from '@repo/core/activity/first-touch';

export type ActivityBeaconProps =
  | { kind: 'search'; query: Record<string, unknown> }
  | { kind: 'listing_view'; listingId: string }
  | { kind: 'property_view'; propertyId: string }
  | { kind: 'suburb_view'; suburb: string; state?: string };

/**
 * Tells the server what this page was — a search, a listing or an address opened, a suburb's market — once it has
 * rendered (ADR 0051, 0114). Off the page's own path: the page never waits for it, and a failure is ignored.
 * `keepalive` lets it finish if the visitor clicks away at once. Renders nothing.
 *
 * ADR 0114: an ad's utm words in this page's URL ride along as `touch`; the server keeps the first one per browser.
 */
export function ActivityBeacon(props: ActivityBeaconProps) {
  const key = JSON.stringify(props);
  useEffect(() => {
    const touch = firstTouchFrom(new URL(window.location.href), document.referrer || null);
    void fetch('/api/activity', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: touch ? JSON.stringify({ ...(JSON.parse(key) as object), touch }) : key,
      keepalive: true,
      cache: 'no-store',
    }).catch(() => {
      /* counting a visit is never worth an error */
    });
  }, [key]);
  return null;
}
