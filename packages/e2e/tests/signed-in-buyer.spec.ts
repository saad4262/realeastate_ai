// A signed-in buyer's walk (ADR 0110 left it unrun): sign in through the popup, every sidebar link and account page opens
// with no error, and the bell's "See all" page shows the alerts sent to them and their unread agency email. The one guide turn from
// `/` calls a metered model, so it runs only with E2E_LIVE_AI=1 (~US$0.02); without it the walk costs nothing.
import { expect, test, type Page } from '@playwright/test';
import { PASSWORD, person, sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
/** The sidebar (ADR 0113, 2026-12-14 order): the two ways of searching, then the sections. */
const SIDEBAR = [['Way of searching', 'Browse', '/home'], ['Way of searching', 'AI Search', '/'], ['Sections', 'Scheduled tasks', '/chat?agent=tasks'], ['Sections', 'Property Hub', '/account/hub'], ['Sections', 'Agents', '/account/skills']] as const;
const ACCOUNT_PAGES = ['/account', '/account/hub', '/account/skills', '/account/shortlist', '/account/meetings', '/account/messages', '/account/profile', '/account/for-you', '/account/watching', '/account/inspections', '/account/delete'];

/** The low-priority routes (ADR 0098): past their share of the pool they answer 503 + Retry-After by design, and retry. */
const SHED = ['/api/activity', '/api/mail/sync'];
const shedUrl = (url: string) => SHED.some((p) => url.startsWith(`${urls.web}${p}`));

/**
 * Errors the page itself reports: uncaught exceptions and console.error, plus any same-site response of 500 or more —
 * except a low-priority route's designed shed, counted apart. `pings` counts presence pings, one per page view at most.
 */
function watch(page: Page) {
  const errors: string[] = [];
  const counts = { shed: 0, pings: 0 };
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // The Maps key admits the real domains only; a local host is refused (production checked 2026-12-08: no error).
    if (m.text().includes('RefererNotAllowedMapError')) return;
    if (m.text().includes('status of 503') && shedUrl(m.location().url)) return;
    errors.push(`console: ${m.text()}`);
  });
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url() === `${urls.web}/api/activity` && (r.postData() ?? '').includes('"ping"')) counts.pings++;
  });
  page.on('response', (r) => {
    if (r.status() === 503 && shedUrl(r.url()) && r.headers()['retry-after']) return void counts.shed++;
    if (r.status() >= 500 && r.url().startsWith(urls.web)) errors.push(`${r.status()} ${r.url()}`);
  });
  return { errors, counts };
}

test.describe.serial('a signed-in buyer', () => {
  const w = world();
  const sql = sqlClient();
  let buyer = { id: '', email: '' };
  let page: Page;
  let errors: string[];
  let counts: { shed: number; pings: number };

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
    ({ errors, counts } = watch(page));
  });

  test.afterAll(async () => {
    await sql.end();
  });

  test('signs in through the popup and lands signed in', async () => {
    await page.goto(`${urls.web}/login`);
    const dialog = page.getByRole('dialog');
    await dialog.locator('#email').fill(buyer.email);
    await dialog.locator('#password').fill(PASSWORD);
    await dialog.getByRole('button', { name: 'Sign in', exact: true }).click();
    // Signed in: the bell is there.
    await expect(page.getByRole('button', { name: /^Notifications/ })).toBeVisible({ timeout: 90_000 });
  });

  test('every sidebar link opens its page, signed in, with no error; the bell\'s See all is Notifications', async () => {
    // From a page none of them is, with no poller of its own. The site pings on a timer: never `networkidle`.
    for (const [nav, name, path] of SIDEBAR) {
      await page.goto(`${urls.web}/privacy-policy`);
      await page.getByRole('navigation', { name: nav }).getByRole('link', { name, exact: true }).click();
      await expect(page, name).toHaveURL(`${urls.web}${path}`);
      await expect(page, name).not.toHaveURL(/[?&]auth=/);
    }
    await page.goto(`${urls.web}/privacy-policy`);
    await page.getByRole('button', { name: /^Notifications/ }).click();
    await page.getByRole('dialog', { name: 'Notifications' }).getByRole('link', { name: 'See all' }).click();
    await expect(page).toHaveURL(`${urls.web}/account/meetings`);
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('every account page opens with no error, each sending at most one presence ping', async () => {
    const before = counts.pings;
    for (const path of ACCOUNT_PAGES) {
      const res = await page.goto(`${urls.web}${path}`);
      expect(res?.status(), path).toBeLessThan(400);
      await expect(page, path).not.toHaveURL(/\/login|[?&]auth=/);
      await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible();
    }
    await page.waitForTimeout(1500);
    // A shell rendered twice for one view (a page and its loading.tsx did, 2026-12-08) sent 2–3 pings a view and tripped the gate.
    const pings = counts.pings - before;
    expect(pings, `${pings} pings for ${ACCOUNT_PAGES.length} page views`).toBeGreaterThan(0);
    expect(pings, `${pings} pings for ${ACCOUNT_PAGES.length} page views`).toBeLessThanOrEqual(ACCOUNT_PAGES.length);
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('Notifications shows the unread agency email and the alert sent, labelled', async () => {
    await page.goto(`${urls.web}/account/meetings`);
    await expect(page.getByRole('heading', { name: /Latest emails/ })).toContainText('1 unread');
    await expect(page.getByRole('link', { name: new RegExp(`your enquiry`) })).toContainText('New');
    const alerts = page.getByRole('region', { name: 'Recently sent alerts' });
    await expect(alerts.getByRole('link', { name: /2 new listings/ })).toContainText(`e2e ${w.tag} two new homes`);
    await expect(alerts).toContainText('Written by the property guide');
    await expect(alerts.getByRole('link', { name: 'All alerts →' })).toHaveAttribute('href', '/chat?agent=tasks');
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
