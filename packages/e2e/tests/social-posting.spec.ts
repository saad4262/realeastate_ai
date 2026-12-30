// ADR 0117 + 0118: the social posting dry run on DEV with INTEGRATIONS_STUB=1 (pretend accounts, the mock publisher): an
// owner connects Facebook Pages and Instagram SEPARATELY, chooses the agency's Page on Social posts, asks the AI for a
// caption (no spend: the skill is off in a new agency), uploads a photo, presses Publish now, and the worker (one pass for
// that post, as the minute tick would) finishes Instagram. An agent connects their OWN Facebook Pages, LinkedIn and
// TikTok, is never offered the agency's Pages, posts a video "Only me" (TikTok unaudited), and cannot open the owner's
// post. The console under test must run with INTEGRATIONS_STUB=1.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { world } from '../fixture';
import { urls } from '../playwright.config';
import { signIn } from './helpers';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
let ownerPostId = '';

/** One pass of the publishing worker for this post (what the minute tick does), after the mock's processing delay. */
async function tick(postId: string, waitMs = 21_000) {
  await new Promise((r) => setTimeout(r, waitMs));
  const out = execFileSync('pnpm', ['--filter', '@repo/smoke', 'exec', 'tsx', 'src/social-worker-once.ts', postId], { cwd: ROOT, env: { ...process.env, INTEGRATIONS_STUB: '1' }, encoding: 'utf8' });
  expect(out).toContain('"stepped"');
}

async function connect(page: Page, cardText: string, own = false) {
  const card = page.locator('article').filter({ has: page.getByText(cardText, { exact: true }) }).filter({ hasText: own ? 'Your own account' : "The agency's account" }).first();
  await card.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByRole('heading', { name: /^Connect / })).toBeVisible();
  await page.getByRole('button', { name: 'Allow' }).click();
  await expect(page.getByRole('status').first()).toContainText('connected');
}

const postIdFrom = (page: Page) => new URL(page.url()).pathname.split('/').pop()!;

