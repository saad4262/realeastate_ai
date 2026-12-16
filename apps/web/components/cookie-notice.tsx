'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

const SEEN = 'lah_cookie_notice';

/**
 * ADR 0112: says once that a cookie remembers this browser's visits and chats. A notice, not a consent wall: the
 * cookie is first-party, holds a random number, and the privacy policy explains it. Dismissed in localStorage, so
 * the notice itself sets no cookie. Hidden until mounted, so a server render and a dismissed browser agree.
 * Under the header, not at the bottom: `/` is the guide (ADR 0110), whose message box is at the bottom.
 */
export function CookieNotice() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      setShow(localStorage.getItem(SEEN) !== '1');
    } catch {
      // Storage refused (some private modes): say nothing rather than nag on every page.
    }
  }, []);

  if (!show) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(SEEN, '1');
    } catch {
      /* nothing to keep it in */
    }
    setShow(false);
  };

  return (
    <section
      aria-label="Cookie notice"
      className="fixed inset-x-4 top-[4.5rem] z-[70] flex flex-wrap items-center gap-3 rounded-lg border border-line bg-card p-4 text-body-sm text-ink shadow-raised sm:left-auto sm:w-96"
    >
      <p className="min-w-0 flex-1">
        We use a cookie to remember this browser, so your searches and chats with the guide are here when you come
        back. If you sign in, they join your account.{' '}
        <Link href="/privacy-policy" className="text-brand underline">
          Privacy policy
        </Link>
      </p>
      <button type="button" onClick={dismiss} className="shrink-0 rounded-full bg-ink px-4 py-2 text-canvas">
        OK
      </button>
    </section>
  );
}
