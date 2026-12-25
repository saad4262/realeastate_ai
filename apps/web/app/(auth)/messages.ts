import { MIN_PASSWORD } from './constants';

/**
 * What the sign-in popup says for each code an action returns (moved from the old /login, /signup, /forgot and /reset
 * pages when the popup became the only place to sign in, 2026-12-25). One map per form: the same code can mean
 * different things on each.
 */
export const LOGIN_ERRORS: Record<string, string> = {
  /**
   * One message for a wrong password and an unknown address, on purpose.
   * Telling them apart lets anybody check which addresses have accounts.
   */
  bad_credentials: 'That email and password do not match an account.',
  unconfirmed: 'Confirm your email first — check your inbox for the link we sent.',
  // From @repo/auth/callback: a stale or already-used link.
  auth_link: 'That link has expired or was already used. Sign in below instead.',
  // Supabase rate-limits its token endpoint per IP; the credentials are fine and waiting is the fix.
  rate_limited: 'Too many attempts. Wait a minute and try again.',
  banned: 'This account has been suspended. Contact us if that seems wrong.',
  // Nothing reached Supabase: DNS, a dropped connection, a timeout.
  unavailable: 'We could not reach the sign-in service. Check your connection and try again.',
  // Unreachable in practice (you cannot fail a sign-in with a weak password); here so it says what it is if it comes.
  weak_password: 'That password was rejected. Reset it and choose a stronger one.',
  failed: 'Something went wrong signing you in. Try again in a moment.',
};

export const SIGNUP_ERRORS: Record<string, string> = {
  no_name: 'Tell us what to call you.',
  bad_email: 'That does not look like an email address.',
  short_password: `Use at least ${MIN_PASSWORD} characters.`,
  weak_password: 'Choose a stronger password.',
  /**
   * A deliberate leak, and the smaller of two evils: signup cannot hide that an address is taken (the account either
   * gets created or it does not). Sign-in is where enumeration matters, and there the answer is uniform.
   */
  already_registered: 'There is already an account with that email. Sign in instead.',
  rate_limited: 'Too many attempts. Wait a minute and try again.',
  unavailable: 'We could not reach the sign-up service. Check your connection and try again.',
  signup_disabled: 'New accounts are not being accepted right now.',
  failed: 'Something went wrong. Try again in a moment.',
};

export const FORGOT_ERRORS: Record<string, string> = {
  bad_email: 'That does not look like an email address.',
  failed: 'That does not look like an email address.',
};

export const RESET_ERRORS: Record<string, string> = {
  short_password: `Use at least ${MIN_PASSWORD} characters.`,
  weak_password: 'Choose a stronger password.',
  rate_limited: 'Too many attempts. Wait a minute and try again.',
  unavailable: 'We could not reach the sign-in service. Check your connection and try again.',
  failed: 'That link may have expired. Ask for a new one and try again.',
};

/** The sentence for `code` on one form; an unknown code reads as that form's `failed`. */
export const errorText = (map: Record<string, string>, code: string | undefined): string | null =>
  code ? (map[code] ?? map.failed ?? null) : null;
