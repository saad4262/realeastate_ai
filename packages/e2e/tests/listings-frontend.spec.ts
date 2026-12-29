// The Listings screens behave like an app, not a set of reloads: filters move on the client, an edit stays on its
// workspace, unsaved changes are asked about, and the status moves are in the listing's own header.
import { expect, test, type Page } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { signIn } from './helpers';

/** A draft of agency A's own, so moving its status cannot disturb the shared world's live listing and draft. */
async function ownDraft(n: number): Promise<string> {
  const w = world();
  const sql = sqlClient();
  try {
    const [p] = await sql`insert into property (street_number, street, suburb, postcode, state, formatted_address, property_type, bedrooms)
      values (${String(n)}, 'E2E Lane', 'Richmond', '3121', 'VIC', ${`${n} E2E Lane, Richmond VIC 3121`}, 'house', 3) returning id`;
    const [l] = await sql`insert into listing (property_id, agency_id, channel, status, headline, price_display, price_from)
      values (${p!.id}, ${w.a.agencyId}, 'sale', 'draft', ${`E2E lane ${n} ${w.tag}`}, '$880,000', 880000) returning id`;
    await sql`insert into listing_agent (listing_id, user_id, role, snapshot_name, snapshot_phone, snapshot_email)
      values (${l!.id}, ${w.a.agent.id}, 'lead', 'E2E Agent', '0400 000 000', ${w.a.agent.email})`;
    return l!.id as string;
  } finally {
    await sql.end();
  }
}

async function statusOf(id: string): Promise<string | undefined> {
  const sql = sqlClient();
  try {
    return (await sql`select status::text as s from listing where id = ${id}`)[0]?.s as string | undefined;
  } finally {
    await sql.end();
  }
}

/**
 * A dev server can hand the page over before React has wired its handlers: act until the effect shows. A click that
 * finds nothing to press (the move already landed, the button went) is not a failure here; the effect decides.
 */
async function clickUntil(page: Page, click: () => Promise<unknown>, until: () => Promise<unknown>) {
  await expect(async () => {
    await click().catch(() => undefined);
    await until();
  }).toPass({ timeout: 120_000 });
}

