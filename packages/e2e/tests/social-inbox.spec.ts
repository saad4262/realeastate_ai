// ADR 0115: the agency's social inbox. A message to its Page (written straight to the DEV database, as the webhook
// would) is read by the owner, tied to a contact by email, and then shows on that contact; an agent sees no inbox.
import { expect, test } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { signIn } from './helpers';

test.describe('Social inbox (ADR 0115)', () => {
  test.beforeAll(async () => {
    const w = world();
    const sql = sqlClient();
    try {
      const [page] = await sql`insert into social_page (agency_id, platform, external_id, name) values (${w.a.agencyId}, 'facebook', ${`e2e-page-${w.tag}`}, 'E2E Realty Page') returning id`;
      const [who] = await sql`insert into social_identity (agency_id, platform, external_user_id, display_name) values (${w.a.agencyId}, 'facebook', ${`e2e-psid-${w.tag}`}, 'Jamie Seller') returning id`;
      await sql`insert into social_message (agency_id, social_page_id, identity_id, platform, kind, external_id, text, sent_at, intent, intent_status)
        values (${w.a.agencyId}, ${page!.id}, ${who!.id}, 'facebook', 'dm', ${`e2e-mid-${w.tag}`}, 'Thinking of selling our place, can you call me?', now(), 'selling', 'done')`;
    } finally {
      await sql.end();
    }
  });

  test('the owner reads it, ties the sender to a contact by email, and the contact shows it', async ({ page }) => {
    const w = world();
    await signIn(page, urls.agency, w.a.owner.email);
    await page.goto(`${urls.agency}/social`);
    await expect(page.getByRole('heading', { name: 'Social inbox' })).toBeVisible();
    const row = page.getByRole('row').filter({ hasText: 'Thinking of selling our place' });
    await expect(row.getByText('Selling', { exact: true })).toBeVisible();
    await row.getByRole('textbox').fill(`cora.${w.tag}@e2e.test`);
    await row.getByRole('button', { name: 'Tie' }).click();
    await expect(page.getByRole('status')).toContainText('Tied to the contact');
    await page.getByRole('row').filter({ hasText: 'Thinking of selling our place' }).getByRole('link', { name: /Cora/ }).click();
    await expect(page).toHaveURL(/tab=messages/);
    await expect(page.getByText('Thinking of selling our place, can you call me?')).toBeVisible();
  });

  test('a filter by intent, and nobody but owners and admins sees the inbox', async ({ page }) => {
    const w = world();
    await signIn(page, urls.agency, w.a.owner.email);
    await page.goto(`${urls.agency}/social?intent=buying`);
    await expect(page.getByText('No messages read as buying yet')).toBeVisible();
    await page.context().clearCookies();
    await signIn(page, urls.agent, w.a.agent.email);
    await page.goto(`${urls.agent}/social`);
    // The agency console refuses an agent (requireConsoleAccess), sending them to their desk.
    await expect(page).not.toHaveURL(/\/social/);
  });
});
