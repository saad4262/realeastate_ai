import { IntegrationError } from './accounts';
import type { OAuthAdapter } from './oauth';
import { call, expiresAtFrom, form, ProviderError, scopeList, str, type Fetch } from './provider-http';

/**
 * TikTok Login Kit for web (ADR 0117), read from developers.tiktok.com on 2026-12-15: authorize at
 * www.tiktok.com/v2/auth/authorize/ with `client_key` (not client_id) and comma-separated scopes; the token endpoint
 * open.tiktokapis.com/v2/oauth/token/ (form-encoded, `client_key` + `client_secret`); access tokens are short (the
 * docs say 2 hours in one place, 86400 s in a sample — `expires_in` is what is stored) and refresh tokens last 180 days
 * and ROTATE (the old one stops at once; tokens.ts stores the new one as a compare-and-swap). PKCE is documented for
 * mobile and desktop only, so the web flow sends none. Revoke: /v2/oauth/revoke/.
 */

export const TIKTOK_AUTHORIZE_URL = 'https://www.tiktok.com/v2/auth/authorize/';
export const TIKTOK_API = 'https://open.tiktokapis.com/v2';
export const TIKTOK_TOKEN_URL = `${TIKTOK_API}/oauth/token/`;
export const TIKTOK_REVOKE_URL = `${TIKTOK_API}/oauth/revoke/`;

export type TikTokClient = { clientKey: string; clientSecret: string };

export function tiktokClientFromEnv(env: NodeJS.ProcessEnv = process.env): TikTokClient | null {
  const clientKey = env.TIKTOK_CLIENT_KEY?.trim();
  const clientSecret = env.TIKTOK_CLIENT_SECRET?.trim();
  return clientKey && clientSecret ? { clientKey, clientSecret } : null;
}

/** TikTok answers some refusals with HTTP 200 and an error in the body: `error.code` other than "ok", or `error` as a word. */
export function tiktokError(json: Record<string, unknown> | null): string | null {
  const e = json?.error;
  if (typeof e === 'string' && e) return e.slice(0, 60);
  if (e && typeof e === 'object') {
    const code = (e as { code?: unknown }).code;
    if (typeof code === 'string' && code && code !== 'ok') return code.slice(0, 60);
  }
  return null;
}

export function tiktokAdapter(client: TikTokClient, fetchImpl: Fetch = fetch): OAuthAdapter {
  const tokenCall = async (body: Record<string, string>) => {
    const r = await call(fetchImpl, 'TikTok sign-in', TIKTOK_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form({ ...body, client_key: client.clientKey, client_secret: client.clientSecret }),
    });
    const word = tiktokError(r.json);
    if (word || !str(r.json?.access_token)) throw new ProviderError('failed', `TikTok sign-in answered ${word ?? 'without a token'}`, 400);
    return r.json!;
  };

  return {
    kind: 'real',
    authorizeUrl({ state, redirectUri, scopes }) {
      const q = new URLSearchParams({ client_key: client.clientKey, response_type: 'code', scope: scopes.join(','), redirect_uri: redirectUri, state });
      return `${TIKTOK_AUTHORIZE_URL}?${q.toString()}`;
    },
    async exchange({ code, redirectUri }) {
      const json = await tokenCall({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }).catch((err: unknown) => {
        throw new IntegrationError('invalid', err instanceof ProviderError ? `TikTok refused the sign-in: ${err.message}` : 'TikTok refused the sign-in');
      });
      const accessToken = str(json.access_token)!;
      // The account's name for the card: creator_info (video.publish) gives the @username. Not worth failing a connect over.
      let label: string | null = null;
      try {
        const info = await call(fetchImpl, 'TikTok', `${TIKTOK_API}/post/publish/creator_info/query/`, { method: 'POST', headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json; charset=UTF-8' } });
        const d = info.json?.data as { creator_username?: unknown; creator_nickname?: unknown } | undefined;
        label = typeof d?.creator_username === 'string' ? `@${d.creator_username}` : str(d?.creator_nickname);
      } catch {
        label = null;
      }
      return {
        accessToken,
        refreshToken: str(json.refresh_token),
        expiresAt: expiresAtFrom(json),
        grantedScopes: scopeList(json.scope),
        accountLabel: label,
        externalAccountId: str(json.open_id),
      };
    },
    async refresh(refreshToken) {
      try {
        const json = await tokenCall({ grant_type: 'refresh_token', refresh_token: refreshToken });
        return { accessToken: str(json.access_token)!, refreshToken: str(json.refresh_token), expiresAt: expiresAtFrom(json) };
      } catch (err) {
        if (err instanceof ProviderError && (err.status === 400 || err.status === 401)) throw new ProviderError('revoked', 'TikTok needs you to sign in again');
        throw err;
      }
    },
    async revoke(token) {
      await call(fetchImpl, 'TikTok', TIKTOK_REVOKE_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: form({ client_key: client.clientKey, client_secret: client.clientSecret, token }),
      });
    },
  };
}
