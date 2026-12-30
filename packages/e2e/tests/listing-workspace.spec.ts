// ADR 0139: the workspace's new tabs on real rows — Log Offer, an answer to it, the authority and the listing number.
import { expect, test } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { signIn } from './helpers';

test('an owner logs an offer, counters it, and the answer is recorded with its terms', async ({ page }) => {
  const w = world();
  const id = w.a.liveListingId;
  await signIn(page, urls.agency, w.a.owner.email);

  // The header's Log Offer opens the form on Offers & Transactions.
  await page.goto(`${urls.agency}/live-listings/${id}/edit?tab=overview`);
  await page.getByRole('link', { name: 'Log Offer' }).click();
  await expect(page).toHaveURL(/tab=deal#log-offer/, { timeout: 90_000 });
  await page.locator('#offer-name').fill(`Olivia ${w.tag}`);
  await page.locator('#offer-email').fill(`olivia.${w.tag}@e2e.test`);
  await page.locator('#offer-amount').fill('895000');
  await page.locator('#offer-deposit').fill('10');
  await page.locator('#offer-finance').fill('14');
  await page.getByRole('button', { name: 'Log offer' }).click();
  await expect(page.getByText('Offer logged.')).toBeVisible({ timeout: 90_000 });

  // The offer's own box: the smallest one holding both its line and its buttons. Any number: data-export logs an offer
  // on this listing first when the whole suite runs.
  const row = page.locator('div').filter({ hasText: new RegExp(`Offer #\\d+ · \\$895,000 — Olivia ${w.tag}`) }).filter({ has: page.getByRole('button') }).last();
  await expect(row).toBeVisible();
  await expect(row.getByText(/Subject to finance \(14 days\) · 10% deposit/)).toBeVisible();

  await row.getByRole('button', { name: 'Counter' }).click();
  await row.getByLabel('Counter-offer in dollars').fill('915000');
  await row.getByRole('button', { name: 'Send counter' }).click();
  await expect(row.getByText('Countered at $915,000')).toBeVisible({ timeout: 90_000 });

  const sql = sqlClient();
  try {
    const [o] = await sql`
      select l.kind::text as kind, l.source, l.offer_status, l.offer_counter_amount::int as counter, l.offer_deposit_pct::int as deposit,
             l.offer_finance_days as finance, l.assigned_to, l.status::text as status
      from lead l where l.listing_id = ${id} and l.email = ${`olivia.${w.tag}@e2e.test`}`;
    expect(o).toMatchObject({ kind: 'offer', source: 'manual', offer_status: 'countered', counter: 915000, deposit: 10, finance: 14, assigned_to: w.a.owner.id, status: 'new' });
    const audit = await sql`select action from audit_log where agency_id = ${w.a.agencyId} and action in ('offer_logged', 'offer_responded') order by created_at`;
    expect(audit.map((a) => a.action)).toEqual(['offer_logged', 'offer_responded']);
  } finally {
    await sql.end();
  }

  // The answer and the offer are on Activity.
  await page.goto(`${urls.agency}/live-listings/${id}/edit?tab=activity`);
  await expect(page.getByText(/Offer of \$895,000/).first()).toBeVisible({ timeout: 90_000 });
});

test('a signed authority expiring in ten days is counted on the overview and shown on Listing & Agency', async ({ page }) => {
  const w = world();
  const id = w.a.liveListingId;
  const sql = sqlClient();
  try {
    await sql`update listing set authority_status = 'signed', authority_signed_on = current_date - 80, authority_expires_on = current_date + 10,
      authority_ref = ${`ESA-${w.tag}`} where id = ${id}`;
    const [n] = await sql`select listing_number from listing where id = ${id}`;
    // The insert trigger numbered it; the label is five digits at least.
    expect(n!.listing_number).toBeGreaterThan(0);
    const label = `AL-${String(n!.listing_number).padStart(5, '0')}`;

    await signIn(page, urls.agency, w.a.owner.email);
    await page.goto(`${urls.agency}/live-listings`);
    const kpi = page.locator('div', { has: page.getByText('Expiring Authorities', { exact: true }) }).last();
    await expect(kpi.getByText('1', { exact: true })).toBeVisible({ timeout: 90_000 });

    await page.goto(`${urls.agency}/live-listings/${id}/edit?tab=agency`);
    await expect(page.getByText(/Authority Active · (9|10) days left/)).toBeVisible({ timeout: 90_000 });
    await expect(page.getByText(`ESA-${w.tag}`)).toBeVisible();
    await expect(page.getByText(label).first()).toBeVisible();

    // Found by its number on All Listings.
    await page.goto(`${urls.agency}/live-listings/all?q=${label}`);
    await expect(page.locator('tr', { hasText: label })).toHaveCount(1, { timeout: 90_000 });
  } finally {
    await sql`update listing set authority_status = null, authority_signed_on = null, authority_expires_on = null, authority_ref = null where id = ${id}`;
    await sql.end();
  }
});
