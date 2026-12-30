// ADR 0114 on the public site: an ad's link opens the search with its filters and keeps the ad as the browser's
// first touch; a listing's visible time is reported as it is left; a signed-out enquiry names its browser.
import { expect, test } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';

const CHROME_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
test.use({ userAgent: CHROME_UA });

async function one<T>(q: (sql: ReturnType<typeof sqlClient>) => Promise<T>): Promise<T> {
  const sql = sqlClient();
  try {
    return await q(sql);
  } finally {
    await sql.end();
  }
}

test('an ad link opens the search with its filters; the ad is the first touch; dwell is kept; the enquiry names the browser', async ({ page, context }) => {
  const w = world();
  await page.goto(`${urls.web}/?suburb=Richmond&state=VIC&beds=3&price_max=1.2m&utm_source=facebook&utm_campaign=e2e-${w.tag}&fbclid=SECRETCLICK`);
  await expect(page).toHaveURL(/\/search\?/);
  const at = new URL(page.url());
  expect(Object.fromEntries(at.searchParams)).toMatchObject({ suburb: 'Richmond', state: 'VIC', beds: '3', priceTo: '1200000', utm_source: 'facebook' });

  const vid = async () => (await context.cookies()).find((c) => c.name === 'lah_vid')?.value;
  await expect.poll(vid, { timeout: 60_000 }).toBeTruthy();
  const visitor = (await vid())!;
  await expect
    .poll(() => one(async (sql) => (await sql`select first_touch from site_visitor where id = ${visitor}`)[0]?.first_touch as Record<string, string> | undefined), { timeout: 60_000 })
    .toMatchObject({ source: 'facebook', campaign: `e2e-${w.tag}`, clickId: 'fbclid' });
  const stored = await one(async (sql) => JSON.stringify((await sql`select first_touch from site_visitor where id = ${visitor}`)[0]));
  expect(stored).not.toContain('SECRETCLICK');

  // On the listing for a while, then away: one dwell row with the visible seconds.
  // 'load', not 'networkidle': the listing page pings on a timer.
  await page.goto(`${urls.web}/listing/${w.a.liveListingId}`);
  await expect(page.locator('h1').first()).toBeVisible();
  // Visible time counts from the page's own mount; under `next dev` that follows a compile.
  await page.waitForTimeout(8_000);
  // Away the way a person leaves: a link (client-side navigation unmounts the page, which reports). Headless Chromium
  // drops a beacon sent while page.goto unloads the document, so that path is not what is tested here.
  await page.getByRole('link', { name: 'Browse', exact: true }).first().click();
  await expect(page).toHaveURL(/\/home/);
  await expect
    .poll(() => one(async (sql) => (await sql`select dwell_seconds from site_activity where visitor_id = ${visitor} and kind = 'listing_dwell'`)[0]?.dwell_seconds as number | undefined), { timeout: 60_000 })
    .toBeGreaterThanOrEqual(5);

  // A signed-out enquiry from this browser carries it. The form opens on #enquire ("Get in touch"), as the design.
  await page.goto(`${urls.web}/listing/${w.a.liveListingId}#enquire`);
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Send enquiry' }) });
  await form.getByLabel(/name/i).first().fill('E2E Intent');
  await form.getByLabel(/email/i).first().fill(`intent.${w.tag}@e2e.test`);
  await form.getByLabel(/message/i).first().fill('Is this still available to inspect?');
  // The collection notice is on the form, before anything is sent.
  await expect(form.getByRole('link', { name: 'privacy policy' })).toBeVisible();
  await form.getByRole('button', { name: 'Send enquiry' }).click();
  await expect
    .poll(() => one(async (sql) => (await sql`select visitor_id from lead where email = ${`intent.${w.tag}@e2e.test`}`)[0]?.visitor_id as string | undefined), { timeout: 60_000 })
    .toBe(visitor);
});
