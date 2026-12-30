// ADR 0147: the platform admin sets an ad slot on /site-ads, and the public /search shows that ad, linked; the slot
// shows its "AD n" placeholder again once it is taken off. Leaves site_ad and the uploaded file as it found them.
import { expect, test } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { passwordSession, useSession } from './helpers';

const admin = process.env.E2E_ADMIN ?? 'http://admin.lvh.me:3001';
// A 40×16 crimson PNG; the page redraws it before upload.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAACgAAAAQCAIAAADrtar6AAAAIElEQVR4nGO4I2IzIIhh1OJRi0ctHrV41OJRi0cthiEALdruHwfQmU8AAAAASUVORK5CYII=',
  'base64',
);

test('an ad the admin puts live in slot 1 is what /search shows, and taking it off brings back the placeholder', async ({
  page,
  context,
}) => {
  const w = world();
  const sql = sqlClient();
  const before = await sql`select * from site_ad`;
  const link = `https://example.com/e2e-${w.tag}`;
  try {
    await sql`delete from site_ad where slot = 1`;
    await useSession(context, admin, await passwordSession(w.admin.email));
    await page.goto(`${admin}/site-ads`);
    const slot = page.getByRole('form', { name: /AD 1/ });
    await slot
      .getByLabel(/^Image/)
      .setInputFiles({ name: 'ad.png', mimeType: 'image/png', buffer: PNG });
    await expect(slot.getByText('Image uploaded.')).toBeVisible();
    await slot.getByLabel(/^Link/).fill(link);
    await slot.getByLabel(/^Alt text/).fill('E2E advert');
    await slot.getByLabel('Live on the site').check();
    await slot.getByRole('button', { name: 'Save' }).click();
    await expect(slot.getByText('Saved. It is live on the site.')).toBeVisible();
    if (process.env.SHOTS)
      await page.screenshot({ path: `${process.env.SHOTS}/site-ads-admin.png`, fullPage: true });
    const [row] = await sql`select image_key, link_url, live from site_ad where slot = 1`;
    expect(row).toMatchObject({ link_url: link, live: true });
    expect(row!.image_key).toMatch(/^ads\//);
    const [audit] =
      await sql`select 1 from platform_action where admin_user_id = ${w.admin.id} and action = 'site_ad_saved'`;
    expect(audit).toBeTruthy();

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${urls.web}/search?channel=sale&loc=Richmond%7CVIC%7C3121`);
    const ads = page.getByRole('complementary', { name: 'Advertisements' });
    await expect(ads.locator('[data-ad-slot]')).toHaveCount(3);
    await expect(ads.getByRole('link', { name: 'E2E advert' })).toHaveAttribute('href', link);
    await expect
      .poll(() =>
        ads
          .getByRole('img', { name: 'E2E advert' })
          .evaluate((i: HTMLImageElement) => i.naturalWidth),
      )
      .toBeGreaterThan(0);
    await expect(ads.getByText('AD 2')).toBeVisible();
    if (process.env.SHOTS)
      await page.screenshot({ path: `${process.env.SHOTS}/site-ads-search.png` });

    await page.goto(`${admin}/site-ads`);
    await slot.getByLabel('Live on the site').uncheck();
    await slot.getByRole('button', { name: 'Save' }).click();
    await expect(slot.getByText('Saved. The slot shows its placeholder.')).toBeVisible();
    await page.goto(`${urls.web}/sold?loc=Richmond%7CVIC%7C3121`);
    await expect(
      page.getByRole('complementary', { name: 'Advertisements' }).getByText('AD 1'),
    ).toBeVisible();
  } finally {
    const [made] = await sql`select image_key from site_ad where slot = 1`;
    if (
      made?.image_key &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
    ) {
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      const bucket = process.env.NEXT_PUBLIC_SUPABASE_MEDIA_BUCKET || 'media';
      await fetch(
        `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${bucket}/${made.image_key}`,
        { method: 'DELETE', headers: { apikey: key, authorization: `Bearer ${key}` } },
      );
    }
    await sql`delete from site_ad`;
    for (const r of before) await sql`insert into site_ad ${sql(r as Record<string, unknown>)}`;
    await sql.end();
  }
});
