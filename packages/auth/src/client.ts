import { createBrowserClient } from '@supabase/ssr';

function publicEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
  }
  return { url, key };
}

/**
 * The cookie domain the server chose for this host (cookieDomainFor, from COOKIE_DOMAIN), which the console's root
 * layout puts on `<html data-cookie-domain>`. None: a host-only cookie, as before.
 */
function pageCookieDomain(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  return document.documentElement.dataset.cookieDomain || undefined;
}

/**
 * Browser Supabase client (publishable key only).
 *
 * ADR 0113: the session is written under COOKIE_DOMAIN from the very first sign-in, the way middleware writes it on
 * a refresh. Host-only, a member signed in at agency.* and sent on to their agency's own host arrived signed out —
 * the shared cookie only appeared after the first token refresh, up to an hour later.
 */
export function createBrowserSupabaseClient() {
  const { url, key } = publicEnv();
  const domain = pageCookieDomain();
  return domain ? createBrowserClient(url, key, { cookieOptions: { domain, path: '/', sameSite: 'lax' } }) : createBrowserClient(url, key);
}
