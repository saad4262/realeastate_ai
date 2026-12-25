import type { Metadata } from 'next';
import Link from 'next/link';
import { LoginForm } from '../forms';
import styles from '../auth.module.css';

export const metadata: Metadata = {
  title: 'Sign in — Property Platform',
  // Nothing here for a crawler, and an indexed auth page is a phishing
  // template somebody else gets to borrow.
  robots: { index: false, follow: false },
};

const ERRORS: Record<string, string> = {
  /**
   * One message for a wrong password and an unknown address, on purpose.
   * Telling them apart lets anybody check which addresses have accounts.
   */
  bad_credentials: 'That email and password do not match an account.',
  unconfirmed: 'Confirm your email first — check your inbox for the link we sent.',
  // From @repo/auth/callback: a stale or already-used link.
  auth_link: 'That link has expired or was already used. Sign in below instead.',
  /**
   * Supabase rate-limits its token endpoint per IP. Worth its own sentence:
   * every other message here is about the account, and this one is not —
   * the credentials are fine and waiting actually is the fix.
   */
  rate_limited: 'Too many attempts. Wait a minute and try again.',
  banned: 'This account has been suspended. Contact us if that seems wrong.',
  /**
   * Nothing reached Supabase — DNS, a dropped connection, a timeout. It
   * looked identical to `failed` until `classify` learned to tell them
   * apart, which is the whole reason this entry exists.
   */
  unavailable: 'We could not reach the sign-in service. Check your connection and try again.',
  /**
   * Unreachable on this page in practice — you cannot fail a sign-in with a
   * weak password. Here so that if it ever does arrive, it says what it is
   * instead of falling through to the sentence below.
   */
  weak_password: 'That password was rejected. Reset it and choose a stronger one.',
  failed: 'Something went wrong signing you in. Try again in a moment.',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; email?: string }>;
}) {
  const params = await searchParams;
  const next =
    params.next && params.next.startsWith('/') && !params.next.startsWith('//')
      ? params.next
      : '/';
  const error = params.error ? (ERRORS[params.error] ?? ERRORS.failed) : null;

  return (
    <div className={styles.card}>
      <p className={styles.eyebrow}>Welcome back</p>
      <h1 className={styles.title}>Sign in</h1>
      <p className={styles.subtitle}>
        Your saved searches, your alerts and everything you have asked the guide.
      </p>

      {error ? (
        <p role="alert" className={styles.alert}>
          <span aria-hidden>!</span>
          <span>{error}</span>
        </p>
      ) : null}

      <LoginForm next={next} email={params.email} />

      <p className={styles.below}>
        <Link href="/search" className={styles.link}>
          Keep browsing without an account
        </Link>
      </p>
    </div>
  );
}
