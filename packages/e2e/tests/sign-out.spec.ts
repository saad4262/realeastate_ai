// PLATFORM-PLAN 1.22: Sign out leaves this browser signed out even when it holds the session cookie twice — host-only
// (what the sign-in form wrote before ADR 0113; sessions from then still carry it) and under COOKIE_DOMAIN (middleware's
// refresh, and since ADR 0113 the sign-in form too). Next used to emit one deletion.
import { expect, test } from '@playwright/test';
import { env, world } from '../fixture';
import { urls } from '../playwright.config';
import { passwordSession, signIn } from './helpers';

test('Sign out with the session cookie held host-only and under the cookie domain: signed out for real', async ({ page, context }) => {
  const w = world();
  await signIn(page, urls.agent, w.a.agent.email);
  // Both copies, whichever the sign-in wrote: one under the shared domain, one host-only (`url` makes it host-only).
  const ref = new URL(env().url).hostname.split('.')[0]!;
  const value = `base64-${Buffer.from(JSON.stringify(await passwordSession(w.a.agent.email))).toString('base64url')}`;
  const domain = `.${new URL(urls.agent).hostname.split('.').slice(1).join('.')}`;
  await context.addCookies([
    { name: `sb-${ref}-auth-token`, value, domain, path: '/', sameSite: 'Lax' },
    { name: `sb-${ref}-auth-token`, value, url: urls.agent, sameSite: 'Lax' },
  ]);
  expect((await context.cookies()).filter((c) => c.name.startsWith('sb-')).length).toBe(2);

  // 'load', not 'networkidle': the console polls /api/live every 5 s, so a dev server may never go idle.
  await page.goto(`${urls.agent}/assistant`);
  const sidebar = page.locator('#console-sidebar');
  await expect(sidebar).toBeVisible();
  await sidebar.getByRole('button', { name: 'Settings' }).click();
  await sidebar.getByRole('button', { name: /sign out/i }).click();
  await expect(page).toHaveURL(/\/login/);
  expect((await context.cookies()).filter((c) => c.name.startsWith('sb-') && c.value)).toEqual([]);
  await page.goto(`${urls.agent}/assistant`);
  await expect(page).toHaveURL(/\/login/);
});
