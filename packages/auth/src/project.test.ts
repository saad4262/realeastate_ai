import { afterEach, describe, expect, it, vi } from 'vitest';
import { authCookiePrefix, authProject } from './project';

const MAIN = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://main.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'main-key',
};
const WEB = {
  NEXT_PUBLIC_WEB_SUPABASE_URL: 'https://webref.supabase.co',
  NEXT_PUBLIC_WEB_SUPABASE_PUBLISHABLE_KEY: 'web-key',
};
const set = (vars: Record<string, string | undefined>) => {
  for (const k of ['NEXT_PUBLIC_AUTH_REALM', ...Object.keys(MAIN), ...Object.keys(WEB)])
    vi.stubEnv(k, vars[k] ?? '');
};

describe('authProject (ADR 0151)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('the website signs in against its own project, and its cookies are that project’s', () => {
    set({ ...MAIN, ...WEB, NEXT_PUBLIC_AUTH_REALM: 'web' });
    expect(authProject()).toEqual({ url: WEB.NEXT_PUBLIC_WEB_SUPABASE_URL, key: 'web-key' });
    expect(authCookiePrefix()).toBe('sb-webref-');
  });

  it('the console never uses the website project, even with its variables in the shared env', () => {
    set({ ...MAIN, ...WEB });
    expect(authProject()).toEqual({ url: MAIN.NEXT_PUBLIC_SUPABASE_URL, key: 'main-key' });
    expect(authCookiePrefix()).toBe('sb-main-');
  });

  it('half a web pair falls back to the console project rather than mixing a URL and another project’s key', () => {
    set({
      ...MAIN,
      NEXT_PUBLIC_WEB_SUPABASE_URL: WEB.NEXT_PUBLIC_WEB_SUPABASE_URL,
      NEXT_PUBLIC_AUTH_REALM: 'web',
    });
    expect(authProject()).toEqual({ url: MAIN.NEXT_PUBLIC_SUPABASE_URL, key: 'main-key' });
  });
});
