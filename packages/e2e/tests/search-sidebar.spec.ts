// The search's right column (2026-12-21, the user): three ad slots only. Popular, Cheapest, Suburbs near and the agents
// panel were taken off the page (their code stays in sidebar.tsx, not rendered).
import { expect, test } from '@playwright/test';
import { urls } from '../playwright.config';

test('the right column is the three ad slots, and none of the old panels', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${urls.web}/search?channel=sale&loc=Richmond%7CVIC%7C3121`);
  const ads = page.getByRole('complementary', { name: 'Advertisements' });
  await expect(ads).toBeVisible();
  await expect(ads.locator('[data-ad-slot]')).toHaveCount(3);
  await expect(page.getByRole('heading', { name: 'Popular in Richmond' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Cheapest in Richmond' })).toHaveCount(0);
  await expect(page.getByText('Agents listing in Richmond')).toHaveCount(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/search-sidebar.png` });
});
