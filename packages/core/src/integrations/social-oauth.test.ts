import { describe, expect, it } from 'vitest';
import { instagramAdapter } from './instagram-oauth';
import { linkedinAdapter } from './linkedin-oauth';
import { tiktokAdapter, tiktokError } from './tiktok-oauth';
import { fakeFetch } from './fake-fetch';
import { ProviderError } from './provider-http';
import { missingScopes, requiredScopes } from './providers';
import { integrationStartupProblems } from './startup';
import { realAdapterFor } from './oauth';

/** ADR 0117: signing in with LinkedIn and TikTok, against scripted answers — never the network. */

describe('LinkedIn sign-in', () => {
  const client = { clientId: 'li-id', clientSecret: 'li-secret' };

  it('asks for OpenID + w_member_social, space-separated, with the signed state', () => {
    const url = new URL(linkedinAdapter(client).authorizeUrl({ state: 'st', redirectUri: 'https://agency.example/r', scopes: requiredScopes('linkedin'), surface: 'agent', codeChallenge: 'cc' }));
    expect(url.origin + url.pathname).toBe('https://www.linkedin.com/oauth/v2/authorization');
    expect(Object.fromEntries(url.searchParams)).toEqual({ response_type: 'code', client_id: 'li-id', redirect_uri: 'https://agency.example/r', state: 'st', scope: 'openid profile w_member_social' });
  });

  it('exchanges the code (secret in the body), reads who it is, keeps sub as the account id', async () => {
    const { impl, calls } = fakeFetch([
      { status: 200, body: { access_token: 'AT', expires_in: 5184000, scope: 'openid,profile,w_member_social' } },
      { status: 200, body: { sub: '782bbtaQ', name: 'Pat Agent' } },
    ]);
    const got = await linkedinAdapter(client, impl).exchange({ code: 'C', redirectUri: 'https://r', codeVerifier: 'v' });
    expect(got).toMatchObject({ accessToken: 'AT', refreshToken: null, accountLabel: 'Pat Agent', externalAccountId: '782bbtaQ', grantedScopes: ['openid', 'profile', 'w_member_social'] });
    expect(Object.fromEntries(new URLSearchParams(calls[0]!.body))).toEqual({ grant_type: 'authorization_code', code: 'C', redirect_uri: 'https://r', client_id: 'li-id', client_secret: 'li-secret' });
    expect(calls[1]!.headers.authorization).toBe('Bearer AT');
  });

  it('only w_member_social must be granted; the OpenID scopes may go unreported', () => {
    expect(missingScopes('linkedin', ['w_member_social'])).toEqual([]);
    expect(missingScopes('linkedin', ['openid', 'profile'])).toEqual(['w_member_social']);
  });

  it('a dead refresh token means reconnect', async () => {
    const { impl } = fakeFetch([{ status: 400, body: { error: 'invalid_grant' } }]);
    await expect(linkedinAdapter(client, impl).refresh('R')).rejects.toMatchObject({ kind: 'revoked' });
  });
});

