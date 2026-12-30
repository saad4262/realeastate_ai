// ADR 0112 (TEST-PLAN DI): a signed-out visitor's guide chat is listed again on that browser and no other, joins the
// account on sign-in, and sign-out forgets the browser; the cookie notice is said once. No model is called: the
// visitor's chat is written in SQL, exactly as /api/chat stores one.
import { expect, test } from '@playwright/test';
import { person, sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';

// /api/activity ignores crawlers, and headless Chromium says "HeadlessChrome": look like a person's browser.
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

test('a visitor\'s chat: kept on the browser, hidden from another, joined on sign-in, forgotten on sign-out', async ({ browser }) => {
  const w = world();
  const sql = sqlClient();
  let visitor = '';
  let threadId = '';
  try {
    // DI1: the notice, once. This context starts with nothing dismissed.
    const web = await browser.newContext({ userAgent: UA, storageState: { cookies: [], origins: [] } });
    const page = await web.newPage();
    await page.goto(`${urls.web}/listing/${w.a.liveListingId}`);
    const notice = page.getByRole('region', { name: 'Cookie notice' });
    await expect(notice).toBeVisible();
    await notice.getByRole('button', { name: 'OK' }).click();
    await expect(notice).toBeHidden();
    await page.reload();
    await expect(page.getByRole('heading').first()).toBeVisible();
    await expect(notice).toBeHidden();

    await expect.poll(async () => (await web.cookies()).find((c) => c.name === 'lah_vid')?.value ?? '', { timeout: 60_000 }).toMatch(/^[0-9a-f-]{36}$/);
    // A dev server runs effects twice, so a first visit can send two cookie-less beacons: the cookie that lands last wins.
    // A fixed pause, not 'networkidle': the listing page pings on a timer, so the network never goes idle.
    await page.waitForTimeout(3_000);
    visitor = (await web.cookies()).find((c) => c.name === 'lah_vid')!.value;

    // DI2: what /api/chat stores for a signed-out turn.
    const title = `e2e ${w.tag} three bedrooms near the beach`;
    [{ id: threadId }] = (await sql`insert into chat_thread (visitor_id, title) values (${visitor}, ${title}) returning id`) as unknown as { id: string }[];
    await sql`insert into chat_message (thread_id, role, text) values (${threadId}, 'user', ${title}), (${threadId}, 'assistant', 'e2e answer')`;

    // DI3: the same browser lists it and reopens it.
    await page.goto(`${urls.web}/chat?history=1`);
    await expect(page.getByRole('link', { name: title }).first()).toBeVisible();
    await page.goto(`${urls.web}/chat?thread=${threadId}`);
    await expect(page.getByText('e2e answer')).toBeVisible();

    // DI4: another browser sees none of it.
    const other = await browser.newContext({ userAgent: UA });
    const o = await other.newPage();
    await o.goto(`${urls.web}/chat?history=1`);
    await expect(o.getByRole('heading', { name: 'History' })).toBeVisible();
    await expect(o.getByText(title)).toHaveCount(0);
    // Its link shows the not-found page, never the chat (200: /chat's loading boundary has already streamed).
    await o.goto(`${urls.web}/chat?thread=${threadId}`);
    await expect(o.getByRole('heading', { name: 'This page isn’t here' })).toBeVisible();
    await expect(o.getByText('e2e answer')).toHaveCount(0);
    await other.close();

    // DI7: a password sign-in on this browser joins the chat to the account.
    const buyer = await person(sql, `${w.tag}-vh@e2e.test`);
    await page.goto(`${urls.web}/login?next=/chat`);
    await page.locator('#email').fill(buyer.email);
    await page.locator('#password').fill('E2e-passw0rd-not-secret!');
    // Enter, not "the" submit button: /chat's own Send is a submit button too.
    await page.locator('#password').press('Enter');
    // /login opens the popup over the home page (2026-12-25); signing in lands on `next`.
    await expect(page).toHaveURL(/\/chat(\?|$)/, { timeout: 90_000 });
    await expect.poll(async () => (await sql`select user_id from chat_thread where id = ${threadId}`)[0]!.user_id).toBe(buyer.id);
    expect((await sql`select count(*)::int as n from chat_message where thread_id = ${threadId} and user_id = ${buyer.id}`)[0]!.n).toBe(2);
    await page.goto(`${urls.web}/chat?history=1`);
    await expect(page.getByRole('link', { name: title }).first()).toBeVisible();

    // DI8: signing out forgets the browser; the claimed chat is not shown to whoever is next.
    await page.request.post(`${urls.web}/sign-out`, { form: {}, maxRedirects: 0 });
    expect((await web.cookies()).find((c) => c.name === 'lah_vid')).toBeUndefined();
    await page.goto(`${urls.web}/chat?history=1`);
    await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
    await expect(page.getByText(title)).toHaveCount(0);
    await web.close();
  } finally {
    if (threadId) await sql`delete from chat_thread where id = ${threadId}`;
    // Every visitor that opened this run's listing goes, the raced one too.
    const made = (await sql`select distinct visitor_id from site_activity where listing_id = ${w.a.liveListingId} and visitor_id is not null`).map((r) => r.visitor_id as string);
    for (const id of new Set([...made, ...(visitor ? [visitor] : [])])) {
      await sql`delete from site_activity where visitor_id = ${id}`;
      await sql`delete from site_visitor where id = ${id}`;
    }
    await sql.end();
  }
});
