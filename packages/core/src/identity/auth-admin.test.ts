import { describe, expect, it } from 'vitest';
import { authAdminProject, webEmailConfirmed } from './auth-admin';

const MAIN = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://main.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'main-service',
};
const WEB = {
  NEXT_PUBLIC_WEB_SUPABASE_URL: 'https://web.supabase.co',
  NEXT_PUBLIC_WEB_SUPABASE_PUBLISHABLE_KEY: 'web-pub',
  WEB_SUPABASE_SERVICE_ROLE_KEY: 'web-service',
};

describe('authAdminProject (ADR 0151)', () => {
  it('a website account is deleted in the website project; a console account in the console one', () => {
    const env = { ...MAIN, ...WEB } as NodeJS.ProcessEnv;
    expect(authAdminProject('web', env)).toEqual({
      url: WEB.NEXT_PUBLIC_WEB_SUPABASE_URL,
      key: 'web-service',
    });
    expect(authAdminProject('console', env)).toEqual({
      url: MAIN.NEXT_PUBLIC_SUPABASE_URL,
      key: 'main-service',
    });
  });

  it('before the website has its own project, both realms are the console project', () => {
    expect(authAdminProject('web', MAIN as NodeJS.ProcessEnv)).toEqual({
      url: MAIN.NEXT_PUBLIC_SUPABASE_URL,
      key: 'main-service',
    });
  });

  it('web set up without its service key: no admin, and an email check says no rather than yes', async () => {
    const env = { ...MAIN, ...WEB, WEB_SUPABASE_SERVICE_ROLE_KEY: '' } as NodeJS.ProcessEnv;
    expect(authAdminProject('web', env)).toBeNull();
    expect(await webEmailConfirmed('00000000-0000-0000-0000-000000000000', env)).toBe(false);
    expect(
      await webEmailConfirmed('00000000-0000-0000-0000-000000000000', MAIN as NodeJS.ProcessEnv),
    ).toBeNull();
  });
});
