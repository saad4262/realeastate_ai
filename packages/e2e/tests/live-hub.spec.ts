// ADR 0130: LIVE HUB on the agency console — every tab opens, the dialogs act on the database, and nothing here sends mail.
// Approve and Postpone run on `add_note` cards (a note in the E2E agency, never an email); the error path is a card that
// stopped waiting after the dialog opened. Every row it adds lives in agency A and goes with the world at teardown.
import { randomUUID } from 'node:crypto';
import { expect as base, test, type Page } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { signIn } from './helpers';

const SHOTS = process.env.E2E_SHOTS;
// A dev server compiles each hub page on its first visit (up to a minute on Windows); the config's 60 s is too tight here.
const expect = base.configure({ timeout: 150_000 });
test.setTimeout(600_000);
const TZ = 'Australia/Sydney'; // agency A's time zone (the column's default)
const clock = (d: Date) => new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: TZ }).format(d);
const ymd = (d: Date) => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: TZ }).format(d);

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/live-hub-${name}.png` });
}

test('LIVE HUB: tabs, dialogs, edit, approve, postpone, dismiss, shortlist and the timeline', async ({ page }) => {
  const w = world();
  const sql = sqlClient();
  const owner = w.a.owner.id;
  const A = w.a.agencyId;
  const contact = { id: w.a.contactId, name: `Cora ${w.tag}` };
  const min = (m: number) => new Date(Date.now() + m * 60_000);
  const noteCard = (title: string) => ({ title, contact, lines: [{ label: 'Contact', value: contact.name }], text: { label: 'Note', value: `${title} body` }, notes: [] });
  const card = async (tool: string, title: string, args: Record<string, unknown>, c: Record<string, unknown>, status = 'proposed', extra: Record<string, unknown> = {}) =>
    (
      await sql`insert into proposed_action ${sql({
        agency_id: A, user_id: owner, contact_id: contact.id, tool, args: sql.json({ tool, ...args } as never), card: sql.json(c as never),
        idempotency_key: randomUUID(), expires_at: min(60 * 24), status, created_at: min(-3), ...extra,
      } as Record<string, unknown>)} returning id`
    )[0]!.id as string;

  try {
    const emailId = await card(
      'send_email',
      `Welcome ${w.tag}`,
      { contactId: contact.id, subject: 'Hello', body: 'Original body' },
      { title: `Welcome ${w.tag}`, contact, lines: [{ label: 'To', value: 'cora@e2e.test' }, { label: 'Subject', value: 'Hello' }], text: { label: 'Email', value: 'Original body' }, notes: [] },
    );
    const nowId = await card('add_note', `Note now ${w.tag}`, { contactId: contact.id, body: 'Live Hub e2e note', private: false }, noteCard(`Note now ${w.tag}`));
    const laterId = await card('add_note', `Note later ${w.tag}`, { contactId: contact.id, body: 'Live Hub e2e later', private: false }, noteCard(`Note later ${w.tag}`));
    const staleId = await card('add_note', `Note stale ${w.tag}`, { contactId: contact.id, body: 'never', private: false }, noteCard(`Note stale ${w.tag}`));
    await card('add_note', `Done today ${w.tag}`, { contactId: contact.id, body: 'x', private: false }, noteCard(`Done today ${w.tag}`), 'done', { finished_at: min(-30), decided_at: min(-31) });
    await card('add_note', `Failed today ${w.tag}`, { contactId: contact.id, body: 'x', private: false }, noteCard(`Failed today ${w.tag}`), 'failed', { finished_at: min(-20), decided_at: min(-21), error: 'The contact was archived.' });
    await card('add_note', `Rejected today ${w.tag}`, { contactId: contact.id, body: 'x', private: false }, noteCard(`Rejected today ${w.tag}`), 'rejected', { decided_at: min(-10) });
    const [opp] = await sql`insert into opportunity (agency_id, user_id, kind, contact_id, facts, dedupe_key)
      values (${A}, ${owner}, 'unanswered_mail', ${contact.id}, ${sql.json({ contactName: contact.name, subject: 'Strata fees?' })}, ${`${w.tag}-lh`}) returning id`;
    const [dash] = await sql`insert into dashboard (agency_id, created_by, title, widgets, audience)
      values (${A}, ${owner}, ${`Pipeline ${w.tag}`}, ${sql.json([{ widget: 'new_leads', params: {} }])}, 'agency') returning id`;

    await signIn(page, urls.agency, w.a.owner.email);

    // Home: the sidebar item, the four tiles, the four sections.
    await page.getByRole('link', { name: 'Live Hub', exact: true }).click();
    await expect(page).toHaveURL(/\/live-hub$/);
    // One entry in the sidebar: the timeline opens from inside the hub (the user, 2026-12-23).
    await expect(page.getByRole('link', { name: 'Scheduled timeline' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Awaiting Approval\s*4/ })).toBeVisible();
    await expect(page.getByText('4 pending', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: '4. Your AI Workforce' })).toBeVisible();
    // Approvals: the 4 waiting, then the 3 decided (done, failed, rejected); three show, the rest under "Show more".
    const approvalsHome = page.locator('section[aria-labelledby="section-approval-title"]');
    await expect(approvalsHome.locator('article')).toHaveCount(3);
    await approvalsHome.getByRole('button', { name: 'Show 4 more' }).click();
    await expect(approvalsHome.locator('article')).toHaveCount(7);
    await expect(approvalsHome.locator('article[data-status="failed"]')).toContainText('The contact was archived.');
    await expect(approvalsHome.locator('article[data-status="rejected"]')).toContainText('Rejected');
    // Recommendations are never empty: the one found, topped up with tips to four.
    const recsHome = page.locator('section[aria-labelledby="section-recommendations-title"]');
    await expect(recsHome.locator('article')).toHaveCount(4);
    await expect(recsHome).toContainText('waiting for a reply');
    await shot(page, 'home');
    // The agent drawer.
    await page.locator('section[aria-labelledby="section-workforce-title"] button').first().click();
    await expect(page.getByRole('complementary', { name: 'Agent Activity Details' })).toBeVisible();
    await page.keyboard.press('Escape');

    // Every tab opens its page.
    for (const [tab, heading] of [
      ['AI Approval', 'AI Approval'],
      ['AI Recommendation', 'AI Recommendation'],
      ['Custom Dashboard', 'Custom Dashboard'],
      ['Your AI Workforce', 'Your AI Workforce'],
    ] as const) {
      await page.getByRole('navigation', { name: 'Workspace views' }).getByRole('link', { name: tab }).click();
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    }
    // The workforce dialog.
    // Pressing the card itself (not its View button) opens the agent popup, with its own chat (ADR 0130 §8).
    await page.locator('article').filter({ hasText: 'Email Assistant' }).first().click({ position: { x: 24, y: 24 } });
    const agentDialog = page.getByRole('dialog');
    await expect(agentDialog).toContainText('Buyer & Vendor Communications');
    await expect(agentDialog).toContainText('I write and send your emails');
    await expect(agentDialog).toContainText('Gmail');
    // Typed, never sent: a send is a live model call.
    await agentDialog.getByLabel('Ask Email Assistant').fill('Which emails are waiting for me?');
    await expect(agentDialog.getByRole('button', { name: 'Send instruction' })).toBeEnabled();
    await shot(page, 'workforce-dialog');
    await page.keyboard.press('Escape');

    // AI Approval → Edit → Save Draft: the card and its frozen args both change.
    await page.goto(`${urls.agency}/live-hub/approvals`);
    // A waiting card or a recommendation; a decided card (listed after them) is not a row to act on.
    const row = (title: string) => page.locator('article:not([data-status]), article[data-status="proposed"]').filter({ hasText: title });
    await row(`Welcome ${w.tag}`).getByRole('button', { name: 'View' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Edit' }).click();
    await dialog.getByLabel('Subject').fill('Hello, edited');
    await dialog.getByLabel('Email').fill('Edited body');
    await dialog.getByRole('button', { name: 'Save Draft' }).click();
    await expect(page.getByRole('status')).toContainText('Draft saved');
    await expect.poll(async () => (await sql`select args, status from proposed_action where id = ${emailId}`)[0]).toMatchObject({ status: 'proposed', args: { subject: 'Hello, edited', body: 'Edited body' } });
    await row(`Welcome ${w.tag}`).getByRole('button', { name: 'View' }).click();
    await expect(dialog).toContainText('Subject: Hello, edited');
    await expect(dialog).toContainText('Changed by you before approval.');
    if (process.env.E2E_MAIL_OFF === '1') {
      // Only against a console started with RESEND_API_KEY and EMAIL_DEV_ALLOWLIST empty: approving
      // the email says why it cannot send, the card fails, and no message is queued.
      const outBefore = (await sql`select count(*)::int as n from mail_message where agency_id = ${A}`)[0]!.n;
      await dialog.getByRole('button', { name: 'Approve' }).click();
      await expect(dialog.getByRole('alert')).toContainText('Email is not set up');
      await expect.poll(async () => (await sql`select status from proposed_action where id = ${emailId}`)[0]!.status).toBe('failed');
      expect((await sql`select count(*)::int as n from mail_message where agency_id = ${A}`)[0]!.n).toBe(outBefore);
      await shot(page, 'approve-email-mail-off');
    }
    await page.keyboard.press('Escape');

    // Approve (a note, not an email): done, and the note is written.
    await row(`Note now ${w.tag}`).getByRole('button', { name: 'View' }).click();
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByRole('status')).toContainText(/Approved|Done|note/i);
    await expect(row(`Note now ${w.tag}`)).toHaveCount(0);
    await expect.poll(async () => (await sql`select status from proposed_action where id = ${nowId}`)[0]!.status).toBe('done');
    expect((await sql`select count(*)::int as n from note where contact_id = ${contact.id} and body = 'Live Hub e2e note'`)[0]!.n).toBe(1);

    // A card that stopped waiting after the dialog opened: Approve says why and changes nothing.
    await row(`Note stale ${w.tag}`).getByRole('button', { name: 'View' }).click();
    await sql`update proposed_action set status = 'rejected', decided_at = now() where id = ${staleId}`;
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await shot(page, 'approve-error');
    expect((await sql`select status from proposed_action where id = ${staleId}`)[0]!.status).toBe('rejected');
    expect((await sql`select count(*)::int as n from note where contact_id = ${contact.id} and body = 'never'`)[0]!.n).toBe(0);
    await page.keyboard.press('Escape');

    // Postpone: approved for later, and the timeline shows it at its run time (not when it was approved).
    await page.reload();
    await row(`Note later ${w.tag}`).getByRole('button', { name: 'View' }).click();
    const postpone = dialog.getByRole('button', { name: 'Postpone' });
    // The runner reads the same .env as the console: with scheduling on, Postpone must be there (not silently skipped).
    const scheduling = process.env.ASSISTANT_SCHEDULING?.trim() === '1';
    await (scheduling ? expect(postpone).toBeEnabled() : expect(postpone).toBeDisabled());
    if (scheduling) {
      await postpone.click();
      const target = new Date(Math.ceil(min(20).getTime() / 60_000) * 60_000);
      const local = await page.evaluate((t) => {
        const d = new Date(t);
        const p = (n: number) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
      }, target.getTime());
      await dialog.getByLabel('Approve now, and do it at').fill(local);
      await dialog.getByRole('button', { name: 'Save Schedule' }).click();
      await expect(row(`Note later ${w.tag}`)).toHaveCount(0);
      const [later] = await sql`select status, run_at from proposed_action where id = ${laterId}`;
      expect(later!.status).toBe('scheduled');
      expect(Math.abs(new Date(later!.run_at as string).getTime() - target.getTime())).toBeLessThan(60_000);
      await page.goto(`${urls.agency}/live-hub/schedule?date=${ymd(target)}`);
      const item = page.locator('article').filter({ hasText: `Note later ${w.tag}` });
      await expect(item).toContainText('Scheduled');
      await expect(item).toContainText(clock(target));
    } else {
      test.info().annotations.push({ type: 'skipped', description: 'Postpone: ASSISTANT_SCHEDULING is not 1 on this server' });
      await page.keyboard.press('Escape');
    }

    // The timeline's states, today.
    await page.goto(`${urls.agency}/live-hub/schedule`);
    const tl = (title: string) => page.locator('article').filter({ hasText: title });
    await expect(tl(`Done today ${w.tag}`)).toContainText('Completed');
    await expect(tl(`Failed today ${w.tag}`)).toContainText('Failed');
    await expect(tl(`Failed today ${w.tag}`)).toContainText('The contact was archived.');
    await expect(tl(`Rejected today ${w.tag}`)).toContainText('Cancelled');
    await page.getByRole('button', { name: 'Completed' }).click();
    await expect(tl(`Failed today ${w.tag}`)).toHaveCount(0);
    await expect(tl(`Done today ${w.tag}`)).toBeVisible();
    await shot(page, 'timeline');
    await page.getByRole('tab', { name: 'Weekly' }).click();
    await expect(page.getByRole('region', { name: 'Weekly schedule view' })).toBeVisible();
    await page.getByRole('tab', { name: 'Monthly' }).click();
    await expect(page.getByRole('region', { name: 'Monthly schedule view' })).toBeVisible();

    // AI Recommendation → Dismiss.
    await page.goto(`${urls.agency}/live-hub/recommendations`);
    await row('waiting for a reply').getByRole('button', { name: 'View' }).click();
    await dialog.getByRole('button', { name: 'Dismiss' }).click();
    await expect.poll(async () => (await sql`select status from opportunity where id = ${opp!.id}`)[0]!.status).toBe('dismissed');
    // A tip dismisses for this week, and another takes its place.
    await row("Plan this week's social posts").getByRole('button', { name: 'View' }).click();
    await dialog.getByRole('button', { name: 'Dismiss' }).click();
    await expect.poll(async () => (await sql`select count(*)::int as n from opportunity where agency_id = ${A} and user_id = ${owner} and kind = 'site_interest' and dedupe_key like ${`tip:${owner}:weekly_social:%`} and status = 'dismissed'`)[0]!.n).toBe(1);
    await expect(row("Plan this week's social posts")).toHaveCount(0);
    await expect(page.locator('article')).toHaveCount(4);
    // The AI Approval tab lists what was decided under the waiting ones, newest decision first.
    await page.goto(`${urls.agency}/live-hub/approvals`);
    await expect(page.locator('section[aria-labelledby="approvals-recent-title"]')).toContainText(`Note now ${w.tag}`);

    // Custom Dashboard → Shortlist → the Home shows it.
    await page.goto(`${urls.agency}/live-hub/dashboards`);
    await page.getByRole('button', { name: 'Shortlist' }).click();
    await dialog.getByRole('checkbox').first().check();
    await expect(dialog).toContainText('1 selected for homepage');
    await shot(page, 'shortlist');
    await dialog.getByRole('button', { name: 'Update' }).click();
    await expect(page.getByText('On homepage', { exact: true })).toBeVisible();
    await page.goto(`${urls.agency}/live-hub`);
    await expect(page.locator('section[aria-labelledby="section-custom-dashboard-title"]')).toContainText(`Pipeline ${w.tag}`);
    expect(dash!.id).toBeTruthy();
  } finally {
    await sql`delete from proposed_action where agency_id = ${A} and user_id = ${owner}`;
    await sql`delete from note where contact_id = ${contact.id} and body like 'Live Hub e2e%'`;
    await sql`delete from opportunity where agency_id = ${A} and dedupe_key = ${`${w.tag}-lh`}`;
    await sql`delete from opportunity where agency_id = ${A} and user_id = ${owner} and kind = 'site_interest'`;
    await sql`delete from dashboard where agency_id = ${A} and title = ${`Pipeline ${w.tag}`}`;
    await sql.end();
  }
});

// The agent console's own Live Hub (2026-12-25): the same six pages under /my-live-hub, only this agent's work, and no
// link leads to the agency console's pages (which an agent cannot open).
const AGENCY_ONLY = /^\/(live-hub|customers|overview|skills|projects|settings|control-centre|workflows|leads|inbox|missed-calls|social-posts|bulk-email|communication|ai-agents|automations)(\/|\?|$)/;

async function linksStayOnAgentDesk(page: Page) {
  const hrefs = await page.locator('main a[href], [role="dialog"] a[href], aside a[href]').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  const wrong = hrefs.filter((h) => h.startsWith('/') && AGENCY_ONLY.test(h));
  expect(wrong, `agency links on ${page.url()}`).toEqual([]);
}

test('LIVE HUB on the agent desk: sidebar, own cards only, tabs, approve, recommendation, workforce, timeline, shortlist', async ({ page }) => {
  const w = world();
  const sql = sqlClient();
  const me = w.a.agent.id;
  const owner = w.a.owner.id;
  const A = w.a.agencyId;
  const contact = { id: w.a.contactId, name: `Cora ${w.tag}` };
  const min = (m: number) => new Date(Date.now() + m * 60_000);
  const note = async (userId: string, title: string, body: string) =>
    (
      await sql`insert into proposed_action ${sql({
        agency_id: A, user_id: userId, contact_id: contact.id, tool: 'add_note', args: sql.json({ tool: 'add_note', contactId: contact.id, body, private: false } as never),
        card: sql.json({ title, contact, lines: [{ label: 'Contact', value: contact.name }], text: { label: 'Note', value: body }, notes: [] } as never),
        idempotency_key: randomUUID(), expires_at: min(60 * 24), status: 'proposed', created_at: min(-3),
      } as Record<string, unknown>)} returning id`
    )[0]!.id as string;

  try {
    const mine = await note(me, `Agent note ${w.tag}`, 'Live Hub e2e agent note');
    await note(owner, `Owner note ${w.tag}`, 'Live Hub e2e owner note');
    await sql`insert into opportunity (agency_id, user_id, kind, contact_id, facts, dedupe_key)
      values (${A}, ${me}, 'unanswered_mail', ${contact.id}, ${sql.json({ contactName: contact.name, subject: 'Body corporate?' })}, ${`${w.tag}-lh-agent`})`;
    await sql`insert into dashboard (agency_id, created_by, title, widgets, audience)
      values (${A}, ${me}, ${`Mine ${w.tag}`}, ${sql.json([{ widget: 'new_leads', params: {} }])}, 'private')`;

    await signIn(page, urls.agent, w.a.agent.email);
    await page.getByRole('link', { name: 'Live Hub', exact: true }).click();
    await expect(page).toHaveURL(/\/my-live-hub$/);
    // Only this agent's card waits: the owner's is not theirs to see.
    await expect(page.getByRole('link', { name: /Awaiting Approval\s*1/ })).toBeVisible();
    const approvalsHome = page.locator('section[aria-labelledby="section-approval-title"]');
    await expect(approvalsHome).toContainText(`Agent note ${w.tag}`);
    await expect(approvalsHome).not.toContainText(`Owner note ${w.tag}`);
    await expect(page.locator('section[aria-labelledby="section-recommendations-title"]')).toContainText('waiting for a reply');
    await expect(page.getByRole('heading', { name: '4. Your AI Workforce' })).toBeVisible();
    await linksStayOnAgentDesk(page);
    await shot(page, 'agent-home');

    // Every tab is the agent's own page.
    for (const [tab, path] of [
      ['AI Approval', 'approvals'],
      ['AI Recommendation', 'recommendations'],
      ['Custom Dashboard', 'dashboards'],
      ['Your AI Workforce', 'workforce'],
    ] as const) {
      await page.getByRole('navigation', { name: 'Workspace views' }).getByRole('link', { name: tab }).click();
      await expect(page).toHaveURL(new RegExp(`/my-live-hub/${path}$`));
      await expect(page.getByRole('heading', { level: 1, name: tab })).toBeVisible();
      await linksStayOnAgentDesk(page);
    }
    // The workforce popup: its links (Resume, accounts, timeline, full chat) are the agent desk's.
    await page.locator('article').filter({ hasText: 'Email Assistant' }).first().click({ position: { x: 24, y: 24 } });
    await expect(page.getByRole('dialog')).toContainText('Email Assistant');
    await linksStayOnAgentDesk(page);
    await page.keyboard.press('Escape');

    // Approve the agent's own card: done, and the note is written.
    await page.goto(`${urls.agent}/my-live-hub/approvals`);
    const row = (title: string) => page.locator('article:not([data-status]), article[data-status="proposed"]').filter({ hasText: title });
    const dialog = page.getByRole('dialog');
    await row(`Agent note ${w.tag}`).getByRole('button', { name: 'View' }).click();
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(row(`Agent note ${w.tag}`)).toHaveCount(0);
    await expect.poll(async () => (await sql`select status from proposed_action where id = ${mine}`)[0]!.status).toBe('done');

    // A recommendation opens the contact on the agent desk.
    await page.goto(`${urls.agent}/my-live-hub/recommendations`);
    await row('waiting for a reply').getByRole('button', { name: 'View' }).click();
    await linksStayOnAgentDesk(page);
    await expect(dialog.locator(`a[href^="/my-contacts/${contact.id}"]`).first()).toBeVisible();
    await page.keyboard.press('Escape');

    // The timeline: its day / week / month links stay under /my-live-hub.
    await page.goto(`${urls.agent}/my-live-hub/schedule`);
    await page.getByRole('tab', { name: 'Weekly' }).click();
    await expect(page).toHaveURL(/\/my-live-hub\/schedule\?view=week/);
    await linksStayOnAgentDesk(page);

    // Shortlist the agent's dashboard; the agent's Home shows it, and View opens it on the agent desk.
    await page.goto(`${urls.agent}/my-live-hub/dashboards`);
    await page.getByRole('button', { name: 'Shortlist' }).click();
    await dialog.getByRole('checkbox').first().check();
    await dialog.getByRole('button', { name: 'Update' }).click();
    await expect(page.getByText('On homepage', { exact: true })).toBeVisible();
    await page.goto(`${urls.agent}/my-live-hub`);
    const dashHome = page.locator('section[aria-labelledby="section-custom-dashboard-title"]');
    await expect(dashHome).toContainText(`Mine ${w.tag}`);
    await expect(dashHome.locator('a[href^="/my-projects/"]')).toHaveCount(1);
    await shot(page, 'agent-shortlist');
  } finally {
    await sql`delete from proposed_action where agency_id = ${A} and user_id in (${me}, ${owner})`;
    await sql`delete from note where contact_id = ${contact.id} and body like 'Live Hub e2e%'`;
    await sql`delete from opportunity where agency_id = ${A} and dedupe_key = ${`${w.tag}-lh-agent`}`;
    await sql`delete from opportunity where agency_id = ${A} and user_id = ${me} and kind = 'site_interest'`;
    await sql`delete from dashboard where agency_id = ${A} and title = ${`Mine ${w.tag}`}`;
    await sql.end();
  }
});
