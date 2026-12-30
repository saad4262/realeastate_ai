// ADR 0124: a new listing opens on its Open homes tab; the estimated auction price is saved and shown beside an auction in search.
import { expect, test } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { signIn } from './helpers';

test('a new listing is saved with its auction estimate and opens on the Open homes tab', async ({ page }) => {
  const w = world();
  await signIn(page, urls.agency, w.a.owner.email);
  await page.goto(`${urls.agency}/live-listings/new`);
  await page.locator('#streetNumber').fill('3');
  await page.locator('#street').fill('E2E Street');
  await page.getByLabel('Suburb *').fill('Richmond');
  await page.keyboard.press('Escape');
  await page.locator('#state').selectOption('VIC');
  await page.locator('#postcode').fill('3121');
  await page.locator('#headline').fill(`E2E auction ${w.tag}`);
  await page.locator('#priceDisplay').fill('Auction');
  await page.locator('#auctionEstimate').fill('715000');
  await page.getByRole('button', { name: 'Save as draft' }).click();

  await expect(page).toHaveURL(/\/live-listings\/[0-9a-f-]{36}\/edit\?tab=open_homes/, { timeout: 90_000 });
  await expect(page.getByText(/An Open home time puts this home in the public Inspections search/)).toBeVisible();
  const id = page.url().match(/live-listings\/([0-9a-f-]{36})/)![1]!;
  const sql = sqlClient();
  try {
    const [row] = await sql`select auction_estimate::text as e, agency_id from listing where id = ${id}`;
    expect(row).toMatchObject({ e: '715000.00', agency_id: w.a.agencyId });
  } finally {
    // Gone again: data-export (DA4) expects agency A's book to be the world's live listing and draft.
    await sql`delete from listing where id = ${id}`;
    await sql.end();
  }
});

test('the estimate shows beside an auction still to come, and not once it has passed', async ({ page }) => {
  const w = world();
  const sql = sqlClient();
  // By this run's tag: the search cache can hold an earlier run's results for 30 seconds.
  // By its link: the card shows the address, not the headline.
  const card = page.locator('article:visible').filter({ has: page.locator(`a[href*="/listing/${w.a.liveListingId}"]`) });
  const search = `${urls.web}/search?channel=sale&loc=Richmond%7CVIC%7C3121`;
  /** What the card says about an auction, reloading until the 30-second search cache has the change. */
  const shown = (url: string, want: RegExp) =>
    expect.poll(async () => {
      await page.goto(url);
      return (await card.count()) ? card.innerText() : '';
    }, { timeout: 120_000, intervals: [5_000] }).toMatch(want);
  // Put back after: leads-board reads an enquiry on this listing as an auction lead while it has an auction date.
  const [before] = await sql`select auction_date, auction_estimate from listing where id = ${w.a.liveListingId}`;
  try {
    await sql`update listing set auction_date = now() + interval '3 days', auction_estimate = 650000 where id = ${w.a.liveListingId}`;
    await shown(`${search}&view=auctions`, /Property reserve price:\s*\$650,000/);

    // Past: the List card shows neither the auction nor the estimate.
    await sql`update listing set auction_date = now() - interval '3 days' where id = ${w.a.liveListingId}`;
    await expect.poll(async () => {
      await page.goto(search);
      return (await card.count()) ? /Property reserve price|Auction /.test(await card.innerText()) : null;
    }, { timeout: 120_000, intervals: [5_000] }).toBe(false);
  } finally {
    await sql`update listing set auction_date = ${before!.auction_date}, auction_estimate = ${before!.auction_estimate} where id = ${w.a.liveListingId}`;
    await sql.end();
  }
});
