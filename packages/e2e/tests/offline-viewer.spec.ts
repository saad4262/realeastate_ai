// ADR 0108, TEST-PLAN DF1–DF8: the offline viewer in real browsers (Chromium and WebKit), opened from file:// with
// no server: its own CSP must let its script and style run (a wrong hash shows as a "Refused to" console message)
// and stop every request; data shows as text, never as HTML; big lists scroll; photos come from the photos zip.
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

type PlaywrightLib = Parameters<Parameters<typeof test>[2]>[0]['playwright'];
import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { VIEWER_HTML } from '../../core/src/exports/viewer/viewer.generated';

const ROOT = 'LocalAgentHub-backup-harbour-realty-2026-11-28';
// The smallest JPEG that is what it says it is (as data-export.spec.ts).
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
const csv = (headers: string[], rows: string[][]) => `﻿${[headers, ...rows].map((r) => r.map(q).join(',')).join('\r\n')}\r\n`;
const XSS = '<img src=x onerror="window.__pwned=1">';

function fixture(): { dir: string; zip: string; photos: string; folder: string } {
  const dir = mkdtempSync(join(tmpdir(), 'viewer-'));
  const customers = [
    ['Zoë Müller', 'zoe@x.test', '0400 000 001', '1 Test St', 'Richmond', 'VIC', '3121', 'buyer', 'sam@agency.test', '', '', 'c-zoe', 'manual', '', '2026-01-01T00:00:00.000Z', 'vip'],
    [XSS, 'xss@x.test', '', '', 'Carlton', 'VIC', '3053', '', '', '', '', 'c-xss', 'manual', '', '2026-01-02T00:00:00.000Z', ''],
    ['Archie Old', 'archie@x.test', '', '', '', '', '', '', '', '', '', 'c-old', 'manual', 'yes', '2025-01-01T00:00:00.000Z', ''],
    ...Array.from({ length: 2000 }, (_, i) => [`Bulk Person ${String(i).padStart(4, '0')}`, `bulk${i}@x.test`, '', '', 'Hawthorn', 'VIC', '3122', '', '', '', '', `c-${i}`, 'import', '', '2026-02-01T00:00:00.000Z', '']),
  ];
  const files: Zippable = {
    [`${ROOT}/manifest.json`]: strToU8(JSON.stringify({ format: 1, kind: 'localagenthub-backup', as_of: '2026-11-28T09:00:00.000Z', prepared_at: '2026-11-28T09:05:00.000Z', agency: { name: 'Harbour Realty', since: '2025-01-01T00:00:00.000Z' }, prepared_for: { name: 'Olga', email: 'olga@x.test' }, scope: 'agency', time_zone: 'Australia/Melbourne', files: {} })),
    [`${ROOT}/README.txt`]: strToU8('LocalAgentHub backup'),
    [`${ROOT}/viewer.html`]: strToU8(VIEWER_HTML),
    [`${ROOT}/csv/customers.csv`]: strToU8(csv(['name', 'email', 'phone', 'address', 'suburb', 'state', 'postcode', 'roles', 'assigned_email', 'next_action', 'next_action_date', 'id', 'source', 'archived', 'created_at', 'tags'], customers)),
    [`${ROOT}/csv/notes.csv`]: strToU8(csv(['contact_name', 'contact_email', 'body', 'private', 'author_email', 'created_at', 'updated_at', 'id', 'contact_id'], [
      ['Zoë Müller', 'zoe@x.test', 'Wants a 3-bed near the station.\nCall after 5.', '', 'sam@agency.test', '2026-03-01T00:00:00.000Z', '', 'n-1', 'c-zoe'],
      [XSS, 'xss@x.test', `<script>window.__pwned=2</script>${XSS}`, '', 'sam@agency.test', '2026-03-01T00:00:00.000Z', '', 'n-2', 'c-xss'],
    ])),
    [`${ROOT}/csv/emails.csv`]: strToU8(csv(['subject', 'direction', 'status', 'from_email', 'from_name', 'to_emails', 'text', 'contact_email', 'sent_by', 'created_at', 'id', 'thread_id', 'lead_id'], [['Inspection Saturday', 'in', 'received', 'zoe@x.test', 'Zoë', 'sam@agency.test', 'See you there. https://evil.test/track.png', 'zoe@x.test', '', '2026-03-02T00:00:00.000Z', 'e-1', 't-1', '']])),
    [`${ROOT}/csv/leads.csv`]: strToU8(csv(['kind', 'status', 'name', 'email', 'phone', 'message', 'offer_amount', 'address', 'suburb', 'state', 'postcode', 'listing_id', 'assigned_email', 'ai_intent', 'ai_urgency', 'id', 'contact_id', 'created_at'], [['offer', 'new', 'Zoë Müller', 'zoe@x.test', '', 'Offer of 905k', '905000', '14 Henry Street', 'Pakenham', 'VIC', '3810', 'l-1', '', '', '', 'ld-1', 'c-zoe', '2026-03-03T00:00:00.000Z']])),
    [`${ROOT}/csv/listings.csv`]: strToU8(csv(['external_id', 'unit', 'street_number', 'street', 'suburb', 'state', 'postcode', 'property_type', 'bedrooms', 'status', 'channel', 'price_display', 'agent_emails', 'headline', 'description', 'id', 'created_at'], [['AG-1', '', '14', 'Henry Street', 'Pakenham', 'VIC', '3810', 'house', '4', 'live', 'sale', 'Offers over $780,000', 'sam@agency.test', 'Family home', 'Four bedrooms.', 'l-1', '2026-01-05T00:00:00.000Z']])),
    [`${ROOT}/csv/photos.csv`]: strToU8(csv(['listing_id', 'kind', 'file', 'caption', 'main', 'order', 'id'], [['l-1', 'photo', 'photos/l-1/p-1.jpg', 'Front', 'yes', '0', 'p-1']])),
    [`${ROOT}/csv/deals.csv`]: strToU8(csv(['address', 'suburb', 'state', 'postcode', 'stage', 'status', 'agent_email', 'vendor_name', 'vendor_email', 'buyer_name', 'buyer_email', 'sale_price', 'commission_basis', 'commission_rate', 'id', 'listing_id', 'created_at', 'vendor_contact_id', 'buyer_contact_id'], [['14 Henry Street, Pakenham', 'Pakenham', 'VIC', '3810', 'contract', 'open', 'sam@agency.test', 'Vic Vendor', '', 'Zoë Müller', 'zoe@x.test', '905000', 'percent', '2.2', 'd-1', 'l-1', '2026-03-04T00:00:00.000Z', '', 'c-zoe']])),
    [`${ROOT}/csv/appointments.csv`]: strToU8(csv(['title', 'kind', 'type', 'status', 'starts_at', 'ends_at', 'timezone', 'contact_name', 'contact_email', 'address', 'agent_email', 'location', 'meeting_url', 'notes', 'outcome', 'id', 'contact_id', 'created_at'], [['Second inspection', 'client', 'inspection', 'scheduled', '2026-12-05 10:00', '2026-12-05 10:30', 'Australia/Melbourne', 'Zoë Müller', 'zoe@x.test', '14 Henry Street, Pakenham', 'sam@agency.test', '', 'javascript:alert(1)', '', '', 'a-1', 'c-zoe', '2026-03-05T00:00:00.000Z']])),
  };
  const zip = join(dir, `${ROOT}.zip`);
  const photos = join(dir, `${ROOT}-photos-1.zip`);
  writeFileSync(zip, zipSync(files));
  writeFileSync(photos, zipSync({ [`${ROOT}/photos/l-1/p-1.jpg`]: new Uint8Array(JPEG) }));
  // The same backup, extracted: one folder, as a member gets on their computer.
  const folder = join(dir, 'extracted');
  for (const [path, bytes] of [...Object.entries(unzipSync(zipSync(files))), [`${ROOT}/photos/l-1/p-1.jpg`, new Uint8Array(JPEG)] as const]) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), bytes);
  }
  writeFileSync(join(dir, 'viewer.html'), VIEWER_HTML);
  return { dir, zip, photos, folder: join(folder, ROOT) };
}

