// ADR 0081 / 0124: a listing's Inspections & Auction tab keeps open homes and the auction apart — each its own time, one
// auction at most, no overlaps — and the listing's auction date follows the auction row; the public page shows both.
import { expect, test, type Page } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { signIn } from './helpers';

async function ownLive(n: number): Promise<string> {
  const w = world();
  const sql = sqlClient();
  try {
    const [p] = await sql`insert into property (street_number, street, suburb, postcode, state, formatted_address, property_type, bedrooms)
      values (${String(n)}, 'E2E Court', 'Richmond', '3121', 'VIC', ${`${n} E2E Court, Richmond VIC 3121`}, 'house', 3) returning id`;
    const [l] = await sql`insert into listing (property_id, agency_id, channel, status, headline, price_display, price_from, published_at)
      values (${p!.id}, ${w.a.agencyId}, 'sale', 'live', ${`E2E court ${n} ${w.tag}`}, '$910,000', 910000, now()) returning id`;
    await sql`insert into listing_agent (listing_id, user_id, role, snapshot_name, snapshot_phone, snapshot_email)
      values (${l!.id}, ${w.a.agent.id}, 'lead', 'E2E Agent', '0400 000 000', ${w.a.agent.email})`;
    return l!.id as string;
  } finally {
    await sql.end();
  }
}

type Times = { kinds: string[]; auctionDate: string | null; auctionStart: string | null };
async function times(id: string): Promise<Times> {
  const sql = sqlClient();
  try {
    const rows = await sql`select kind::text as kind, starts_at from inspection where listing_id = ${id} order by starts_at`;
    const [l] = await sql`select auction_date from listing where id = ${id}`;
    const auction = rows.find((r) => r.kind === 'auction');
    return {
      kinds: rows.map((r) => r.kind as string),
      auctionDate: l?.auction_date ? new Date(l.auction_date as string).toISOString() : null,
      auctionStart: auction ? new Date(auction.starts_at as string).toISOString() : null,
    };
  } finally {
    await sql.end();
  }
}

/** Pick the kind, the start and 30 minutes, and send — retried until React has wired the form (dev server). */
async function addTime(page: Page, kind: 'Open home' | 'Auction', start: string) {
  const form = page.getByRole('form', { name: 'Add a time' });
  if (!(await form.isVisible())) await page.getByRole('button', { name: 'Add a time' }).click();
  await form.getByRole('button', { name: kind, exact: true }).click();
  await expect(form.getByRole('button', { name: kind, exact: true })).toHaveAttribute('aria-pressed', 'true', { timeout: 5_000 });
  await form.locator('#open-home-start').fill(start);
  await form.getByRole('button', { name: '30', exact: true }).click();
  await form.getByRole('button', { name: 'Add this time' }).click();
}

async function publicPage(page: Page, id: string) {
  await page.request.post(`${urls.web}/api/revalidate`, { headers: { 'x-revalidate-secret': process.env.REVALIDATE_SECRET ?? '' }, data: { listingId: id } });
  await page.goto(`${urls.web}/listing/${id}`);
}

