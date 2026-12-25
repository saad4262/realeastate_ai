'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { LoginForm, SignupForm } from '../app/(auth)/forms';
import styles from '../app/(auth)/auth.module.css';

/**
 * The sign-in popup (2026-12-25, the user: "a popup the moment something needs an account").
 *
 * Mounted once in the root layout. It opens with no request, so it is there the instant it is asked for:
 * - every same-site link to `/login` or `/signup` (left click, no modifier) opens it instead of the page, so
 *   the many "Sign in to…" links across the site need no change;
 * - code calls `openSignIn()` (the chat's Send, a heart).
 * A server redirect to `/login` (middleware, an account action) still lands on the page, which is the same form.
 *
 * The forms are the pages' own and post to the same actions. An error redirects to the page, which says it, and the
 * popup closes. Success redirects to `next`, where the session cookie is new: the tree mounts again, so the popup is
 * gone and every island (hearts, the chat) reads the session afresh. Checked in a browser on 2026-12-25.
 */

type Mode = 'login' | 'signup';
const AUTH_PAGES = new Set(['/login', '/signup', '/forgot', '/reset']);

let show: ((href: string) => void) | null = null;

/** Open the popup: `href` is a `/login?next=…` or `/signup?next=…` link; without one, sign in and come back here. */
export function openSignIn(href?: string): void {
  const to = href ?? `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  if (show) show(to);
  else window.location.assign(to);
}

export function SignInDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState<{ mode: Mode; next: string } | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    show = (href) => {
      const url = new URL(href, window.location.origin);
      // The actions check `next` again (safeLocalPath); this only picks a sensible default.
      const next = url.searchParams.get('next') || window.location.pathname + window.location.search;
      setAt({ mode: url.pathname === '/signup' ? 'signup' : 'login', next });
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== '_self')) return;
      const url = new URL(a.href);
      if (url.origin !== window.location.origin || (url.pathname !== '/login' && url.pathname !== '/signup')) return;
      // On the sign-in pages themselves, their links are plain navigation.
      if (AUTH_PAGES.has(window.location.pathname)) return;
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

  // Gone somewhere else (an error on /login, Forgot password, a redirect to `next`): the popup's job is over.
  const shownOn = useRef(pathname);
  useEffect(() => {
    if (shownOn.current !== pathname) setAt(null);
    shownOn.current = pathname;
  }, [pathname]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="sign-in-dialog-title"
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
          <p className={styles.eyebrow}>{at.mode === 'login' ? 'Account needed' : 'Free · takes a minute'}</p>
          <h2 id="sign-in-dialog-title" className={styles.title}>
            {at.mode === 'login' ? 'Sign in to continue' : 'Create your free account'}
          </h2>
          <p className={styles.subtitle}>
            Chat with the property guide, save homes and get alerts. You come straight back here.
          </p>
          {at.mode === 'login' ? (
            <LoginForm key="login" next={at.next} />
          ) : (
            <SignupForm key="signup" next={at.next} />
          )}
        </div>
      ) : null}
    </dialog>
  );
}
