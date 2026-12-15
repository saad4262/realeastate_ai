import { describe, expect, it } from 'vitest';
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
  it('Facebook asks for posting too', () => {
    expect(requiredScopes('meta_pages')).toEqual(expect.arrayContaining(['pages_manage_posts', 'instagram_content_publish']));
  });
});
