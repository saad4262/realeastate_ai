'use client';

import { useEffect } from 'react';

/** Visible time on a listing worth reporting (ADR 0114): a glance is not interest, and the server caps at 30 minutes. */
const MIN_SECONDS = 5;
const MAX_SECONDS = 1800;

/**
 * How long this listing was on screen AND visible, sent once as the visitor leaves it — the first of the tab going
 * hidden or the page being left (mobile browsers may never fire the latter). `sendBeacon` survives the unload.
 * Renders nothing; never blocks the page.
 */
export function DwellBeacon({ listingId }: { listingId: string }) {
  useEffect(() => {
    let visibleMs = 0;
    let since = document.visibilityState === 'visible' ? performance.now() : null;
    let sent = false;
    const send = () => {
      if (sent) return;
      if (since !== null) visibleMs += performance.now() - since;
      since = null;
      const seconds = Math.min(Math.round(visibleMs / 1000), MAX_SECONDS);
      if (seconds < MIN_SECONDS) return;
      sent = true;
      const json = JSON.stringify({ kind: 'listing_dwell', listingId, seconds });
      // text/plain: a CORS-safelisted type, which every browser's sendBeacon accepts (a JSON Blob is refused by some);
      // the route parses the body as JSON whatever it is labelled.
      let queued = false;
      try {
        queued = navigator.sendBeacon?.('/api/activity', new Blob([json], { type: 'text/plain;charset=UTF-8' })) ?? false;
      } catch {
        queued = false;
      }
      if (!queued) void fetch('/api/activity', { method: 'POST', body: json, keepalive: true, headers: { 'content-type': 'application/json' } }).catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') send();
      else if (!sent && since === null) since = performance.now();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', send);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', send);
      send(); // a client-side navigation away from the listing
    };
  }, [listingId]);
  return null;
}
