// ADR 0111 (TEST-PLAN DH): a signed-out visitor is counted, refused at the sixth guide question and joined to the
// account they sign in to; the admin sees visitors, gives AI credits, replays failed work and reads the access log.
// No model is called: the five free questions are spent in SQL and the sixth is refused before any model runs.
import { expect, test } from '@playwright/test';
import { person, sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { passwordSession, useSession } from './helpers';

const admin = process.env.E2E_ADMIN ?? 'http://admin.lvh.me:3001';

test('visitors, the sixth question, sign-in joining, admin credits, failed work and the access log', async ({ browser }) => {
  const w = world();
  const sql = sqlClient();
  let visitor = '';
  let jobId = '';
  try {
    // A signed-out visit gets the cookie and is recorded against it.
    // /api/activity ignores crawlers, and headless Chromium says "HeadlessChrome": look like a person's browser.
    const web = await browser.newContext({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36' });
    const page = await web.newPage();
    await page.goto(`${urls.web}/listing/${w.a.liveListingId}`);
    await expect.poll(async () => (await web.cookies()).find((c) => c.name === 'lah_vid')?.value ?? '', { timeout: 60_000 }).toMatch(/^[0-9a-f-]{36}$/);
    visitor = (await web.cookies()).find((c) => c.name === 'lah_vid')!.value;
    await expect.poll(async () => (await sql`select count(*)::int as n from site_activity where visitor_id = ${visitor} and kind = 'listing_view'`)[0]!.n).toBe(1);
    const [cookie] = (await web.cookies()).filter((c) => c.name === 'lah_vid');
    expect(cookie!.httpOnly).toBe(true);

    // DH5: the free questions used up, the next one is refused with a way to sign up.
    await sql`update site_visitor set guide_questions = 5 where id = ${visitor}`;
    await page.goto(`${urls.web}/chat`);
    const refused = page.waitForResponse((r) => r.url().includes('/api/chat') && r.request().method() === 'POST');
    await page.getByLabel('Message the property guide').fill('Three bedroom houses in Bondi');
    await page.getByRole('button', { name: 'Send' }).click();
    expect((await refused).status()).toBe(403);
    await expect(page.getByRole('link', { name: 'Create a free account' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in' }).last()).toBeVisible();
    expect((await sql`select guide_questions from site_visitor where id = ${visitor}`)[0]!.guide_questions).toBe(5);

    // DH9: a password sign-in on this browser joins the visitor and its activity to the account.
    const buyer = await person(sql, `${w.tag}-buyer@e2e.test`);
    await page.goto(`${urls.web}/login?next=/home`);
    await page.locator('#email').fill(buyer.email);
    await page.locator('#password').fill('E2e-passw0rd-not-secret!');
    await page.locator('button[type="submit"]').click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 90_000 });
    await expect.poll(async () => (await sql`select user_id from site_visitor where id = ${visitor}`)[0]!.user_id).toBe(buyer.id);
    expect((await sql`select count(*)::int as n from site_activity where visitor_id = ${visitor} and user_id = ${buyer.id}`)[0]!.n).toBe(1);

    // DH8: the privacy policy says so.
    await page.goto(`${urls.web}/privacy-policy`);
    await expect(page.getByText('what it recorded is joined to your account')).toBeVisible();
    await web.close();

    const ctx = await browser.newContext();
    await useSession(ctx, admin, await passwordSession(w.admin.email));
    const a = await ctx.newPage();
    a.on('dialog', (d) => void d.accept());

    // DH3/DH4: Users → Not signed in lists the visitor, its used-up questions and the account it became.
    await a.goto(`${admin}/users/visitors`);
    const row = a.getByRole('row').filter({ hasText: `Visitor ${visitor.slice(0, 8)}` });
    await expect(row).toContainText('asked to sign up');
    await expect(row).toContainText('Signed in as');
    await row.getByRole('link', { name: `Visitor ${visitor.slice(0, 8)}` }).click();
    await expect(a.getByText('signed in on this browser as')).toBeVisible();

    // DH1/DH2: the nav, the agencies list's Phone and Plan.
    await a.goto(`${admin}/agencies`);
    await expect(a.getByRole('columnheader', { name: 'Phone' })).toBeVisible();
    await expect(a.getByRole('columnheader', { name: 'Plan' })).toBeVisible();
    for (const name of ['Agents', 'Failed work', 'Access log']) await expect(a.getByRole('link', { name, exact: true }).first()).toBeVisible();

    // DH10: credits from the platform, recorded with the reason.
    await a.goto(`${admin}/agencies/${w.a.agencyId}`);
    await a.getByLabel('Credits to give').fill('500');
    await a.getByLabel('Days the credits last').fill('30');
    await a.getByLabel('Reason for the credits').fill('e2e goodwill');
    await a.getByRole('button', { name: 'Give credits' }).click();
    await expect(a.getByText('Credits granted.')).toBeVisible();
    await expect(a.getByRole('row').filter({ hasText: 'AI credits given' })).toContainText('e2e goodwill');
    expect((await sql`select count(*)::int as n from ai_credit_grant where agency_id = ${w.a.agencyId} and source = 'admin' and credits = 500`)[0]!.n).toBe(1);

    // DH11: a dead job shows with its agency and error, and Replay queues it again.
    [{ id: jobId }] = (await sql`insert into job (agency_id, kind, status, attempts, last_error, finished_at, dedupe_key)
      values (${w.a.agencyId}, 'e2e_noop', 'dead', 5, 'e2e: boom', now(), ${`evt_e2e_${w.tag}`}) returning id`) as unknown as { id: string }[];
    await a.goto(`${admin}/failed-work`);
    const dead = a.getByRole('row').filter({ hasText: 'e2e_noop' });
    await expect(dead).toContainText('e2e: boom');
    await expect(dead).toContainText(`E2E a`);
    await dead.getByRole('button', { name: 'Replay' }).click();
    await expect(a.getByText('Queued again.')).toBeVisible();
    expect((await sql`select status from job where id = ${jobId}`)[0]!.status).toBe('queued');
    await sql`delete from job where id = ${jobId}`;
    jobId = '';

    // DH12: the access log lists what the admin just opened; the admin's name narrows to them.
    await a.goto(`${admin}/access-log`);
    await expect(a.getByRole('row').filter({ hasText: 'failed-work' }).first()).toBeVisible();
    await a.getByRole('row').filter({ hasText: 'failed-work' }).first().getByRole('link').first().click();
    await expect(a).toHaveURL(/access-log\?admin=/);
    if (process.env.E2E_SHOTS) await a.screenshot({ path: `${process.env.E2E_SHOTS}/admin-access-log.png`, fullPage: true });
    await ctx.close();
  } finally {
    if (jobId) await sql`delete from job where id = ${jobId}`;
    // Two beacons can race before the cookie lands: every visitor that opened this run's listing goes.
    const made = (await sql`select distinct visitor_id from site_activity where listing_id = ${w.a.liveListingId} and visitor_id is not null`).map((r) => r.visitor_id as string);
    for (const id of new Set([...made, ...(visitor ? [visitor] : [])])) {
      await sql`delete from site_activity where visitor_id = ${id}`;
      await sql`delete from site_visitor where id = ${id}`;
    }
    await sql.end();
  }
});
