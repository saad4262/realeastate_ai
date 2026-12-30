// DETAIL-PAGES-PLAN step 3: an address search opens the property in the look of its current listing.
import { expect, test } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';

test('an address search lands on the live ad, and on its Sold look once it has sold', async ({ page }) => {
  const w = world();
  const id = w.a.liveListingId;
  const address = `${urls.web}/address?number=1&street=E2E%20Street&suburb=Richmond&state=VIC&postcode=3121`;
  const look = page.locator('main[data-page="listing-detail"]');
  const sql = sqlClient();
  const [before] = await sql`select status, sold_price, sold_date from listing where id = ${id}`;
  try {
    await page.goto(address);
    await expect(page).toHaveURL(new RegExp(`/listing/${id}$`));
    await expect(look).toHaveAttribute('data-look', 'buy');

    await sql`update listing set status = 'sold', sold_price = 840000, sold_date = now() - interval '2 days' where id = ${id}`;
    await page.request.post(`${urls.web}/api/revalidate`, { headers: { 'x-revalidate-secret': process.env.REVALIDATE_SECRET ?? '' }, data: { listingId: id } });
    await page.goto(address);
    await expect(page).toHaveURL(new RegExp(`/listing/${id}$`));
    await expect(look).toHaveAttribute('data-look', 'sold');
  } finally {
    await sql`update listing set status = ${before!.status}, sold_price = ${before!.sold_price}, sold_date = ${before!.sold_date} where id = ${id}`;
    await sql.end();
  }
});

test('an address we have no record of opens the property page with its pin and "Not defined" everywhere else', async ({ page }) => {
  await page.goto(`${urls.web}/address?number=999&street=Nowhere%20E2E%20Road&suburb=Richmond&state=vic&postcode=3121&lat=-37.818&lng=144.998`);
  await expect(page).toHaveURL(/\/property\/unlisted\?/);
  const look = page.locator('main[data-page="property-detail"][data-look="unlisted"]');
  await expect(look.getByRole('heading', { level: 1 })).toHaveText('999 Nowhere E2E Road');
  await expect(look.getByText('Richmond, VIC 3121').first()).toBeVisible();
  await expect(look.getByText('Not defined').first()).toBeVisible();
  await expect(look.locator('#map')).toBeVisible();
});

test('a suburb from the Address tab still becomes a radius search', async ({ page }) => {
  await page.goto(`${urls.web}/address?suburb=Richmond&state=VIC&lat=-37.818&lng=144.998`);
  await expect(page).toHaveURL(/\/search\?channel=sale&lat=-37\.818000&lng=144\.998000&radius=2/);
});