describe('TikTok sign-in', () => {
  const client = { clientKey: 'tt-key', clientSecret: 'tt-secret' };

  it('client_key and comma-separated scopes, no PKCE (web)', () => {
    const url = new URL(tiktokAdapter(client).authorizeUrl({ state: 'st', redirectUri: 'https://agency.example/r', scopes: requiredScopes('tiktok'), surface: 'agent', codeChallenge: 'cc' }));
    expect(url.origin + url.pathname).toBe('https://www.tiktok.com/v2/auth/authorize/');
    expect(Object.fromEntries(url.searchParams)).toEqual({ client_key: 'tt-key', response_type: 'code', scope: 'user.info.basic,video.publish', redirect_uri: 'https://agency.example/r', state: 'st' });
  });

  it('exchanges the code; the @username from creator_info names the account; open_id is the id', async () => {
    const { impl, calls } = fakeFetch([
      { status: 200, body: { access_token: 'AT', expires_in: 86400, refresh_token: 'RT', refresh_expires_in: 15552000, open_id: 'open-1', scope: 'user.info.basic,video.publish', token_type: 'Bearer' } },
      { status: 200, body: { data: { creator_username: 'harbour.agent', creator_nickname: 'Harbour' }, error: { code: 'ok' } } },
    ]);
    const got = await tiktokAdapter(client, impl).exchange({ code: 'C', redirectUri: 'https://r', codeVerifier: 'v' });
    expect(got).toMatchObject({ accessToken: 'AT', refreshToken: 'RT', accountLabel: '@harbour.agent', externalAccountId: 'open-1', grantedScopes: ['user.info.basic', 'video.publish'] });
    expect(new URLSearchParams(calls[0]!.body).get('client_key')).toBe('tt-key');
    expect(missingScopes('tiktok', got.grantedScopes)).toEqual([]);
  });

  it('a refusal in a 200 body is a refusal; a refresh returns the ROTATED token', async () => {
    const bad = fakeFetch([{ status: 200, body: { error: 'invalid_grant', error_description: 'x' } }]);
    await expect(tiktokAdapter(client, bad.impl).exchange({ code: 'C', redirectUri: 'r', codeVerifier: 'v' })).rejects.toThrow(/TikTok refused the sign-in/);
    const ok = fakeFetch([{ status: 200, body: { access_token: 'AT2', expires_in: 86400, refresh_token: 'RT2', open_id: 'o' } }]);
    expect(await tiktokAdapter(client, ok.impl).refresh('RT1')).toMatchObject({ accessToken: 'AT2', refreshToken: 'RT2' });
    expect(Object.fromEntries(new URLSearchParams(ok.calls[0]!.body))).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'RT1' });
    const dead = fakeFetch([{ status: 200, body: { error: 'invalid_grant' } }]);
    await expect(tiktokAdapter(client, dead.impl).refresh('RT1')).rejects.toBeInstanceOf(ProviderError);
    expect(tiktokError({ error: { code: 'ok' } })).toBeNull();
  });

  it('revoke posts the token with the app credentials', async () => {
    const { impl, calls } = fakeFetch([{ status: 200 }]);
    await tiktokAdapter(client, impl).revoke('AT');
    expect(calls[0]!.url).toBe('https://open.tiktokapis.com/v2/oauth/revoke/');
    expect(Object.fromEntries(new URLSearchParams(calls[0]!.body))).toEqual({ client_key: 'tt-key', client_secret: 'tt-secret', token: 'AT' });
  });
});

describe('configuration', () => {
  it('a real adapter only with both halves; half a pair refuses to start', () => {
    expect(realAdapterFor('linkedin', { LINKEDIN_CLIENT_ID: 'a', LINKEDIN_CLIENT_SECRET: 'b' } as NodeJS.ProcessEnv)?.kind).toBe('real');
    expect(realAdapterFor('tiktok', { TIKTOK_CLIENT_KEY: 'a' } as NodeJS.ProcessEnv)).toBeNull();
    expect(integrationStartupProblems({ TIKTOK_CLIENT_KEY: 'a' } as NodeJS.ProcessEnv)).toContain('TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET must be set together (only one is).');
    expect(integrationStartupProblems({ LINKEDIN_CLIENT_SECRET: 'a' } as NodeJS.ProcessEnv)).toContain('LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET must be set together (only one is).');
  });
  it('Facebook asks for posting too, and nothing of Instagram (its own login, ADR 0118)', () => {
    expect(requiredScopes('meta_pages')).toContain('pages_manage_posts');
    expect(requiredScopes('meta_pages').filter((s) => s.startsWith('instagram'))).toEqual([]);
    expect(realAdapterFor('instagram', { INSTAGRAM_APP_ID: 'a', INSTAGRAM_APP_SECRET: 'b' } as NodeJS.ProcessEnv)?.kind).toBe('real');
    expect(realAdapterFor('linkedin_org', { LINKEDIN_CLIENT_ID: 'a', LINKEDIN_CLIENT_SECRET: 'b' } as NodeJS.ProcessEnv)).toBeNull();
    expect(integrationStartupProblems({ INSTAGRAM_APP_ID: 'a' } as NodeJS.ProcessEnv)).toContain('INSTAGRAM_APP_ID and INSTAGRAM_APP_SECRET must be set together (only one is).');
  });
});

