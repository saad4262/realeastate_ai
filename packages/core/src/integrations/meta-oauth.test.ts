import { describe, expect, it } from 'vitest';
import { appSecretProof, metaAdapter, metaClientFromEnv } from './meta-oauth';
import { ProviderError, type Fetch } from './provider-http';

/** ADR 0115: Facebook Login for the agency's Pages, against a fake Graph — never the network. */

const client = { appId: 'app-1', appSecret: 'secret-1' };

function fakeGraph(routes: Record<string, (u: URL) => { status?: number; body: unknown }>) {
  const seen: { method: string; url: URL }[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    seen.push({ method: init?.method ?? 'GET', url });
    const route = Object.keys(routes).find((k) => url.pathname.endsWith(k));
    const r = route ? routes[route]!(url) : { status: 404, body: { error: { message: 'no route' } } };
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as Fetch;
  return { fetchImpl, seen };
}

describe('metaAdapter', () => {
  it('asks for the scopes on the v27.0 dialog with the signed state', () => {
    const url = new URL(metaAdapter(client).authorizeUrl({ state: 'st', redirectUri: 'https://agency.example/api/integrations/oauth/return', scopes: ['pages_show_list', 'pages_messaging'], surface: 'agency', codeChallenge: 'cc' }));
    expect(url.origin + url.pathname).toBe('https://www.facebook.com/v27.0/dialog/oauth');
    expect(Object.fromEntries(url.searchParams)).toEqual({ client_id: 'app-1', redirect_uri: 'https://agency.example/api/integrations/oauth/return', state: 'st', response_type: 'code', scope: 'pages_show_list,pages_messaging' });
  });

  it('swaps the code, then for a long-lived token; reads the granted permissions and the name; every Graph call proves the secret', async () => {
    const { fetchImpl, seen } = fakeGraph({
      '/oauth/access_token': (u) => (u.searchParams.get('grant_type') === 'fb_exchange_token' ? { body: { access_token: 'LONG', expires_in: 5183944 } } : { body: { access_token: 'SHORT', expires_in: 3600 } }),
      '/me/permissions': () => ({ body: { data: [{ permission: 'pages_show_list', status: 'granted' }, { permission: 'pages_messaging', status: 'declined' }] } }),
      '/me': () => ({ body: { id: 'fb-user-1', name: 'Agency Owner' } }),
    });
    const got = await metaAdapter(client, fetchImpl).exchange({ code: 'CODE', redirectUri: 'https://r', codeVerifier: 'v' });
    expect(got).toMatchObject({ accessToken: 'LONG', refreshToken: null, grantedScopes: ['pages_show_list'], accountLabel: 'Agency Owner', externalAccountId: 'fb-user-1' });
    expect(got.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 59 * 86_400_000);
    const first = seen[0]!.url.searchParams;
    expect([first.get('code'), first.get('redirect_uri'), first.get('client_secret')]).toEqual(['CODE', 'https://r', 'secret-1']);
    for (const s of seen.filter((x) => x.url.pathname.startsWith('/v27.0/me'))) {
      expect(s.url.searchParams.get('appsecret_proof')).toBe(appSecretProof('LONG', 'secret-1'));
    }
  });

  it('a refused code is the person\'s error; an expired token cannot be refreshed (reconnect)', async () => {
    const refused = fakeGraph({ '/oauth/access_token': () => ({ status: 400, body: { error: { message: 'bad code' } } }) });
    await expect(metaAdapter(client, refused.fetchImpl).exchange({ code: 'x', redirectUri: 'r', codeVerifier: 'v' })).rejects.toThrow(/Facebook refused/);
    const expired = fakeGraph({ '/oauth/access_token': () => ({ status: 400, body: { error: { message: 'expired' } } }) });
    await expect(metaAdapter(client, expired.fetchImpl).refresh('OLD')).rejects.toSatisfy((e) => e instanceof ProviderError && e.kind === 'revoked');
  });

  it('revokes with DELETE /me/permissions; needs both app id and secret', async () => {
    const { fetchImpl, seen } = fakeGraph({ '/me/permissions': () => ({ body: { success: true } }) });
    await metaAdapter(client, fetchImpl).revoke('LONG');
    expect(seen[0]!.method).toBe('DELETE');
    expect(metaClientFromEnv({ META_APP_ID: 'a' } as NodeJS.ProcessEnv)).toBeNull();
    expect(metaClientFromEnv({ META_APP_ID: 'a', META_APP_SECRET: 'b' } as NodeJS.ProcessEnv)).toEqual({ appId: 'a', appSecret: 'b' });
  });
});
