import { IntegrationError } from './accounts';
import type { OAuthAdapter } from './oauth';
import { call, expiresAtFrom, form, ProviderError, scopeList, str, type Fetch } from './provider-http';

/**
 * Sign in with LinkedIn (ADR 0117), read from learn.microsoft.com on 2026-12-15: the 3-legged authorization code flow
 * (authorize at /oauth/v2/authorization, token at /oauth/v2/accessToken, form-encoded, client secret in the body),
 * OpenID Connect for who the member is (`/v2/userinfo`: `sub`, `name`), and "Share on LinkedIn" (`w_member_social`).
 * Access tokens last 60 days. Programmatic refresh tokens are "available for a limited set of partners": when one
 * comes back it is kept and used; otherwise the person reconnects when the card says "Expired — reconnect".
 * No revoke endpoint is documented: disconnect deletes our copy, and the person removes the app in LinkedIn.
 */

export const LINKEDIN_AUTHORIZE_URL = 'https://www.linkedin.com/oauth/v2/authorization';
export const LINKEDIN_TOKEN_URL = 'https://www.linkedin.com/oauth/v2/accessToken';
export const LINKEDIN_USERINFO_URL = 'https://api.linkedin.com/v2/userinfo';

export type LinkedInClient = { clientId: string; clientSecret: string };

export function linkedinClientFromEnv(env: NodeJS.ProcessEnv = process.env): LinkedInClient | null {
  const clientId = env.LINKEDIN_CLIENT_ID?.trim();
  const clientSecret = env.LINKEDIN_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/**
 * ADR 0118: the Company Page app (Community Management API, which must be the only product on its app — so no OpenID
 * Connect there). Its own client id and secret.
 */
export function linkedinOrgClientFromEnv(env: NodeJS.ProcessEnv = process.env): LinkedInClient | null {
  const clientId = env.LINKEDIN_ORG_CLIENT_ID?.trim();
  const clientSecret = env.LINKEDIN_ORG_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/**
 * `member: false` is the Company Page app: no OpenID, so no "who signed in" — the Pages chosen afterwards carry the
 * ids that posts go out under (`urn:li:organization:{id}`).
 */
export function linkedinAdapter(client: LinkedInClient, fetchImpl: Fetch = fetch, opts: { member?: boolean } = {}): OAuthAdapter {
  const member = opts.member ?? true;
  const tokenCall = (body: Record<string, string>) =>
    call(fetchImpl, 'LinkedIn sign-in', LINKEDIN_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form({ ...body, client_id: client.clientId, client_secret: client.clientSecret }),
    });

  return {
    kind: 'real',
    authorizeUrl({ state, redirectUri, scopes }) {
      const q = new URLSearchParams({ response_type: 'code', client_id: client.clientId, redirect_uri: redirectUri, state, scope: scopes.join(' ') });
      return `${LINKEDIN_AUTHORIZE_URL}?${q.toString()}`;
    },
    async exchange({ code, redirectUri }) {
      const fail = (err: unknown): never => {
        throw new IntegrationError('invalid', err instanceof ProviderError ? `LinkedIn refused the sign-in: ${err.message}` : 'LinkedIn refused the sign-in');
      };
      const { json } = await tokenCall({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }).catch(fail);
      const accessToken = str(json?.access_token);
      if (!json || !accessToken) throw new IntegrationError('invalid', 'LinkedIn sent back something unexpected');
      if (!member) {
        return { accessToken, refreshToken: str(json.refresh_token), expiresAt: expiresAtFrom(json), grantedScopes: scopeList(json.scope), accountLabel: null, externalAccountId: null };
      }
      const me = await call(fetchImpl, 'LinkedIn', LINKEDIN_USERINFO_URL, { method: 'GET', headers: { authorization: `Bearer ${accessToken}` } }).catch(fail);
      const sub = str(me.json?.sub);
      if (!sub) throw new IntegrationError('invalid', 'LinkedIn did not say who signed in');
      return {
        accessToken,
        refreshToken: str(json.refresh_token),
        expiresAt: expiresAtFrom(json),
        // LinkedIn lists what was granted comma-separated.
        grantedScopes: scopeList(json.scope),
        accountLabel: str(me.json?.name),
        // The member's id for `urn:li:person:{id}` (shortcut: the docs call `sub` the "user identifier" without
        // naming the URN; confirm with the first live post — TEST-PLAN SP3).
        externalAccountId: sub,
      };
    },
    async refresh(refreshToken) {
      try {
        const { json } = await tokenCall({ grant_type: 'refresh_token', refresh_token: refreshToken });
        const accessToken = str(json?.access_token);
        if (!json || !accessToken) throw new ProviderError('failed', 'LinkedIn sent back something unexpected');
        return { accessToken, refreshToken: str(json.refresh_token), expiresAt: expiresAtFrom(json) };
      } catch (err) {
        if (err instanceof ProviderError && (err.status === 400 || err.status === 401)) throw new ProviderError('revoked', 'LinkedIn needs you to sign in again');
        throw err;
      }
    },
    async revoke() {
      // No documented revoke endpoint (checked 2026-12-15): our copy is deleted by the caller either way.
    },
  };
}
