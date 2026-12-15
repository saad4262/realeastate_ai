import { IntegrationError } from './accounts';
import type { OAuthAdapter } from './oauth';
import { call, expiresAtFrom, ProviderError, scopeList, str, type Fetch } from './provider-http';
import { requiredScopes } from './providers';

/**
 * Instagram API with Instagram Login (ADR 0118), read from developers.facebook.com on 2026-12-15:
 * - authorize at www.instagram.com/oauth/authorize (comma-separated scopes, `state` echoed back);
 * - the code (valid one hour, once) is swapped at api.instagram.com/oauth/access_token (form POST) for a one-hour token
 *   and the account's `user_id`, then for a 60-day token at graph.instagram.com/access_token (ig_exchange_token);
 * - that token is renewed with itself (graph.instagram.com/refresh_access_token, ig_refresh_token) once it is a day
 *   old, for another 60 days — so it is kept as this account's "refresh token" too;
 * - API calls go to graph.instagram.com with the token; `user_id` from /me is the IG_ID for /media and the id in
 *   webhooks. No revoke endpoint is documented: disconnect deletes our copy.
 * The Instagram App ID and secret are the Instagram product's own, not META_APP_ID/SECRET.
 */

export const INSTAGRAM_GRAPH_VERSION = 'v27.0';
export const INSTAGRAM_GRAPH = `https://graph.instagram.com/${INSTAGRAM_GRAPH_VERSION}`;
const AUTHORIZE_URL = 'https://www.instagram.com/oauth/authorize';
const CODE_URL = 'https://api.instagram.com/oauth/access_token';

export type InstagramClient = { appId: string; appSecret: string };

export function instagramClientFromEnv(env: NodeJS.ProcessEnv = process.env): InstagramClient | null {
  const appId = env.INSTAGRAM_APP_ID?.trim();
  const appSecret = env.INSTAGRAM_APP_SECRET?.trim();
  return appId && appSecret ? { appId, appSecret } : null;
}

/** A graph.instagram.com call with the token as a query parameter (the documented form). */
export function igCall(fetchImpl: Fetch, what: string, method: 'GET' | 'POST' | 'DELETE', path: string, token: string, params: Record<string, string> = {}) {
  const q = new URLSearchParams({ ...params, access_token: token });
  return call(fetchImpl, what, `${INSTAGRAM_GRAPH}${path}?${q.toString()}`, { method });
}

/** A graph.instagram.com POST with its fields in a form body: a caption can be too long for a query string. */
export function igPostForm(fetchImpl: Fetch, what: string, path: string, token: string, fields: Record<string, string>) {
  return call(fetchImpl, what, `${INSTAGRAM_GRAPH}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...fields, access_token: token }),
  });
}

/** The docs show the answer both bare and wrapped in `data: [ … ]`; either gives the first object. */
export function firstOf(json: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!json) return null;
  const d = json.data;
  if (Array.isArray(d)) return d[0] && typeof d[0] === 'object' ? (d[0] as Record<string, unknown>) : null;
  return json;
}

const idOf = (v: unknown) => (typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : null);

export function instagramAdapter(client: InstagramClient, fetchImpl: Fetch = fetch): OAuthAdapter {
  const renew = async (token: string) => {
    const { json } = await call(fetchImpl, 'Instagram sign-in', `https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: token })}`, { method: 'GET' });
    const fresh = str(json?.access_token);
    if (!json || !fresh) throw new ProviderError('failed', 'Instagram sent back something unexpected');
    return { accessToken: fresh, refreshToken: fresh, expiresAt: expiresAtFrom(json) };
  };

  return {
    kind: 'real',
    authorizeUrl({ state, redirectUri, scopes }) {
      const q = new URLSearchParams({ client_id: client.appId, redirect_uri: redirectUri, response_type: 'code', scope: scopes.join(','), state });
      return `${AUTHORIZE_URL}?${q.toString()}`;
    },
    async exchange({ code, redirectUri }) {
      const fail = (err: unknown): never => {
        throw new IntegrationError('invalid', err instanceof ProviderError ? `Instagram refused the sign-in: ${err.message}` : 'Instagram refused the sign-in');
      };
      // The docs say the code may end in "#_", which is not part of it.
      const body = new URLSearchParams({ client_id: client.appId, client_secret: client.appSecret, grant_type: 'authorization_code', redirect_uri: redirectUri, code: code.replace(/#_$/, '') });
      const short = firstOf((await call(fetchImpl, 'Instagram sign-in', CODE_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body }).catch(fail)).json);
      const shortToken = str(short?.access_token);
      if (!short || !shortToken) throw new IntegrationError('invalid', 'Instagram sent back something unexpected');
      const long = await call(fetchImpl, 'Instagram sign-in', `https://graph.instagram.com/access_token?${new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: client.appSecret, access_token: shortToken })}`, { method: 'GET' }).catch(fail);
      const token = str(long.json?.access_token);
      if (!long.json || !token) throw new IntegrationError('invalid', 'Instagram sent back something unexpected');
      const me = firstOf((await igCall(fetchImpl, 'Instagram', 'GET', '/me', token, { fields: 'user_id,username' }).catch(fail)).json);
      const igId = idOf(me?.user_id) ?? idOf(short.user_id);
      if (!igId) throw new IntegrationError('invalid', 'Instagram did not say which account signed in');
      const username = str(me?.username);
      return {
        accessToken: token,
        // shortcut: Instagram renews a token with itself, so the same token is the "refresh token"; if Meta ever
        // returns a real one, use it here.
        refreshToken: token,
        expiresAt: expiresAtFrom(long.json),
        // The code exchange lists what was granted; were it ever absent, the consent screen had no per-scope choice.
        grantedScopes: short.permissions === undefined ? requiredScopes('instagram') : scopeList(short.permissions),
        accountLabel: username ? `@${username}` : null,
        externalAccountId: igId,
      };
    },
    async refresh(token) {
      try {
        return await renew(token);
      } catch (err) {
        // An expired token cannot be renewed: the person reconnects.
        if (err instanceof ProviderError && (err.status === 400 || err.status === 401)) throw new ProviderError('revoked', 'Instagram needs you to sign in again');
        throw err;
      }
    },
    async revoke() {
      // No documented revoke endpoint for Instagram Login (checked 2026-12-15): our copy is deleted by the caller.
    },
  };
}
