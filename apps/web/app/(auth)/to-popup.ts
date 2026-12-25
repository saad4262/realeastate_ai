import { redirect } from 'next/navigation';
import type { AuthMode } from './forms';

/**
 * The old /login, /signup, /forgot and /reset pages (2026-12-25: the popup is the only sign-in). They stay as
 * addresses, because middleware, account actions, the email callback and old bookmarks still send people to them,
 * and each now opens the popup over the home page. `next` and `error` ride along; the actions check `next` again.
 */
export async function toPopup(mode: AuthMode, searchParams: Promise<Record<string, string | string[] | undefined>>): Promise<never> {
  const from = await searchParams;
  const to = new URLSearchParams({ auth: mode });
  for (const key of ['next', 'error'] as const) {
    const value = from[key];
    if (typeof value === 'string' && value) to.set(key, value);
  }
  redirect(`/?${to}`);
}

/** No index, no follow: an address that only redirects. */
export const POPUP_METADATA = { robots: { index: false, follow: false } };
