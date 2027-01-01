import { authCallback } from '@repo/auth/callback';
import { ensureAppUser } from '@repo/core/identity';
import { getWebDb } from '../../../lib/db';
import { claimBrowser, cookieVisitorId } from '../../../lib/visitor';

/**
 * Where a magic link lands.
 *
 * The same handler the console uses. `@supabase/ssr` pins PKCE, so the link
 * arrives carrying a one-time `code` that only the server can trade for a
 * session — pointing the email at `/login` would drop it silently. The
 * handler derives its origin from the `host` header rather than
 * `nextUrl.origin`, which is what keeps `web.lvh.me` from redirecting to
 * `localhost`.
 *
 * Signed in by the link, the browser's signed-out chats and activity join the
 * account (ADR 0112). The trade hands back the user, so the `user` row is made
 * here first (an idempotent upsert, as on the account page; apps/web/lib/account.ts).
 */
export const GET = authCallback({
  onSignedIn: async (user) => {
    const visitorId = await cookieVisitorId();
    if (!visitorId) return;
    await ensureAppUser(getWebDb(), { realm: 'web', id: user.id, email: user.email ?? '' });
    await claimBrowser(visitorId, user.id);
  },
});