test.describe('Social posting (ADR 0117)', () => {
  // A dev server compiles each page on first visit, and every action crosses to Sydney: give the flow room.
  test.setTimeout(480_000);
  test('owner: connect Facebook + a Page, AI draft (gated), photo, Publish now, the worker finishes Instagram', async ({ page }) => {
    const w = world();
    await signIn(page, urls.agency, w.a.owner.email);
    await page.goto(`${urls.agency}/settings/integrations`);
    await connect(page, 'Facebook Pages');
    await connect(page, 'Instagram');
    await page.goto(`${urls.agency}/social-posts?add=agency`);
    await page.getByRole('row').filter({ hasText: 'Test Page (stub)' }).filter({ hasNotText: 'Second' }).getByRole('button', { name: 'Connect' }).click();
    await expect(page.getByRole('status')).toContainText('Page connected');

    await page.goto(`${urls.agency}/social-posts`);
    await page.getByRole('link', { name: 'New post' }).click();
    await expect(page.getByRole('heading', { name: 'New post' })).toBeVisible();
    await page.getByRole('checkbox', { name: /Facebook · Test Page \(stub\)/ }).check();
    await page.getByRole('checkbox', { name: /^Instagram · .*the agency/ }).check();
    await page.locator('select').first().selectOption({ label: '1 E2E Street, Richmond, VIC 3121' });
    await page.getByRole('button', { name: 'Draft with AI' }).click();
    // A new agency has not switched AI listing copy on: refused before any model is asked.
    await expect(page.getByRole('alert').filter({ hasText: /switched off|not set up|could not be drafted/ })).toBeVisible();
    await page.getByRole('textbox', { name: /Caption/ }).fill('Just listed: 1 E2E Street, Richmond. Open home Saturday 10am #Richmond');
    const jpeg = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 600;
      c.height = 400;
      const x = c.getContext('2d')!;
      x.fillStyle = '#2e7d5b';
      x.fillRect(0, 0, 600, 400);
      return c.toDataURL('image/jpeg', 0.9).split(',')[1]!;
    });
    await page.getByLabel('Add photos or a video').setInputFiles({ name: 'front.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') });
    await expect(page.getByRole('button', { name: 'Remove this file' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Preview' })).toBeVisible();
    await page.getByRole('button', { name: 'Publish now' }).click();
    await expect(page).toHaveURL(/\/social-posts\/[0-9a-f-]{36}$/);
    ownerPostId = postIdFrom(page);
    await expect(page.getByRole('row').filter({ hasText: 'Facebook' })).toContainText('posted');
    await expect(page.getByRole('row').filter({ hasText: 'Instagram' })).toContainText('processing');

    await tick(ownerPostId);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Posted' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: 'Instagram' })).toContainText('posted');
  });

  test('agent: LinkedIn + TikTok only (never the agency Pages), a video "Only me", posted; the owner\'s post is not theirs', async ({ page }) => {
    const w = world();
    await signIn(page, urls.agent, w.a.agent.email);
    await page.goto(`${urls.agent}/my-integrations`);
    await connect(page, 'LinkedIn (your profile)', true);
    await connect(page, 'TikTok', true);
    await page.goto(`${urls.agent}/my-social-posts/new`);
    await expect(page.getByRole('checkbox', { name: /Facebook/ })).toHaveCount(0);

    // ADR 0118: their own Facebook Pages — connected, then one chosen; the agency's never offered.
    await page.goto(`${urls.agent}/my-integrations`);
    await connect(page, 'Facebook Pages', true);
    await page.goto(`${urls.agent}/my-social-posts?add=user`);
    await page.getByRole('row').filter({ hasText: 'Test Page (stub)' }).filter({ hasNotText: 'Second' }).getByRole('button', { name: 'Connect' }).click();
    await expect(page.getByRole('status')).toContainText('Page connected');
    await page.goto(`${urls.agent}/my-social-posts/new`);
    await expect(page.getByRole('checkbox', { name: /Facebook/ })).toHaveCount(1);
    await expect(page.getByRole('checkbox', { name: /Facebook/ })).toHaveAccessibleName(/\(yours\)/);
    await page.getByRole('checkbox', { name: /^LinkedIn/ }).check();
    await page.getByRole('checkbox', { name: /^TikTok/ }).check();
    await expect(page.getByText('Posting as')).toContainText('Test TikTok (stub)');
    const privacy = page.getByRole('combobox', { name: 'Who can see this video' });
    await expect(privacy.locator('option:not([disabled])')).toHaveText(['Only me']);
    await privacy.selectOption({ label: 'Only me' });
    await page.getByRole('textbox', { name: /Caption/ }).fill('A quick walk through 1 E2E Street #Richmond');
    // An MP4 header (ftyp) and filler: enough for the server's type check; the mock never decodes it.
    const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.from([0, 0, 2, 0]), Buffer.from('isommp42'), Buffer.alloc(4000)]);
    await page.getByLabel('Add photos or a video').setInputFiles({ name: 'walk.mp4', mimeType: 'video/mp4', buffer: mp4 });
    await expect(page.getByRole('button', { name: 'Remove this file' })).toBeVisible();
    await page.getByRole('button', { name: 'Publish now' }).click();
    await expect(page).toHaveURL(/\/my-social-posts\/[0-9a-f-]{36}$/);
    const id = postIdFrom(page);
    // A video is never uploaded inside the button's request: the first tick starts it, the next finishes it.
    await expect(page.getByRole('row').filter({ hasText: 'TikTok' })).toContainText('waiting');
    await tick(id, 0);
    await page.reload();
    await expect(page.getByRole('row').filter({ hasText: 'TikTok' })).toContainText('processing');
    await tick(id);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Posted' })).toBeVisible();

    if (ownerPostId) {
      await page.goto(`${urls.agent}/my-social-posts/${ownerPostId}`);
      await expect(page.getByText(/not found|could not be found|404/i).first()).toBeVisible();
    }
  });

  // ADR 0119: the Social Media Control skill — switched on, its own chat opened from Skills, a photo attached with the
  // paperclip lands in the private bucket and its key is typed into the message. Nothing is sent: no model is asked.
  test('agent: Social Media Control skill opens its own chat, and the paperclip attaches a photo', async ({ page }) => {
    const w = world();
    await signIn(page, urls.agent, w.a.agent.email);
    await page.goto(`${urls.agent}/my-skills`);
    const sw = page.getByRole('switch', { name: 'Social Media Control' });
    if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await page.reload();
    await page.getByRole('link', { name: /Open Social Media Control chat/ }).click();
    // The skill chat's own welcome: its name as the heading, then "Pick one to start".
    await expect(page.getByRole('heading', { level: 1, name: 'Social Media Control' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Pick one to start' })).toBeVisible();
    const jpeg = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 400;
      c.height = 300;
      c.getContext('2d')!.fillRect(0, 0, 400, 300);
      return c.toDataURL('image/jpeg', 0.9).split(',')[1]!;
    });
    await page.locator('input[type="file"]').setInputFiles({ name: 'front.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') });
    await expect(page.getByRole('textbox', { name: 'Ask the assistant' })).toHaveValue(/^\[photo: posts\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg\]$/);
    await expect(page.getByRole('button', { name: 'Attach photos or a video' })).toBeEnabled();
  });
});
