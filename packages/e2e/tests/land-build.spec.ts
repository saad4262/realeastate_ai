// ADR 0127: the listing form's Buy / Rent / Land cards, and the Build tab finding land plots.
import { expect, test } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { signIn } from './helpers';

test('Land asks for its size first, hides the rooms, and saves a sale typed land', async ({ page }) => {
  const w = world();
  await signIn(page, urls.agency, w.a.owner.email);
  await page.goto(`${urls.agency}/live-listings/new`);
  await page.getByRole('button', { name: /^Land/ }).click();
  await expect(page.locator('#bedrooms')).toHaveCount(0);
  await expect(page.locator('#propertyType option')).toHaveText(['Residential land', 'Acreage']);
  // Land takes its size in m², ha or acres (ADR 0127 amended), so the label carries no unit.
  await expect(page.getByLabel('Land size', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Land size unit')).toBeVisible();
  await expect(page.locator('#isNewBuild')).toHaveCount(0);

  await page.locator('#streetNumber').fill('7');
  await page.locator('#street').fill('E2E Plot Road');
  await page.getByLabel('Suburb *').fill('Richmond');
  await page.keyboard.press('Escape');
  await page.locator('#state').selectOption('VIC');
  await page.locator('#postcode').fill('3121');
  await page.locator('#landAreaSqm').fill('512');
  await page.locator('#headline').fill(`E2E land ${w.tag}`);
  await page.locator('#priceDisplay').fill('$420,000');
  await page.getByRole('button', { name: 'Save as draft' }).click();
  await expect(page).toHaveURL(/\/live-listings\/[0-9a-f-]{36}\/edit/, { timeout: 90_000 });

  const id = page.url().match(/live-listings\/([0-9a-f-]{36})/)![1]!;
  const sql = sqlClient();
  const [row] = await sql`
    select l.channel, lower(coalesce(l.property_type, p.property_type)) as type,
           coalesce(l.land_area_sqm, p.land_area_sqm)::int as land, l.agency_id
    from listing l join property p on p.id = l.property_id where l.id = ${id}`.finally(() => sql.end());
  expect(row).toMatchObject({ channel: 'sale', type: 'land', land: 512, agency_id: w.a.agencyId });

  // Reopened, the form reads the kind back from what was stored.
  await page.goto(`${urls.agency}/live-listings/${id}/edit?tab=details`);
  await expect(page.getByRole('button', { name: /^Land/ })).toHaveAttribute('aria-pressed', 'true');
});

test('a land plot for sale shows in Build; the same home typed a house does not', async ({ page }) => {
  const w = world();
  const sql = sqlClient();
  // By its link: the card shows the address, not the headline.
  const card = page.locator('article:visible').filter({ has: page.locator(`a[href*="/listing/${w.a.liveListingId}"]`) });
  const build = `${urls.web}/search?channel=sale&new=1&loc=Richmond%7CVIC%7C3121`;
  /** Reloads until the 30-second search cache agrees. */
  const inBuild = (want: boolean) =>
    expect.poll(async () => {
      await page.goto(build);
      return (await card.count()) > 0;
    }, { timeout: 120_000, intervals: [5_000] }).toBe(want);

  const [before] = await sql`select property_type, is_new_build from listing where id = ${w.a.liveListingId}`;
  try {
    await sql`update listing set property_type = 'house', is_new_build = false where id = ${w.a.liveListingId}`;
    await inBuild(false);
    await sql`update listing set property_type = 'land' where id = ${w.a.liveListingId}`;
    await inBuild(true);
  } finally {
    await sql`update listing set property_type = ${before!.property_type}, is_new_build = ${before!.is_new_build} where id = ${w.a.liveListingId}`;
    await sql.end();
  }
});