describe('Instagram sign-in (ADR 0118: Instagram Login, no Facebook Page)', () => {
  const client = { appId: 'ig-id', appSecret: 'ig-secret' };

  it('www.instagram.com/oauth/authorize with comma-separated instagram_business_* scopes', () => {
    const url = new URL(instagramAdapter(client).authorizeUrl({ state: 'st', redirectUri: 'https://agency.example/r', scopes: requiredScopes('instagram'), surface: 'agent', codeChallenge: 'cc' }));
    expect(url.origin + url.pathname).toBe('https://www.instagram.com/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'ig-id',
      redirect_uri: 'https://agency.example/r',
      response_type: 'code',
      scope: 'instagram_business_basic,instagram_business_content_publish,instagram_business_manage_messages,instagram_business_manage_comments',
      state: 'st',
    });
  });

  it('code (without "#_") → one-hour token → 60-day token; user_id is the account; the token renews itself', async () => {
    const { impl, calls } = fakeFetch([
      { status: 200, body: { data: [{ access_token: 'SHORT', user_id: '1789', permissions: 'instagram_business_basic,instagram_business_content_publish,instagram_business_manage_messages,instagram_business_manage_comments' }] } },
      { status: 200, body: { access_token: 'LONG', token_type: 'bearer', expires_in: 5184000 } },
      { status: 200, body: { data: [{ user_id: '1789', username: 'harbour.homes' }] } },
    ]);
    const got = await instagramAdapter(client, impl).exchange({ code: 'CODE#_', redirectUri: 'https://r', codeVerifier: 'v' });
    expect(got).toMatchObject({ accessToken: 'LONG', refreshToken: 'LONG', accountLabel: '@harbour.homes', externalAccountId: '1789' });
    expect(missingScopes('instagram', got.grantedScopes)).toEqual([]);
    expect(calls[0]!.url).toBe('https://api.instagram.com/oauth/access_token');
    expect(Object.fromEntries(new URLSearchParams(calls[0]!.body))).toEqual({ client_id: 'ig-id', client_secret: 'ig-secret', grant_type: 'authorization_code', redirect_uri: 'https://r', code: 'CODE' });
    expect(Object.fromEntries(new URL(calls[1]!.url).searchParams)).toEqual({ grant_type: 'ig_exchange_token', client_secret: 'ig-secret', access_token: 'SHORT' });
    expect(new URL(calls[2]!.url).pathname).toBe('/v27.0/me');

    const r = fakeFetch([{ status: 200, body: { access_token: 'LONG2', expires_in: 5184000 } }]);
    expect(await instagramAdapter(client, r.impl).refresh('LONG')).toMatchObject({ accessToken: 'LONG2', refreshToken: 'LONG2' });
    expect(Object.fromEntries(new URL(r.calls[0]!.url).searchParams)).toEqual({ grant_type: 'ig_refresh_token', access_token: 'LONG' });
    const dead = fakeFetch([{ status: 400, body: { error: { message: 'expired' } } }]);
    await expect(instagramAdapter(client, dead.impl).refresh('LONG')).rejects.toMatchObject({ kind: 'revoked' });
  });

  it('a scope unticked is missing', async () => {
    const { impl } = fakeFetch([
      { status: 200, body: { access_token: 'SHORT', user_id: 1789, permissions: 'instagram_business_basic' } },
      { status: 200, body: { access_token: 'LONG', expires_in: 5184000 } },
      { status: 200, body: { user_id: '1789', username: 'h' } },
    ]);
    const got = await instagramAdapter(client, impl).exchange({ code: 'C', redirectUri: 'https://r', codeVerifier: 'v' });
    expect(missingScopes('instagram', got.grantedScopes)).toContain('instagram_business_content_publish');
  });
});

describe('LinkedIn Company Page sign-in (ADR 0118: its own app, no OpenID)', () => {
  it('asks for the organization scopes on the second app, and never calls userinfo', async () => {
    const env = { LINKEDIN_ORG_CLIENT_ID: 'org-id', LINKEDIN_ORG_CLIENT_SECRET: 'org-secret' } as NodeJS.ProcessEnv;
    const { impl, calls } = fakeFetch([{ status: 200, body: { access_token: 'AT', expires_in: 5184000, refresh_token: 'RT', scope: 'rw_organization_admin,w_organization_social' } }]);
    const adapter = realAdapterFor('linkedin_org', env, impl)!;
    const url = new URL(adapter.authorizeUrl({ state: 'st', redirectUri: 'https://r', scopes: requiredScopes('linkedin_org'), surface: 'agency', codeChallenge: 'cc' }));
    expect(url.searchParams.get('client_id')).toBe('org-id');
    expect(url.searchParams.get('scope')).toBe('rw_organization_admin w_organization_social');
    const got = await adapter.exchange({ code: 'C', redirectUri: 'https://r', codeVerifier: 'v' });
    expect(got).toMatchObject({ accessToken: 'AT', refreshToken: 'RT', externalAccountId: null });
    expect(missingScopes('linkedin_org', got.grantedScopes)).toEqual([]);
    expect(calls).toHaveLength(1);
  });
});
