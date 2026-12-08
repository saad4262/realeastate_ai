'use client';

import { useEffect } from 'react';

/**
 * The last ping from this tab, kept across mounts. A page and its loading.tsx each render the shell, and every client
 * navigation mounts it again, so without this one page view sent 2–3 pings at once and the low-priority gate
 * (ADR 0098, 2 per process) shed them with 503s. The server records at most once a minute anyway.
 */
let lastPingAt = 0;
const PING_GAP_MS = 50_000;

/**
 * "I am still here" (ADR 0052): once now, then once a minute while the tab is
 * visible. The server writes `last_seen_at` at most once a minute, on the
 * account or, signed out, on the visitor cookie (ADR 0112); the admin console
 * counts someone online for 5 minutes after. Renders nothing.
 */
export function PresencePing() {
  useEffect(() => {
    const ping = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastPingAt < PING_GAP_MS) return;
      lastPingAt = Date.now();
      void fetch('/api/activity', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"kind":"ping"}',
        keepalive: true,
        cache: 'no-store',
      }).catch(() => {
        /* presence is never worth an error */
      });
    };
    ping();
    const timer = setInterval(ping, 60_000);
    document.addEventListener('visibilitychange', ping);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', ping);
    };
  }, []);
  return null;
}
