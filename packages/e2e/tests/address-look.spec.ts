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
