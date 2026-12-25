'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AUTH_TITLE_ID, AuthPanel, type AuthMode } from '../app/(auth)/forms';
import styles from '../app/(auth)/auth.module.css';

/**
 * The sign-in popup, and since 2026-12-25 the only place anyone signs in, signs up, asks for a reset link or sets a
 * new password (the user: "keep the popup, it is universal; remove the old pages"). Errors and "check your email"
 * are shown inside it.
 *
 * Mounted once in the root layout. It opens with no request:
 * - every same-site link to `/login`, `/signup`, `/forgot` or `/reset` (left click, no modifier) opens it instead;
 * - code calls `openSignIn()` (the chat's Send, a heart);
 * - a page loaded with `?auth=<mode>` opens it. The old pages are only redirects to `/?auth=…` now, so a server
 *   redirect (middleware, an account action), an emailed link (`/auth/callback` → `/reset`) or a bookmark lands here.
 *
 * Success redirects to `next` with the new session cookie; a new path closes the popup.
 */

const MODES: Record<string, AuthMode> = { '/login': 'login', '/signup': 'signup', '/forgot': 'forgot', '/reset': 'reset' };
const isMode = (v: string | null): v is AuthMode => v === 'login' || v === 'signup' || v === 'forgot' || v === 'reset';

type At = { mode: AuthMode; next: string; error?: string };

let show: ((href: string) => void) | null = null;

/** Open the popup: `href` is a `/login?next=…` (or `/signup`, `/forgot`, `/reset`) link; without one, sign in and come back here. */
export function openSignIn(href?: string): void {
  const to = href ?? `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  if (show) show(to);
  else window.location.assign(to);
}

export function SignInDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState<At | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    const here = () => window.location.pathname + window.location.search;
    show = (href) => {
      const url = new URL(href, window.location.origin);
      // The actions check `next` again (safeLocalPath); this only picks a sensible default.
      setAt({ mode: MODES[url.pathname] ?? 'login', next: url.searchParams.get('next') || here() });
    };

    // Sent here by an old page's redirect: open, then take the popup's own query back off the address.
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('auth');
    if (isMode(mode)) {
      setAt({ mode, next: params.get('next') || '/', error: params.get('error') ?? undefined });
      for (const k of ['auth', 'next', 'error', 'reason', 'email']) params.delete(k);
      const q = params.toString();
      window.history.replaceState(window.history.state, '', window.location.pathname + (q ? `?${q}` : '') + window.location.hash);
    }

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self')) return;
      const url = new URL(a.href);
      if (url.origin !== window.location.origin || !MODES[url.pathname]) return;
      e.preventDefault(); // Next's <Link> skips a click already prevented.
      show?.(a.href);
    };
    document.addEventListener('click', onClick, true);
    return () => {
      show = null;
      document.removeEventListener('click', onClick, true);
    };
  }, []);

  useEffect(() => {
    const d = ref.current;
    if (at && d && !d.open) d.showModal();
    if (!at && d?.open) d.close();
  }, [at]);

  // Gone somewhere else (a redirect to `next` after signing in): the popup's job is over.
  const shownOn = useRef(pathname);
  useEffect(() => {
    if (shownOn.current !== pathname) setAt(null);
    shownOn.current = pathname;
  }, [pathname]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={AUTH_TITLE_ID}
      // Esc and the × close it; no backdrop click, which the a11y lint refuses on a <dialog>.
      onClose={() => setAt(null)}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(27rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border-0 bg-transparent p-0 backdrop:bg-black/50"
    >
      {at ? (
        <div className={`${styles.card} relative`}>
          <button
            type="button"
            onClick={() => setAt(null)}
            aria-label="Close"
            className="absolute right-3 top-3 grid size-9 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-xl text-ink-soft hover:bg-sunken"
          >
            ×
          </button>
          <AuthPanel
            key={at.mode}
            mode={at.mode}
            next={at.next}
            error={at.error}
            go={(mode) => setAt((was) => (was ? { mode, next: was.next } : was))}
          />
        </div>
      ) : null}
    </dialog>
  );
}
