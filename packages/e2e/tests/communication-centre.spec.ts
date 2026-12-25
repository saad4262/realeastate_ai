// ADR 0135: the Communication Centre, the inbox moved in. Email and a Facebook DM in one list; a reply to the Facebook sender goes out through
// the agency's Page (a `stub-` Page token, so nothing reaches Meta) and is recorded; the client panel and the role and
// likelihood modal; Mark all read; an agent sees only their own and not the agency's Pages. Every row lives in agency A and
// goes with the world at teardown. Nothing here sends an email or a text, or calls a model.
//
// Needs the console started with an INTEGRATION_TOKEN_KEY, and E2E_STUB_PAGE = {"id","enc"}: a Page row id and the stub
// token encrypted for it under that key (see docs/TEST-PLAN.md CC1).
import { expect as base, test, type Page } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { signIn } from './helpers';

const SHOTS = process.env.E2E_SHOTS;
const expect = base.configure({ timeout: 150_000 });
// A click inside the page shows its answer within this, not at the next 60 s poll (the React lost-ping stall, patches/next@15.5.28.patch).
const CLICK_MS = 20_000;
test.setTimeout(900_000);

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/comms-${name}.png`, fullPage: true });
}

test('COMMS: every channel in one list, a Facebook reply sent from here, role and likelihood saved; an agent sees their own', async ({ page, browser }) => {
  const stub = JSON.parse(process.env.E2E_STUB_PAGE ?? 'null') as { id: string; enc: string } | null;
  test.skip(!stub, 'E2E_STUB_PAGE is not set');
  const w = world();
  const sql = sqlClient();
  const A = w.a.agencyId;
  const cora = `Cora ${w.tag}`;
  const fay = `Fay ${w.tag}`;

  try {
    const [live] = await sql`select property_id from listing where id = ${w.a.liveListingId}`;
    // Cora's enquiry, read by the AI as urgent, with its email conversation: one inbound message.
    const [l] = await sql`insert into lead ${sql({
      agency_id: A, property_id: live!.property_id, listing_id: w.a.liveListingId, contact_id: w.a.contactId, name: cora,
      email: `cora.${w.tag}@e2e.test`, message: 'Is it still available?', kind: 'enquiry', status: 'new', source: 'website', assigned_to: w.a.agent.id,
      ai_intent: 'buyer', ai_urgency: 'high', ai_status: 'done', ai_summary: `Cora wants to inspect this week (${w.tag}).`, ai_understood_at: new Date(),
    } as Record<string, unknown>)} returning id`;
    // The lead's insert trigger opened its conversation; her message arrives in it.
    const [t] = await sql`update mail_thread set last_inbound_at = now(), last_message_at = now() where lead_id = ${l!.id} returning id`;
    await sql`insert into mail_message ${sql({ thread_id: t!.id, agency_id: A, direction: 'in', status: 'received', from_email: `cora.${w.tag}@e2e.test`, subject: `Enquiry ${w.tag}`, text: `Could we inspect on Saturday? ${w.tag}` } as Record<string, unknown>)}`;
    // The agency's own Facebook Page, its token a stub; a sender who wrote five minutes ago.
    await sql`insert into social_page ${sql({ id: stub!.id, agency_id: A, platform: 'facebook', external_id: `e2e-page-${w.tag}`, name: `Harbour Page ${w.tag}`, page_token_enc: stub!.enc, connected_by: w.a.owner.id, subscribed_at: new Date() } as Record<string, unknown>)}`;
    const [who] = await sql`insert into social_identity (agency_id, platform, external_user_id, display_name) values (${A}, 'facebook', ${`psid-${w.tag}`}, ${fay}) returning id`;
    await sql`insert into social_message ${sql({ agency_id: A, social_page_id: stub!.id, identity_id: who!.id, platform: 'facebook', kind: 'dm', external_id: `mid-${w.tag}`, text: `Is the open home on Saturday? ${w.tag}`, sent_at: new Date(Date.now() - 5 * 60_000), intent_status: 'off' } as Record<string, unknown>)}`;

    // ── The owner ──
    await signIn(page, urls.agency, w.a.owner.email);
    await page.goto(`${urls.agency}/communication`);
    await expect(page.getByRole('heading', { name: 'Messages', exact: true })).toBeVisible();
    const channels = page.getByRole('navigation', { name: 'Channels' });
    await expect(channels.getByRole('link', { name: /Facebook/ })).toBeVisible();
    await expect(channels.getByText('WhatsApp')).toBeVisible();
    const list = page.locator('a[href*="c="]');
    await expect(list.filter({ hasText: cora })).toHaveCount(1);
    await expect(list.filter({ hasText: fay })).toHaveCount(1);
    await shot(page, '1-owner');

    // The Facebook sender: read, answered from here, recorded as sent (the stub token reaches nobody).
    await list.filter({ hasText: fay }).click();
    await expect(page.getByText(`Is the open home on Saturday? ${w.tag}`)).toBeVisible({ timeout: CLICK_MS });
    await expect(page.getByText(/Not tied to a contact yet/)).toBeVisible();
    await page.getByRole('textbox', { name: `Write a message to ${fay}` }).fill(`Yes, 10am to 10:30. ${w.tag}`);
    await page.getByRole('button', { name: 'Send' }).click();
    // In the thread itself once the page refreshes, not only in the box it was typed in.
    await expect(page.locator('[aria-live="polite"]').getByText(`Yes, 10am to 10:30. ${w.tag}`)).toBeVisible({ timeout: CLICK_MS });
    await expect.poll(async () => (await sql`select status, external_id from social_reply where identity_id = ${who!.id}`).map((r) => `${r.status}:${String(r.external_id).slice(0, 5)}`)).toEqual(['sent:stub-']);
    await shot(page, '2-facebook-reply');

    // Cora: the client panel from her contact, the AI's urgency labelled, the lead score.
    await list.filter({ hasText: cora }).click();
    await expect(page.getByText(`Could we inspect on Saturday? ${w.tag}`)).toBeVisible({ timeout: CLICK_MS });
    // The inbox, moved in: her form message opens the conversation; the lead's status and agent change here.
    await expect(page.locator('[aria-live="polite"]').getByText('Is it still available?')).toBeVisible();
    await expect(page.getByText('via the enquiry form').first()).toBeVisible();
    await expect(page.getByLabel('Lead status')).toBeVisible();
    await expect(page.getByLabel('Assigned to')).toBeVisible();
    // The inbox's folders: an owner has Offers and Agency mailbox; Cora's lead is the agent's, so not "Assigned to me".
    const folders = page.getByRole('navigation', { name: 'Folders' });
    await expect(folders.getByRole('link', { name: 'Agency mailbox' })).toBeVisible();
    await folders.getByRole('link', { name: 'Assigned to me' }).click();
    await expect(list.filter({ hasText: cora })).toHaveCount(0, { timeout: CLICK_MS });
    await folders.getByRole('link', { name: 'All', exact: true }).click();
    await expect(list.filter({ hasText: cora })).toHaveCount(1, { timeout: CLICK_MS });
    // An old inbox link (an email to an agent, a bookmark) lands on the same conversation here.
    await page.goto(`${urls.agency}/inbox?thread=${t!.id}`);
    await expect(page).toHaveURL(new RegExp(`/communication\\?c=email%3A${t!.id}`));
    await expect(page.locator('[aria-live="polite"]').getByText(`Could we inspect on Saturday? ${w.tag}`)).toBeVisible();
    const panel = page.getByRole('complementary', { name: 'Client information' });
    await expect(panel.getByText('Hot lead')).toBeVisible();
    await expect(panel.getByText(/Lead score \d+/)).toBeVisible();
    await expect(panel.getByText(/AI generated/)).toBeVisible();
    // The AI draft bar over an email reply: "Use draft" when AI email drafts is on, else that switch's own words.
    await expect(page.getByRole('button', { name: 'Use draft' }).or(page.getByText(/switched off for the agency in Skills/))).toBeVisible();

    // The modal: client type and likelihood, saved together.
    await panel.getByRole('link', { name: 'Edit' }).click();
    const dialog = page.getByRole('dialog', { name: 'Client Role & Action Likelihood' });
    await expect(dialog).toBeVisible();
    await shot(page, '3-modal');
    await dialog.getByText('Investor', { exact: true }).click();
    await dialog.getByText('Likely', { exact: true }).click();
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(panel.getByText('Investor', { exact: true })).toBeVisible();
    await expect(panel.getByText('Likely', { exact: true })).toBeVisible();
    const [c] = await sql`select likelihood, array(select role::text from contact_role r where r.contact_id = contact.id) as roles from contact where id = ${w.a.contactId}`;
    expect(c!.likelihood).toBe('likely');
    expect(c!.roles).toContain('investor');

    // Mark all read: both conversations were opened (so read, and the button is off); a new message makes one unread.
    await expect(page.getByRole('button', { name: 'Mark all read' })).toBeDisabled();
    await sql`insert into social_message ${sql({ agency_id: A, social_page_id: stub!.id, identity_id: who!.id, platform: 'facebook', kind: 'dm', external_id: `mid2-${w.tag}`, text: `Thanks! ${w.tag}`, sent_at: new Date(), intent_status: 'off' } as Record<string, unknown>)}`;
    await page.reload();
    await expect(page.getByText('1 unread').first()).toBeVisible();
    await page.getByRole('button', { name: 'Mark all read' }).click();
    await expect(page.getByRole('navigation', { name: 'Channels' }).locator('..').getByText('0 unread')).toBeVisible();
    await shot(page, '4-read');

    // Social inbox, moved in: tie Fay to a contact by email; her conversation then shows that contact; untie her again.
    const [who2] = await sql`select name, email from contact where id = ${w.a.contactId}`;
    await list.filter({ hasText: fay }).click();
    await page.getByRole('textbox', { name: `Tie ${fay} to the contact with this email` }).fill(String(who2!.email));
    await page.getByRole('button', { name: 'Tie', exact: true }).click();
    await expect(panel.getByText(`tied to ${who2!.name}`)).toBeVisible();
    await panel.getByRole('button', { name: 'Untie' }).click();
    await expect(panel.getByText(/Not tied to a contact yet/)).toBeVisible();
    await expect.poll(async () => (await sql`select contact_id from social_identity where id = ${who!.id}`)[0]!.contact_id).toBeNull();

    // ── The agent: their own email; the agency's Pages are owners' and admins' ──
    const ctx = await browser.newContext();
    const ap = await ctx.newPage();
    await signIn(ap, urls.agent, w.a.agent.email);
    await ap.goto(`${urls.agent}/my-communication`);
    await expect(ap.getByRole('heading', { name: 'Messages', exact: true })).toBeVisible();
    await expect(ap.locator('a[href*="c="]').filter({ hasText: cora })).toHaveCount(1);
    await expect(ap.locator('a[href*="c="]').filter({ hasText: fay })).toHaveCount(0);
    await expect(ap.getByRole('navigation', { name: 'Channels' }).getByText('Admins').first()).toBeVisible();
    // Her lead is this agent's: "Assigned to me" holds it; no Agency mailbox for an agent.
    await ap.getByRole('navigation', { name: 'Folders' }).getByRole('link', { name: 'Assigned to me' }).click();
    await expect(ap.locator('a[href*="c="]').filter({ hasText: cora })).toHaveCount(1);
    await expect(ap.getByRole('navigation', { name: 'Folders' }).getByRole('link', { name: 'Agency mailbox' })).toHaveCount(0);
    // New email starts here; the old /my-inbox/new link comes here too.
    await ap.goto(`${urls.agent}/my-inbox/new`);
    await expect(ap).toHaveURL(/\/my-communication\/new/);
    await expect(ap.getByRole('heading', { name: 'New email' })).toBeVisible();
    if (SHOTS) await ap.screenshot({ path: `${SHOTS}/comms-5-agent.png`, fullPage: true });
    await ctx.close();
  } finally {
    await sql.end();
  }
});