test('an open home and an auction are set apart; one auction only, no overlap; the auction date follows; the public page shows both', async ({ page }) => {
  const w = world();
  const id = await ownLive(41);
  await signIn(page, urls.agency, w.a.owner.email);
  await page.goto(`${urls.agency}/live-listings/${id}/edit?tab=open_homes`);
  await expect(page.getByRole('form', { name: 'Add a time' })).toBeVisible({ timeout: 90_000 });

  // 1. An open home, 10:00 on the coming Saturday.
  await expect(async () => {
    if ((await times(id)).kinds.length === 0) await addTime(page, 'Open home', '10:00');
    await expect.poll(async () => (await times(id)).kinds, { timeout: 10_000 }).toEqual(['open']);
  }).toPass({ timeout: 120_000 });
  expect((await times(id)).auctionDate).toBeNull();

  // 2. The auction, 13:00 the same day: its own row, and the listing's auction date is its start.
  await expect(page.locator('li', { hasText: 'Open home' }).first()).toBeVisible({ timeout: 60_000 });
  await addTime(page, 'Auction', '13:00');
  await expect.poll(async () => (await times(id)).kinds, { timeout: 60_000 }).toEqual(['open', 'auction']);
  const t = await times(id);
  expect(t.auctionDate).toBe(t.auctionStart);

  // 3. A second auction is refused, naming the first.
  await expect(page.locator('li', { hasText: 'Auction' }).first()).toBeVisible({ timeout: 60_000 });
  await addTime(page, 'Auction', '15:00');
  await expect(page.getByRole('alert').filter({ hasText: /already has an auction/ })).toBeVisible({ timeout: 60_000 });

  // 4. An open home over the auction's half hour is refused as an overlap.
  await addTime(page, 'Open home', '13:15');
  await expect(page.getByRole('alert').filter({ hasText: /overlaps the auction/ })).toBeVisible({ timeout: 60_000 });
  expect((await times(id)).kinds).toEqual(['open', 'auction']);
  await page.getByRole('form', { name: 'Add a time' }).getByRole('button', { name: 'Cancel' }).click();

  // 5. The public page: the open home under inspections, the auction in its own block, each at its own time.
  await publicPage(page, id);
  await expect(page.getByRole('heading', { name: '41 E2E Court inspections' })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText('From 10:00–10:30 am')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Attend the auction' })).toBeVisible();
  await expect(page.getByText('Starts 1:00 pm')).toBeVisible();

  // 6. The auction moved to 14:00: the listing's date moves with it.
  await page.goto(`${urls.agency}/live-listings/${id}/edit?tab=open_homes`);
  const auctionRow = page.locator('li', { hasText: 'Auction' }).first();
  await expect(async () => {
    await auctionRow.getByRole('button', { name: 'Edit' }).click({ timeout: 5_000 });
    await expect(page.getByRole('form', { name: 'Change this time' })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
  const before = (await times(id)).auctionStart;
  await page.getByRole('form', { name: 'Change this time' }).locator('#open-home-start').fill('14:00');
  await page.getByRole('form', { name: 'Change this time' }).getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await times(id)).auctionStart, { timeout: 60_000 }).not.toBe(before);
  const moved = await times(id);
  expect(moved.auctionDate).toBe(moved.auctionStart);
  expect(new Date(moved.auctionStart!).getTime() - new Date(before!).getTime()).toBe(3_600_000);
  await publicPage(page, id);
  await expect(page.getByText('Starts 2:00 pm')).toBeVisible({ timeout: 90_000 });
  await page.goto(`${urls.agency}/live-listings/${id}/edit?tab=open_homes`);

  // 7. The auction removed: the open home stays, the listing has no auction date, the public block goes.
  await expect(async () => {
    await auctionRow.getByRole('button', { name: 'Remove' }).first().click({ timeout: 5_000 });
    await expect(auctionRow.getByText('Remove this time?')).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
  await page.locator('li', { hasText: 'Auction' }).getByRole('button', { name: 'Remove' }).last().click();
  await expect.poll(async () => (await times(id)).kinds, { timeout: 60_000 }).toEqual(['open']);
  expect((await times(id)).auctionDate).toBeNull();
  await publicPage(page, id);
  await expect(page.getByText('From 10:00–10:30 am')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole('heading', { name: 'Attend the auction' })).toHaveCount(0);
});

test('a rental offers open homes and appointments, and no auction', async ({ page }) => {
  const w = world();
  const id = await ownLive(42);
  const sql = sqlClient();
  try {
    await sql`update listing set channel = 'rent', rent_pw = 750, price_display = null, price_from = null where id = ${id}`;
  } finally {
    await sql.end();
  }
  await signIn(page, urls.agency, w.a.owner.email);
  await page.goto(`${urls.agency}/live-listings/${id}/edit?tab=open_homes`);
  const form = page.getByRole('form', { name: 'Add a time' });
  await expect(form).toBeVisible({ timeout: 90_000 });
  await expect(form.getByRole('button', { name: 'Open home', exact: true })).toBeVisible();
  await expect(form.getByRole('button', { name: 'By appointment', exact: true })).toBeVisible();
  await expect(form.getByRole('button', { name: 'Auction', exact: true })).toHaveCount(0);
  await expect(page.getByText(/leased, not auctioned/)).toBeVisible();
});
