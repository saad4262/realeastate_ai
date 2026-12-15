import { createHmac } from 'node:crypto';
import { IntegrationError } from './accounts';
import type { OAuthAdapter } from './oauth';
import { call, expiresAtFrom, ProviderError, str, type Fetch } from './provider-http';

/**
 * Facebook Login for the agency's own Pages (ADR 0115), read from developers.facebook.com on 2026-12-10:
 * Graph API v27.0; the manual flow's dialog and code exchange; the short-lived user token swapped for a long-lived
 * one (about 60 days); granted permissions from `/me/permissions`. A Page token got with a long-lived user token "does
 * not have an expiration date", so the Pages keep working after this user token lapses — it is only needed to list
 * and add Pages. Facebook has no refresh token: "refresh" swaps the still-valid long-lived token for a fresh one.
 * Every server call carries `appsecret_proof`.
 */

export const META_GRAPH_VERSION = 'v27.0';
export const META_GRAPH = `https://graph.facebook.com/${META_GRAPH_VERSION}`;
export const META_DIALOG = `https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`;

export type MetaClient = { appId: string; appSecret: string };

export function metaClientFromEnv(env: NodeJS.ProcessEnv = process.env): MetaClient | null {
  const appId = env.META_APP_ID?.trim();
  const appSecret = env.META_APP_SECRET?.trim();
  return appId && appSecret ? { appId, appSecret } : null;
}

/** HMAC-SHA256 of the token under the app secret: Graph refuses a stolen token without it when the app requires it. */
export function appSecretProof(token: string, appSecret: string): string {
  return createHmac('sha256', appSecret).update(token).digest('hex');
}

/** A Graph GET/POST/DELETE with the token and its proof as query parameters (the documented form). */
export function graphCall(client: MetaClient, fetchImpl: Fetch, what: string, method: 'GET' | 'POST' | 'DELETE', path: string, token: string, params: Record<string, string> = {}) {
  const q = new URLSearchParams({ ...params, access_token: token, appsecret_proof: appSecretProof(token, client.appSecret) });
  return call(fetchImpl, what, `${META_GRAPH}${path}?${q.toString()}`, { method });
}

/**
 * A Graph POST with its fields in a form body (ADR 0117): a caption can be thousands of characters, too long for a
 * query string. The token and its proof travel in the body too.
 */
export function graphPostForm(client: MetaClient, fetchImpl: Fetch, what: string, path: string, token: string, fields: Record<string, string>) {
  const body = new URLSearchParams({ ...fields, access_token: token, appsecret_proof: appSecretProof(token, client.appSecret) });
  return call(fetchImpl, what, `${META_GRAPH}${path}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
}

export function metaAdapter(client: MetaClient, fetchImpl: Fetch = fetch): OAuthAdapter {
  const tokenCall = (params: Record<string, string>) =>
    call(fetchImpl, 'Facebook sign-in', `${META_GRAPH}/oauth/access_token?${new URLSearchParams({ client_id: client.appId, client_secret: client.appSecret, ...params }).toString()}`, { method: 'GET' });

  const longLived = async (shortLived: string) => {
    const { json } = await tokenCall({ grant_type: 'fb_exchange_token', fb_exchange_token: shortLived });
    const token = str(json?.access_token);
    if (!json || !token) throw new IntegrationError('invalid', 'Facebook sent back something unexpected');
    return { token, expiresAt: expiresAtFrom(json) };
  };

  return {
    kind: 'real',
    authorizeUrl({ state, redirectUri, scopes }) {
      // Facebook's manual flow takes no PKCE; the signed, user-bound state is what ties the return to this person.
      const q = new URLSearchParams({ client_id: client.appId, redirect_uri: redirectUri, state, response_type: 'code', scope: scopes.join(',') });
      return `${META_DIALOG}?${q.toString()}`;
    },
    async exchange({ code, redirectUri }) {
      const fail = (err: unknown): never => {
        throw new IntegrationError('invalid', err instanceof ProviderError ? `Facebook refused the sign-in: ${err.message}` : 'Facebook refused the sign-in');
      };
      const { json } = await tokenCall({ redirect_uri: redirectUri, code }).catch(fail);
      const shortLived = str(json?.access_token);
      if (!shortLived) throw new IntegrationError('invalid', 'Facebook sent back something unexpected');
      const { token, expiresAt } = await longLived(shortLived).catch(fail);
      const [perms, me] = await Promise.all([
        graphCall(client, fetchImpl, 'Facebook', 'GET', '/me/permissions', token),
        graphCall(client, fetchImpl, 'Facebook', 'GET', '/me', token, { fields: 'id,name' }),
      ]).catch(fail);
      const data = Array.isArray(perms.json?.data) ? (perms.json.data as { permission?: unknown; status?: unknown }[]) : [];
      return {
        accessToken: token,
        refreshToken: null,
        expiresAt,
        grantedScopes: data.filter((p) => p.status === 'granted' && typeof p.permission === 'string').map((p) => p.permission as string),
        accountLabel: str(me.json?.name),
        externalAccountId: str(me.json?.id),
      };
    },
    async refresh(token) {
      try {
        const { token: fresh, expiresAt } = await longLived(token);
        return { accessToken: fresh, refreshToken: null, expiresAt };
      } catch (err) {
        // An expired long-lived token cannot be swapped: the person reconnects. Their Pages keep working meanwhile.
        if (err instanceof ProviderError && (err.status === 400 || err.status === 401)) throw new ProviderError('revoked', 'Facebook needs you to sign in again');
        throw err;
      }
    },
    async revoke(token) {
      await graphCall(client, fetchImpl, 'Facebook', 'DELETE', '/me/permissions', token);
    },
  };
}
