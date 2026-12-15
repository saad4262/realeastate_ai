import Link from 'next/link';
import type { ReactNode } from 'react';
import { AppShell } from '@repo/ui';
import { CookieNotice } from './cookie-notice';
import { PresencePing } from './presence-ping';
import { SavedToast } from './saved-toast';

/**
 * The public site's chrome.
 *
 * One job: hand AppShell a real `next/link` so the header navigates client
 * side. packages/ui cannot import one itself — it has no `next` dependency,
 * and it is shared with the console — so this is where the two meet.
 *
 * Every page on apps/web goes through here rather than reaching for AppShell
 * directly, because a page that forgets the prop gets a header that silently
 * falls back to full document loads: still correct, three hundred milliseconds
 * slower, and invisible in review.
 */
export function WebShell({
  children,
  wide = false,
  account,
  bare = false,
}: {
  children: ReactNode;
  /** Full-bleed content — the property guide wants the whole width. */
  wide?: boolean;
  /**
   * Whether to draw the account control, and in which state.
   *
   * Left out by a page that cannot tell without reading a cookie. Today that
   * is `/` alone: it is the site's only statically rendered route
   * (`revalidate = 300`) and a `cookies()` call anywhere in its tree makes
   * it dynamic, which is the 33 ms it was measured at. Every other public
   * page is already `force-dynamic` and pays nothing to answer.
   *
   * Passing `{ signedIn: false }` and passing nothing are different things:
   * the first says "nobody is signed in" and offers a way in, the second
   * says "this page did not look". Collapsing them would put a Sign in
   * button in front of somebody who already is.
   */
  account?: { signedIn: boolean };
  /** No header: the page draws its own navigation (the guide's sidebar, 2026-12-14). */
  bare?: boolean;
}) {
  const inner = (
    <>
      {/* Online for the admin console (ADR 0052), signed out too (ADR 0112); not on a page that did not look. */}
      {account ? <PresencePing /> : null}
      {children}
      <CookieNotice />
      {/* Says what a heart did (ADR 0100). Reads no session, so `/` stays static. */}
      <SavedToast />
    </>
  );
  // --shell-accent is what AppShell's web surface sets to the brand; pages styled against it would fall back to green.
  if (bare)
    return (
      <div className="flex min-h-dvh flex-col bg-card" style={{ ['--shell-accent' as string]: 'var(--color-brand)' }}>
        {inner}
      </div>
    );
  return (
    <AppShell surface="web" wide={wide} linkAs={Link} account={account}>
      {inner}
    </AppShell>
  );
}
