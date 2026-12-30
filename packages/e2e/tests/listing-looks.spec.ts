// DETAIL-PAGES-PLAN step 2: one listing page, four looks (Buy, Rent, Build/Land, Sold), from the Stitch screens.
// The e2e world's live listing is walked through each state and put back.
import { expect, test, type Page } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';

/** The page reads through a 60-second cache; clear this listing's tag the way a console edit does. */
async function fresh(page: Page, id: string) {
  const res = await page.request.post(`${urls.web}/api/revalidate`, {
    headers: { 'x-revalidate-secret': process.env.REVALIDATE_SECRET ?? '' },
    data: { listingId: id },
  });
  expect(res.ok()).toBe(true);
  await page.goto(`${urls.web}/listing/${id}`);
}

const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
};

test('a listing page draws its look: Buy with an auction, Rent, Land, Sold', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const w = world();
  const id = w.a.liveListingId;
  const sql = sqlClient();
  const [before] = await sql`select channel, status, rent_pw, available_from, auction_date, auction_estimate, property_type, land_area_sqm, sold_price, sold_date from listing where id = ${id}`;
  try {
    // Buy: an open home tomorrow and an auction in three days with the agency's estimate.
    await sql`update listing set auction_date = now() + interval '3 days', auction_estimate = 650000 where id = ${id}`;
    await sql`insert into inspection (listing_id, starts_at, ends_at, kind) values (${id}, now() + interval '1 day', now() + interval '1 day 30 minutes', 'open')`;
    await fresh(page, id);
    const main = page.locator('main[data-page="listing-detail"]');
    await expect(main).toHaveAttribute('data-look', 'buy');
    // ADR 0124 amended: the agency's figure is the reserve price.
    await expect(page.getByText('Property reserve price:')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Attend the auction' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /E2E Street inspections/ })).toBeVisible();
    await expect(page.getByText('None of these times suit?')).toBeVisible();
    await expect(page.getByTestId('agency-card').getByRole('link', { name: 'Get in touch' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Buy' })).toBeVisible();
    await shot(page, 'look-buy');

    // Rent: per week, available from, and no auction block even with a date left in the column.
    await sql`update listing set channel = 'rent', rent_pw = 650, available_from = now() + interval '20 days' where id = ${id}`;
    await fresh(page, id);
    await expect(main).toHaveAttribute('data-look', 'rent');
    await expect(page.getByTestId('listing-price')).toHaveText('$650 per week');
    await expect(page.getByText(/^Available from /)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Attend the auction' })).toHaveCount(0);
    await shot(page, 'look-rent');

    // Land: Build look, land size leads, no rooms.
    await sql`update listing set channel = 'sale', property_type = 'land', land_area_sqm = 512, auction_date = null where id = ${id}`;
    await fresh(page, id);
    await expect(main).toHaveAttribute('data-look', 'build');
    await expect(page.getByTitle('Land size')).toContainText('512');
    await expect(page.getByTitle('Bedrooms')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Build' })).toBeVisible();
    await shot(page, 'look-build');

    // Sold: what it sold for and when, no inspections or auction, "Make an offer".
    await sql`update listing set status = 'sold', sold_price = 840000, sold_date = '2026-12-15T00:00:00+11:00', property_type = null, land_area_sqm = null where id = ${id}`;
    await fresh(page, id);
    await expect(main).toHaveAttribute('data-look', 'sold');
    await expect(page.getByTestId('listing-price')).toHaveText('$840,000');
    await expect(page.getByText('Sold on 15 December 2026')).toBeVisible();
    await expect(page.getByRole('heading', { name: /inspections$/ })).toHaveCount(0);
    // ADR 0137: a sold home offers a private offer to the agency that sold it.
    await expect(page.getByTestId('agency-card').getByRole('link', { name: 'Make an offer' })).toBeVisible();
    await shot(page, 'look-sold');
  } finally {
    const b = before!;
    await sql`delete from inspection where listing_id = ${id}`;
    await sql`update listing set channel = ${b.channel}, status = ${b.status}, rent_pw = ${b.rent_pw}, available_from = ${b.available_from},
      auction_date = ${b.auction_date}, auction_estimate = ${b.auction_estimate}, property_type = ${b.property_type},
      land_area_sqm = ${b.land_area_sqm}, sold_price = ${b.sold_price}, sold_date = ${b.sold_date} where id = ${id}`;
    await sql.end();
  }
});