/** Every request the page makes, and every console line: a CSP refusal of our own script or style is a failure. */
function watch(page: Page) {
  const requests: string[] = [];
  const refused: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('console', (m) => /refused|content security policy|csp/i.test(m.text()) && refused.push(m.text()));
  page.on('pageerror', (e) => refused.push(`page error: ${e.message}`));
  page.on('dialog', (d) => {
    refused.push(`a dialog opened: ${d.message()}`);
    void d.dismiss();
  });
  return { requests, refused };
}

for (const browserName of ['chromium', 'webkit'] as const) {
  test.describe(`offline viewer in ${browserName}`, () => {
    // Each engine launched here (a describe cannot switch the configured browser); closed after each test.
    let open: { close: () => Promise<void> } | null = null;
    const pageIn = async (playwright: PlaywrightLib): Promise<Page> => {
      const browser = await playwright[browserName].launch();
      open = browser;
      return browser.newPage();
    };
    test.afterEach(async () => {
      await open?.close();
      open = null;
    });

    test('DF1–DF6: opens a backup from file:// with no network; text stays text; lists, history, photos', async ({ playwright }) => {
      const page = await pageIn(playwright);
      const f = fixture();
      const w = watch(page);
      await page.goto(`file://${join(f.dir, 'viewer.html')}`);
      await expect(page.getByRole('heading', { name: 'Open your backup' })).toBeVisible();
      // DF2: the page itself cannot reach out.
      const blocked = await page.evaluate(() => fetch('https://example.com/x').then(() => 'reached', () => 'blocked'));
      expect(blocked).toBe('blocked');
      w.refused.length = 0; // that refusal was ours to cause

      await page.locator('#pick-zip').setInputFiles([f.zip, f.photos]);
      await expect(page.getByText('OFFLINE COPY · READ-ONLY')).toBeVisible();
      await expect(page.getByText(/Data as of 28 Nov 2026/)).toBeVisible();
      await expect(page.getByText('Whole agency')).toBeVisible();
      await expect(page.locator('.stat').filter({ hasText: 'Customers' })).toContainText('2,003');

      // DF3: customers — the archived one hidden by default; 2,000 rows scroll, few are in the page.
      await page.getByRole('button', { name: /^Customers/ }).click();
      await expect(page.getByText('2,002 of 2,003')).toBeVisible();
      expect(await page.locator('.tr').count()).toBeLessThan(120);
      await page.locator('.scroll').evaluate((el) => (el.scrollTop = 40 * 1500));
      await expect(page.getByText('Bulk Person 1497')).toBeVisible();

      // DF4: the hostile name and note are shown as text; nothing ran.
      await page.getByRole('searchbox').fill('xss@x.test');
      await expect(page.getByText('1 of 2,003')).toBeVisible();
      await expect(page.locator('.tr').first()).toContainText('xss@x.test');
      await page.locator('.tr').first().click();
      await expect(page.getByRole('dialog').getByRole('heading', { name: XSS })).toBeVisible();
      await expect(page.getByRole('dialog').getByText('<script>window.__pwned=2</script>', { exact: false })).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
      expect(await page.locator('img[src="x"]').count()).toBe(0);
      await page.keyboard.press('Escape');

      // DF5: a customer's whole history: note, email (by address), offer, appointment, deal (as buyer).
      await page.getByRole('searchbox').fill('zoë');
      await expect(page.locator('.tr').first()).toContainText('Zoë Müller');
      await page.locator('.tr').first().click();
      const d = page.getByRole('dialog');
      await expect(d.getByRole('heading', { name: 'Zoë Müller' })).toBeVisible();
      for (const t of ['Note', 'Email received: Inspection Saturday', 'Offer · 14 Henry Street', 'Second inspection', 'Deal (buyer): 14 Henry Street, Pakenham']) await expect(d.getByText(t, { exact: false }).first()).toBeVisible();
      await expect(d.getByRole('button', { name: 'Everything 5' })).toBeVisible();
      // A link in the data is text, not a link.
      expect(await d.locator('a[href^="http"], a[href^="javascript"]').count()).toBe(0);
      await page.keyboard.press('Escape');

      // DF6: the listing's photo, from the photos zip, as a blob: image that really decoded.
      await page.getByRole('button', { name: /^Listings/ }).click();
      await page.locator('.tr').first().click();
      const img = page.getByRole('dialog').locator('img').first();
      await expect(img).toHaveAttribute('src', /^blob:/);
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);

      expect(w.refused, 'no CSP refusal, page error or dialog').toEqual([]);
      expect(w.requests.filter((u) => !/^(file|blob|data):/.test(u)), 'no request left this computer').toEqual([]);
    });

    test('DF7: the extracted folder opens the same, photos included', async ({ playwright }) => {
      const page = await pageIn(playwright);
      const f = fixture();
      const w = watch(page);
      await page.goto(`file://${join(f.dir, 'viewer.html')}`);
      await page.locator('#pick-folder').setInputFiles(f.folder);
      await expect(page.getByText('OFFLINE COPY · READ-ONLY')).toBeVisible();
      await page.getByRole('button', { name: /^Listings/ }).click();
      await page.locator('.tr').first().click();
      await expect(page.getByRole('dialog').locator('img').first()).toHaveAttribute('src', /^blob:/);
      expect(w.refused).toEqual([]);
      expect(w.requests.filter((u) => !/^(file|blob|data):/.test(u))).toEqual([]);
    });

    test('DF8: a photos zip alone, or not a zip, says what to choose', async ({ playwright }) => {
      const page = await pageIn(playwright);
      const f = fixture();
      await page.goto(`file://${join(f.dir, 'viewer.html')}`);
      await page.locator('#pick-zip').setInputFiles(f.photos);
      await expect(page.getByRole('alert')).toContainText('only photos or documents');
      await page.locator('#pick-zip').setInputFiles({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('not a zip') });
      await expect(page.getByRole('alert')).toContainText('not a zip');
    });
  });
}
