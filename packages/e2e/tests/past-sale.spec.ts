// ADR 0138: "Already sold" on the Add Listing form records a past sale straight into the address's history, once.
import { expect, test, type Page } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { signIn } from './helpers';

async function recordSale(page: Page, street: string) {
  await page.goto(`${urls.agency}/live-listings/new`);
  await page.getByRole('button', { name: /^Already sold/ }).click();
  await page.locator('#streetNumber').fill('9');
  await page.locator('#street').fill(street);
  await page.getByLabel('Suburb *').fill('Richmond');
  await page.keyboard.press('Escape');
  await page.locator('#state').selectOption('VIC');
  await page.locator('#postcode').fill('3121');
  await page.locator('#soldPrice').fill('910000');
  await page.locator('#soldDate').fill('2026-11-15');
  await page.getByRole('button', { name: 'Record the sale' }).click();
}

test('Already sold records the sale, opens its workspace, and refuses the same sale twice', async ({ page }) => {
  const w = world();
  const street = `Sold ${w.tag} Street`;
  await signIn(page, urls.agency, w.a.owner.email);

  await recordSale(page, street);
  await expect(page).toHaveURL(/\/live-listings\/[0-9a-f-]{36}\/edit\?tab=overview/, { timeout: 90_000 });
  const id = page.url().match(/live-listings\/([0-9a-f-]{36})/)![1]!;
  const sql = sqlClient();
  try {
    const [row] = await sql`
      select l.channel::text as channel, l.status::text as status, l.sold_price::int as price,
             to_char(l.sold_date at time zone 'UTC', 'YYYY-MM-DD') as day, l.agency_id, l.headline
      from listing l where l.id = ${id}`;
    // A blank headline on a past sale is the address, never an empty ad.
    expect(row).toMatchObject({ channel: 'sale', status: 'sold', price: 910000, agency_id: w.a.agencyId, headline: expect.stringContaining(street) });

    // The same address and sold date again: refused, and nothing new is written.
    await recordSale(page, street);
    await expect(page.getByText(/already recorded/i).first()).toBeVisible({ timeout: 90_000 });
    await expect(page).toHaveURL(/\/live-listings\/new/);
    const [n] = await sql`
      select count(*)::int as n from listing l join property p on p.id = l.property_id
      where l.agency_id = ${w.a.agencyId} and p.street = ${street}`;
    expect(n!.n).toBe(1);

    // The book shows it on the Sold tab at its sold price.
    await page.goto(`${urls.agency}/live-listings/all?tab=sold`);
    await expect(page.locator('tr', { hasText: street }).getByText('$910,000')).toBeVisible();
  } finally {
    await sql.end();
  }
});
