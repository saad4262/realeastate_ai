// DETAIL-PAGES-PLAN step 4: the search sidebar is Popular in X, Cheapest in X and Suburbs near X; no ads, no agents panel.
import { expect, test } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';

test('the sidebar shows the cheapest priced home, and a home saved this fortnight as popular', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const w = world();
  const sql = sqlClient();
  const search = `${urls.web}/search?channel=sale&loc=Richmond%7CVIC%7C3121`;
  const popular = page.getByTestId('picks-popular');
  const cheapest = page.getByTestId('picks-cheapest');
  const mine = `1 E2E Street`;
  try {
    await sql`insert into shortlist (user_id, listing_id) values (${w.a.owner.id}, ${w.a.liveListingId}) on conflict do nothing`;
    // The panels are cached for five minutes behind the listings tag; clear it as a publish does.
    await page.request.post(`${urls.web}/api/revalidate`, { headers: { 'x-revalidate-secret': process.env.REVALIDATE_SECRET ?? '' }, data: {} });
    await page.goto(search);
    await expect(page.getByRole('heading', { name: 'Popular in Richmond' })).toBeVisible();
    await expect(popular.getByRole('link', { name: new RegExp(mine) })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Cheapest in Richmond' })).toBeVisible();
    await expect(cheapest.getByRole('link').first()).toBeVisible();
    await expect(page.getByText('Agents listing in Richmond')).toHaveCount(0);
    await expect(page.getByText(/^About Richmond: /)).toHaveCount(0);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/search-sidebar.png` });
  } finally {
    await sql`delete from shortlist where user_id = ${w.a.owner.id} and listing_id = ${w.a.liveListingId}`;
    await sql.end();
  }
});
