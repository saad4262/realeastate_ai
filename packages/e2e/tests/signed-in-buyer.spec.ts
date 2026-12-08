// A signed-in buyer's walk (ADR 0110 left it unrun): sign in on the web login, every header link and account page opens
// with no error, and Notifications shows the alerts sent to them and their unread agency email. The one guide turn from
// `/` calls a metered model, so it runs only with E2E_LIVE_AI=1 (~US$0.02); without it the walk costs nothing.
import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, person, sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const HEADER = [['Homes', '/home'], ['Automations', '/account/automations'], ['Skills', '/account/skills'], ['Saved', '/account/shortlist'], ['Notifications', '/account/meetings']] as const;
const ACCOUNT_PAGES = ['/account', '/account/automations', '/account/skills', '/account/shortlist', '/account/meetings', '/account/messages', '/account/profile', '/account/for-you', '/account/watching', '/account/inspections', '/account/tasks', '/account/delete'];

/** Errors the page itself reports: uncaught exceptions and console.error, plus any same-site response of 500 or more. */
function watch(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // The Maps key admits the real domains only; a local host is refused (production checked 2026-12-08: no error).
    if (m.type() === 'error' && !m.text().includes('RefererNotAllowedMapError')) errors.push(`console: ${m.text()}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 500 && r.url().startsWith(urls.web)) errors.push(`${r.status()} ${r.url()}`);
  });
  return errors;
}

test.describe.serial('a signed-in buyer', () => {
  const w = world();
  const sql = sqlClient();
  let buyer = { id: '', email: '' };
  let page: Page;
  let errors: string[];

  test.beforeAll(async ({ browser }) => {
    buyer = await person(sql, `${w.tag}-buyer@e2e.test`);
    // One sent alert (model-written summary) and one agency email they have not opened, both theirs.
    const [s] = await sql`insert into search_schedule (user_id, name, prompt, query, prompt_version, send_at_minute, timezone, next_run_at)
      values (${buyer.id}, ${`e2e ${w.tag} Richmond`}, 'houses in Richmond', '{}'::jsonb, 'e2e', 480, 'Australia/Sydney', now() + interval '1 day') returning id`;
    await sql`insert into schedule_run (schedule_id, user_id, scheduled_for, status, query, new_count, summary, summary_source, email_status, emailed_at)
      values (${s!.id}, ${buyer.id}, now(), 'delivered', '{}'::jsonb, 2, ${`e2e ${w.tag} two new homes`}, 'model', 'sent', now())`;
    const [l] = await sql`insert into lead (property_id, listing_id, agency_id, name, email, message, kind, user_id)
      select property_id, id, agency_id, 'E2E Buyer', ${buyer.email}, 'Is it still available?', 'enquiry', ${buyer.id} from listing where id = ${w.a.liveListingId} returning id`;
    // A lead opens its own conversation (trigger); name it so the page can be asked for it.
    const [t] = await sql`update mail_thread set subject = ${`e2e ${w.tag} your enquiry`} where lead_id = ${l!.id} returning id`;
    await sql`insert into mail_message (thread_id, agency_id, direction, status, from_email, to_emails, subject, text)
      values (${t!.id}, ${w.a.agencyId}, 'out', 'sent', ${w.a.agent.email}, ${[buyer.email]}, ${`e2e ${w.tag} your enquiry`}, 'Yes, it is.')`;

    const context = await browser.newContext({ userAgent: UA });
    page = await context.newPage();
    errors = watch(page);
  });

  test.afterAll(async () => {
    await sql.end();
  });

  test('signs in on the web login and lands signed in', async () => {
    await page.goto(`${urls.web}/login`);
    await page.locator('#email').fill(buyer.email);
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 90_000 });
  });

  test('every header link opens its page, signed in, with no error', async () => {
    // From a page that is not /home, so the Homes link is a real navigation. The site pings on a timer: never `networkidle`.
    for (const [name, path] of HEADER) {
      await page.goto(`${urls.web}/privacy-policy`);
      await page.getByRole('banner').getByRole('link', { name, exact: true }).first().click();
      await expect(page, name).toHaveURL(`${urls.web}${path}`);
      await expect(page.getByRole('heading', { level: 1 }).first(), name).toBeVisible();
    }
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('every account page opens with no error', async () => {
    for (const path of ACCOUNT_PAGES) {
      const res = await page.goto(`${urls.web}${path}`);
      expect(res?.status(), path).toBeLessThan(400);
      await expect(page, path).not.toHaveURL(/\/login/);
      await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible();
    }
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('Notifications shows the unread agency email and the alert sent, labelled', async () => {
    await page.goto(`${urls.web}/account/meetings`);
    await expect(page.getByRole('heading', { name: /Latest emails/ })).toContainText('1 unread');
    await expect(page.getByRole('link', { name: new RegExp(`your enquiry`) })).toContainText('New');
    const alerts = page.getByRole('region', { name: 'Recently sent alerts' });
    await expect(alerts.getByRole('link', { name: /2 new listings/ })).toContainText(`e2e ${w.tag} two new homes`);
    await expect(alerts).toContainText('Written by the property guide');
    await expect(alerts.getByRole('link', { name: 'All alerts →' })).toHaveAttribute('href', '/account/automations');
    await page.screenshot({ path: test.info().outputPath('notifications.png'), fullPage: true });
  });

  test('a guide question from / is answered and its cost carries the buyer (live, E2E_LIVE_AI=1)', async () => {
    test.skip(process.env.E2E_LIVE_AI !== '1', 'calls a metered model: E2E_LIVE_AI=1 to include it (~US$0.02)');
    await page.goto(`${urls.web}/`);
    await page.getByRole('textbox', { name: 'Message the property guide' }).fill('3 bedroom houses for sale in Richmond VIC');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect
      .poll(async () => Number((await sql`select count(*)::int as n from ai_run where user_id = ${buyer.id} and feature = 'property-chat'`)[0]!.n), { timeout: 150_000 })
      .toBeGreaterThan(0);
    await expect
      .poll(async () => (await sql`select m.text from chat_message m join chat_thread t on t.id = m.thread_id where t.user_id = ${buyer.id} and m.role = 'assistant' order by m.created_at desc limit 1`)[0]?.text ?? '', { timeout: 150_000 })
      .not.toEqual('');
    const [answer] = await sql`select m.text from chat_message m join chat_thread t on t.id = m.thread_id where t.user_id = ${buyer.id} and m.role = 'assistant' order by m.created_at desc limit 1`;
    // Prompt v23: no "I'll search…/Let me…" spoken before the tool call.
    expect(String(answer!.text)).not.toMatch(/^(I'll|I will|Let me|Now I'll)/);
    console.log('guide answer:', String(answer!.text).slice(0, 300));
    // The rail lists the conversation just started, marked current, without a reload.
    await expect(page.locator('a[aria-current="page"][href^="/chat?thread="]').first()).toContainText('3 bedroom houses for sale in Richmond');
    await page.screenshot({ path: test.info().outputPath('guide.png'), fullPage: true });
    expect(errors, errors.join('\n')).toEqual([]);
  });
});
