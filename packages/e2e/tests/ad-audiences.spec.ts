// ADR 0116 in the console: the owner records a contact's ad-audience consent on the profile, and sees Settings →
// Ad audiences; an agent gets neither the settings nor the download.
import { expect, test } from '@playwright/test';
import { world } from '../fixture';
import { urls } from '../playwright.config';
import { signIn } from './helpers';

test('the owner records ad-audience consent on a contact and opens Ad audiences; an agent cannot download', async ({ page }) => {
  const w = world();
  await signIn(page, urls.agency, w.a.owner.email);
  // The CRM workspace keeps consent on Personal Details.
  await page.goto(`${urls.agency}/customers/${w.a.contactId}?tab=details`);
  const row = page.getByRole('group', { name: 'Ad audiences' });
  await row.getByRole('button', { name: 'Record consent' }).click();
  await row.getByRole('textbox', { name: 'How they agreed' }).fill('Ticked the box on the appraisal form');
  await row.getByRole('button', { name: 'Record' }).click();
  await expect(page.getByText(/Agreed .* — Ticked the box on the appraisal form/)).toBeVisible();

  await page.goto(`${urls.agency}/settings/ads`);
  await expect(page.getByRole('heading', { name: 'Meta Conversions API' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Download for Google Ads' })).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, urls.agent, w.a.agent.email);
  const res = await page.request.get(`${urls.agent}/api/ad-audience/google`, { maxRedirects: 0 });
  expect(res.status()).toBe(403);
});
