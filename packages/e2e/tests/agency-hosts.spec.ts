// ADR 0113: an agency's own host. Runs only with E2E_AGENCY_HOST_BASE (the console's AGENCY_HOST_BASE, e.g.
// http://lvh.me:3013), on a console started with it; agents./agency. of that same server via E2E_AGENT / E2E_AGENCY.
import { expect, test } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { passwordSession, signIn, useSession } from './helpers';

const base = process.env.E2E_AGENCY_HOST_BASE;
const hostOf = (slug: string) => base!.replace('://', `://${slug}.`);

test.describe('Agency hosts (ADR 0113)', () => {
  test.skip(!base, 'E2E_AGENCY_HOST_BASE is not set');
  let slugA = '';
  let slugB = '';
  const setReady = async (agencyId: string, ready: boolean) => {
    const sql = sqlClient();
    try {
      await sql`update agency set host_ready_at = ${ready ? sql`now()` : null} where id = ${agencyId}`;
    } finally {
      await sql.end();
    }
  };

  test.beforeAll(async () => {
    const w = world();
    const sql = sqlClient();
    try {
      const rows = await sql`select id, slug from agency where id in (${w.a.agencyId}, ${w.b.agencyId})`;
      slugA = rows.find((r) => r.id === w.a.agencyId)!.slug as string;
      slugB = rows.find((r) => r.id === w.b.agencyId)!.slug as string;
    } finally {
      await sql.end();
    }
  });
  test.afterAll(async () => {
    const w = world();
    await setReady(w.a.agencyId, false);
  });

  test('the door names its agency; an unknown host is not a sign-in page; nobody registers here', async ({ page }) => {
    await page.goto(`${hostOf(slugA)}/login`);
    await expect(page.getByRole('heading', { name: /Sign in to E2E a/ })).toBeVisible();
    await expect(page.getByText('Register an Agency')).toHaveCount(0);
    const unknown = await page.goto(`${hostOf('no-such-agency-e2e')}/login`);
    expect(unknown?.status()).toBe(404);
    // Signed out it is the sign-in page first; signed in, middleware sends /get-started to /login on this host too.
    await page.goto(`${hostOf(slugA)}/get-started`);
    await expect(page).toHaveURL(/\/login(\?|$)/);
    await page.goto(`${hostOf(slugA)}/signup`);
    await expect(page).toHaveURL(/\/login$/);
  });

  test('a member signs in at their own door: both consoles on one host, the path decides', async ({ page }) => {
    const w = world();
    await signIn(page, hostOf(slugA), w.a.owner.email);
    await expect(page).toHaveURL(new RegExp(`^${hostOf(slugA)}/overview`));
    // The session was written under COOKIE_DOMAIN by the sign-in form itself (packages/auth/client).
    const shared = (await page.context().cookies()).filter((c) => c.name.startsWith('sb-') && c.domain.startsWith('.'));
    expect(shared.length).toBeGreaterThan(0);
    await page.goto(`${hostOf(slugA)}/my-leads`);
    await expect(page).toHaveURL(new RegExp(`^${hostOf(slugA)}/my-leads`));
  });

  test('an agent at the agency console of their own host is sent to their desk on the same host', async ({ page }) => {
    const w = world();
    await signIn(page, hostOf(slugA), w.a.agent.email);
    await page.goto(`${hostOf(slugA)}/overview`);
    await expect(page).toHaveURL(new RegExp(`^${hostOf(slugA)}/listings`));
  });

  test('another agency\'s door is shut: page, API; then home once home is up; agency.* sends them home too', async ({ page }) => {
    const w = world();
    // Signed in at their own door: the session cookie is under COOKIE_DOMAIN, so every other host sees it too.
    await signIn(page, hostOf(slugA), w.a.owner.email);
    await page.goto(`${hostOf(slugB)}/overview`);
    await expect(page).toHaveURL(/\/login\?error=wrong_agency/);
    await expect(page.getByRole('alert')).toContainText('belongs to another agency');

    const api = await page.request.post(`${hostOf(slugB)}/api/help`, { data: { messages: [] }, headers: { referer: `${hostOf(slugB)}/overview` } });
    expect(api.status()).toBe(403);
    const own = await page.request.post(`${hostOf(slugA)}/api/help`, { data: {}, headers: { referer: `${hostOf(slugA)}/overview` } });
    expect(own.status()).toBe(400); // past the door, refused only for the empty body — no model is called

    await setReady(w.a.agencyId, true);
    await page.goto(`${hostOf(slugB)}/team?x=1`);
    await expect(page).toHaveURL(`${hostOf(slugA)}/team?x=1`);
    await page.goto(`${urls.agency}/customers`);
    await expect(page).toHaveURL(`${hostOf(slugA)}/customers`);
    await setReady(w.a.agencyId, false);
    await page.goto(`${urls.agency}/customers`);
    await expect(page).toHaveURL(`${urls.agency}/customers`);
  });

  test('the platform admin sees one agency\'s own address and background work on its Logs tab', async ({ page, context }) => {
    const w = world();
    const admin = urls.agency.replace('agency.', 'admin.');
    await useSession(context, admin, await passwordSession(w.admin.email));
    await page.goto(`${admin}/agencies/${w.a.agencyId}/logs`);
    await expect(page.getByRole('heading', { name: 'Its own address' })).toBeVisible();
    await expect(page.getByText(hostOf(slugA))).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Recent background jobs' })).toBeVisible();
  });
});