test('All Listings filters move without reloading the page, Clear filters resets them, and Back restores them', async ({ page }) => {
  const w = world();
  await signIn(page, urls.agency, w.a.owner.email);
  await page.goto(`${urls.agency}/live-listings/all`);
  const type = page.getByLabel('Property Type');
  await expect(type).toBeVisible({ timeout: 90_000 });
  // A marker on the window survives a client navigation and dies with a full reload.
  await page.evaluate(() => ((window as unknown as { __stay: number }).__stay = 1));

  await clickUntil(
    page,
    () => type.selectOption('house'),
    () => expect(page).toHaveURL(/[?&]type=house/, { timeout: 10_000 }),
  );
  await expect(page.getByRole('link', { name: 'Clear filters' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);

  await page.getByRole('link', { name: 'Clear filters' }).click();
  await expect(page).not.toHaveURL(/type=/, { timeout: 60_000 });
  await expect(type).toHaveValue('');
  expect(await page.evaluate(() => (window as unknown as { __stay?: number }).__stay)).toBe(1);

  // Back: the URL says house again, and so does the box (the form is keyed by the URL's filters).
  await page.goBack();
  await expect(page).toHaveURL(/[?&]type=house/, { timeout: 60_000 });
  await expect(type).toHaveValue('house');
});

test('an edit stays on its workspace, and leaving with unsaved changes is asked about first', async ({ page }) => {
  const w = world();
  const id = await ownDraft(31);
  await signIn(page, urls.agency, w.a.owner.email);
  await page.goto(`${urls.agency}/live-listings/${id}/edit`);
  const headline = page.locator('#headline');
  await expect(headline).toBeVisible({ timeout: 90_000 });
  const overview = page.getByRole('navigation', { name: 'Listing sections' }).getByRole('link', { name: 'Overview' });

  // Typed and not saved: the tab asks, and "stay" keeps the page and what was typed.
  const changed = `E2E lane edited ${w.tag}`;
  let asked = 0;
  page.on('dialog', (d) => {
    asked += 1;
    void d.dismiss();
  });
  const editUrl = `${urls.agency}/live-listings/${id}/edit`;
  await clickUntil(
    page,
    async () => {
      // Before hydration the tab is a plain link and simply navigates; start again from the form.
      if (!page.url().endsWith(`/live-listings/${id}/edit`)) await page.goto(editUrl);
      await headline.fill(changed);
      await overview.click({ timeout: 5_000 });
    },
    () => expect.poll(() => asked, { timeout: 5_000 }).toBeGreaterThan(0),
  );
  await expect(page).not.toHaveURL(/tab=overview/);
  await expect(headline).toHaveValue(changed);

  // Saved: the page stays on Property Details, shows what was saved, and the database has it.
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Listing updated').first()).toBeVisible({ timeout: 90_000 });
  // The save's transition holds the button until whatever follows it has landed: a form there again, ready, means the
  // save ended on this page rather than on its way somewhere else.
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeEnabled({ timeout: 90_000 });
  await expect(page).toHaveURL(new RegExp(`/live-listings/${id}/edit$`));
  await expect(headline).toHaveValue(changed);
  const sql = sqlClient();
  try {
    expect((await sql`select headline from listing where id = ${id}`)[0]?.headline).toBe(changed);
  } finally {
    await sql.end();
  }

  // Nothing unsaved now: the tab opens without a question.
  const before = asked;
  await overview.click();
  await expect(page).toHaveURL(/tab=overview/, { timeout: 90_000 });
  expect(asked).toBe(before);
});

test("a listing's header publishes it, puts it under offer and withdraws it; under offer it cannot become a rental", async ({ page }) => {
  const w = world();
  const id = await ownDraft(32);
  await signIn(page, urls.agency, w.a.owner.email);
  await page.goto(`${urls.agency}/live-listings/${id}/edit?tab=overview`);
  const status = page.getByRole('group', { name: 'Listing status' });
  await expect(status).toBeVisible({ timeout: 90_000 });

  await clickUntil(
    page,
    () => status.getByRole('button', { name: 'Publish' }).click({ timeout: 5_000 }),
    () => expect.poll(() => statusOf(id), { timeout: 10_000 }).toBe('live'),
  );
  await expect(status.getByRole('button', { name: 'Under offer' })).toBeVisible({ timeout: 90_000 });

  await status.getByRole('button', { name: 'Under offer' }).click();
  await expect.poll(() => statusOf(id), { timeout: 60_000 }).toBe('under_offer');

  // Property Details: Rent is not offered on a listing under offer.
  await page.goto(`${urls.agency}/live-listings/${id}/edit`);
  await expect(page.getByRole('button', { name: /^Rent/ })).toBeDisabled({ timeout: 90_000 });

  // Withdraw asks first; "yes" takes it down.
  await page.goto(`${urls.agency}/live-listings/${id}/edit?tab=overview`);
  page.on('dialog', (d) => void d.accept());
  await clickUntil(
    page,
    () => status.getByRole('button', { name: 'Withdraw' }).click({ timeout: 5_000 }),
    () => expect.poll(() => statusOf(id), { timeout: 10_000 }).toBe('withdrawn'),
  );
  await expect(status.getByRole('button', { name: 'Publish' })).toBeVisible({ timeout: 90_000 });
});

test('Edit opens without searching its stored address, and typing still searches', async ({ page }) => {
  const w = world();
  const actions: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.headers()['next-action']) actions.push(r.url());
  });
  await signIn(page, urls.agency, w.a.owner.email);
  await page.goto(`${urls.agency}/live-listings/${w.a.liveListingId}/edit?tab=details`);
  const find = page.getByRole('combobox', { name: 'Find the address or suburb' });
  await expect(find).toBeVisible({ timeout: 90_000 });
  // The stored address and suburb used to be searched on open: two Places lookups, and lists over the form.
  actions.length = 0;
  await page.waitForTimeout(3_000);
  expect(await page.getByRole('listbox').count()).toBe(0);
  expect(actions).toEqual([]);

  await clickUntil(
    page,
    () => find.pressSequentially(' x', { delay: 40 }),
    () => expect.poll(() => actions.length, { timeout: 10_000 }).toBeGreaterThan(0),
  );
});
