// DETAIL-PAGES-PLAN step 5: the Find agents cards' buttons send real leads, to the agent or to the agency.
import { expect, test, type Page } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';

async function fill(page: Page, title: string, email: string, street: string) {
  const dialog = page.getByRole('dialog', { name: title });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Name').fill('Ada E2E');
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Number').fill('5');
  await dialog.getByLabel('Street').fill(street);
  await dialog.getByLabel('Suburb').fill('Richmond');
  await dialog.getByLabel('Postcode').fill('3121');
  await dialog.getByRole('button', { name: 'Send' }).click();
  await expect(dialog).toBeHidden({ timeout: 60_000 });
}

test('an appraisal from an agent card reaches that agent; an enquiry from an agency card reaches the agency', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const w = world();
  const sql = sqlClient();
  const emailA = `appraisal-${w.tag}@e2e.test`;
  const emailB = `enquiry-${w.tag}@e2e.test`;
  try {
    await page.goto(`${urls.web}/agents?q=${encodeURIComponent(`E2E a ${w.tag}`)}`);
    const card = page.locator('article', { hasText: 'E2E Agent' });
    await card.getByRole('button', { name: 'Request a free appraisal' }).click();
    await fill(page, 'Request a free appraisal', emailA, 'E2E Appraisal Road');
    await expect(card.getByRole('button', { name: 'Appraisal requested' })).toBeVisible();
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/agents-agent.png`, fullPage: true });

    await page.goto(`${urls.web}/agents?view=agency&q=${encodeURIComponent(`E2E a ${w.tag}`)}`);
    const agency = page.locator('article', { hasText: `E2E a ${w.tag}` });
    await agency.getByRole('button', { name: 'Enquire' }).click();
    await fill(page, 'Enquire', emailB, 'E2E Enquiry Road');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/agents-agency.png`, fullPage: true });

    const rows = await sql`select email, kind, agency_id, assigned_to, listing_id, source from lead where email in (${emailA}, ${emailB}) order by email`;
    expect(rows).toEqual([
      { email: emailA, kind: 'appraisal', agency_id: w.a.agencyId, assigned_to: w.a.agent.id, listing_id: null, source: 'website' },
      { email: emailB, kind: 'enquiry', agency_id: w.a.agencyId, assigned_to: null, listing_id: null, source: 'website' },
    ]);
  } finally {
    // The visitor's address became a property no e2e agency lists, so teardown would not find it.
    const props = await sql`select property_id from lead where email in (${emailA}, ${emailB})`;
    await sql`delete from lead where email in (${emailA}, ${emailB})`;
    for (const p of props) await sql`delete from property p where p.id = ${p.property_id} and p.street like 'E2E %'
      and not exists (select 1 from lead l where l.property_id = p.id) and not exists (select 1 from listing l where l.property_id = p.id)`;
    await sql.end();
  }
});
