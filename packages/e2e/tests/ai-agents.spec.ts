// ADR 0132: AI AGENTS on both consoles — the sidebar item, the directory, hearts into the sidebar's My Agents (three, then
// "Show more"), an agent's page with its chat and Intelligence, the four View All pages, a routine's switch and detail, and
// Create Routine typing into the chat. Nothing here sends: the card is left waiting, the chat is typed into, never sent.
// Every row it adds lives in agency A and goes with the world at teardown.
import { randomUUID } from 'node:crypto';
import { expect as base, test, type Page } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { signIn } from './helpers';

const SHOTS = process.env.E2E_SHOTS;
// A dev server compiles each page on its first visit (up to a minute on Windows).
const expect = base.configure({ timeout: 150_000 });
test.setTimeout(900_000);
const TZ = 'Australia/Sydney'; // agency A's time zone (the column's default)

/** A heart, pressed until it holds: a click before the page has hydrated does nothing, so press again only while it still reads "Add". */
async function heart(page: Page, name: string) {
  await base(async () => {
    const add = page.getByRole('button', { name: `Add ${name} to My Agents` });
    if (await add.isVisible()) await add.click();
    await base(page.getByRole('button', { name: `Remove ${name} from My Agents` })).toBeVisible({ timeout: 10_000 });
  }).toPass({ timeout: 150_000 });
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ai-agents-${name}.png` });
}

test('AI AGENTS: sidebar, directory, My Agents, agent page, View All pages, routine switch (agency); My AI Agents (agent)', async ({ page, browser }) => {
  const w = world();
  const sql = sqlClient();
  const owner = w.a.owner.id;
  const A = w.a.agencyId;
  const contact = { id: w.a.contactId, name: `Cora ${w.tag}` };
  const day = (d: number) => new Date(Date.now() + d * 86_400_000);
  // Removed at the end, not at teardown: live-hub runs later on the same owner and counts the waiting cards.
  const added: { table: 'appointment' | 'proposed_action' | 'automation'; id: string }[] = [];

  try {
    const [appt] = await sql`insert into appointment ${sql({
      agency_id: A, contact_id: contact.id, created_by: owner, assigned_agent_id: owner, title: `Appraisal ${w.tag}`, type: 'appraisal',
      starts_at: day(2), ends_at: new Date(day(2).getTime() + 3_600_000), timezone: TZ, status: 'scheduled', location: '1 E2E Street, Richmond',
    } as Record<string, unknown>)} returning id`;
    added.push({ table: 'appointment', id: appt!.id as string });
    // Waiting for a click, never approved here: a waiting card is not run by any cron.
    const [waiting] = await sql`insert into proposed_action ${sql({
      agency_id: A, user_id: owner, contact_id: contact.id, tool: 'send_email',
      args: sql.json({ tool: 'send_email', contactId: contact.id, subject: 'Hello', body: 'Body' } as never),
      card: sql.json({ title: `Welcome ${w.tag}`, contact, lines: [{ label: 'To', value: 'cora@e2e.test' }, { label: 'Subject', value: 'Hello' }], text: { label: 'Email', value: 'Body' }, notes: [] } as never),
      idempotency_key: randomUUID(), expires_at: day(1), status: 'proposed', run_at: day(5),
    } as Record<string, unknown>)} returning id`;
    added.push({ table: 'proposed_action', id: waiting!.id as string });
    const [routine] = await sql`insert into automation ${sql({
      agency_id: A, user_id: owner, skill_key: 'bulk_email', kind: 'bulk_email', name: `Weekly ${w.tag}`, spec: sql.json({} as never),
      cadence: 'weekly', send_at_minute: 540, send_on_weekday: 1, timezone: TZ, status: 'active', next_run_at: day(6),
    } as Record<string, unknown>)} returning id`;
    const routineId = routine!.id as string;
    added.push({ table: 'automation', id: routineId });

    await signIn(page, urls.agency, w.a.owner.email);

    // The sidebar item opens the directory: one agent per Skills card.
    await page.getByRole('link', { name: 'AI Agents', exact: true }).click();
    await expect(page).toHaveURL(/\/ai-agents$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Agents' })).toBeVisible();
    const card = (name: string) => page.locator('article').filter({ has: page.getByRole('link', { name, exact: true }) });
    await expect(card('Email AI')).toBeVisible();
    await expect(card('Team Activity AI')).toContainText('Agency only');
    await shot(page, 'directory');

    // Hearts: four, so the sidebar's My Agents shows three and "Show more (1)".
    for (const name of ['Email AI', 'SMS AI', 'Listing Writer AI', 'Buyer Match AI']) {
      await heart(page, name);
    }
    await expect(page.getByRole('button', { name: 'Show more (1)' })).toBeVisible();
    await page.getByRole('button', { name: 'Show more (1)' }).click();
    await expect(page.getByRole('button', { name: 'Show less' })).toBeVisible();
    await page.goto(`${urls.agency}/ai-agents?tab=my`);
    await expect(page.locator('article')).toHaveCount(4);
    await shot(page, 'my-agents');
    // Unheart one: three left, no "Show more".
    await page.getByRole('button', { name: 'Remove Buyer Match AI from My Agents' }).click();
    await expect(page.getByRole('button', { name: /Show more/ })).toHaveCount(0);

    // An agent's page: the chat on the left, its Intelligence on the right.
    await page.goto(`${urls.agency}/ai-agents?tab=all`);
    await card('Email AI').getByRole('link', { name: 'Email AI', exact: true }).click();
    await expect(page).toHaveURL(/\/ai-agents\/email$/);
    const side = page.getByRole('complementary', { name: 'Intelligence' });
    await expect(side).toContainText(`Appraisal ${w.tag}`);
    await expect(side).toContainText(`Welcome ${w.tag}`);
    await expect(side).toContainText('Awaiting approval');
    await expect(page.getByLabel('Ask Email AI')).toBeVisible();
    await shot(page, 'agent');
    // A row opens its popup.
    await side.getByRole('button', { name: new RegExp(`Appraisal ${w.tag}`) }).click();
    await expect(page.getByRole('dialog')).toContainText('1 E2E Street, Richmond');
    await page.keyboard.press('Escape');
    await side.getByRole('button', { name: new RegExp(`Welcome ${w.tag}`) }).click();
    await expect(page.getByRole('dialog').getByRole('button', { name: /Approve/ })).toBeVisible();
    await shot(page, 'scheduled-dialog');
    await page.keyboard.press('Escape');

    // View All → Upcoming: list, then calendar.
    await side.getByRole('link', { name: 'View All →' }).first().click();
    await expect(page).toHaveURL(/\/ai-agents\/email\/upcoming$/);
    await expect(page.getByRole('heading', { level: 1, name: /Upcoming/ })).toBeVisible();
    await expect(page.getByRole('button', { name: new RegExp(`Appraisal ${w.tag}`) })).toBeVisible();
    await page.getByRole('button', { name: 'Calendar' }).click();
    await expect(page.getByRole('button', { name: new RegExp(`Appraisal ${w.tag}`) })).toBeVisible();
    await shot(page, 'upcoming-calendar');

    // Scheduled: the filter pills narrow the list, in the browser.
    await page.getByRole('navigation', { name: 'Intelligence pages' }).getByRole('link', { name: 'Scheduled' }).click();
    await expect(page).toHaveURL(/\/email\/scheduled$/);
    const pills = page.getByRole('group', { name: 'Filter scheduled work' });
    await pills.getByRole('button', { name: 'Awaiting approval' }).click();
    await expect(page.getByRole('button', { name: new RegExp(`Welcome ${w.tag}`) })).toBeVisible();
    await pills.getByRole('button', { name: 'Sent', exact: true }).click();
    await expect(page.getByText('Nothing scheduled matches this.')).toBeVisible();
    await pills.getByRole('button', { name: 'All scheduled' }).click();
    await shot(page, 'scheduled');

    // Reminders opens.
    await page.getByRole('navigation', { name: 'Intelligence pages' }).getByRole('link', { name: 'Reminders' }).click();
    await expect(page.getByRole('heading', { level: 1, name: /Reminders/ })).toBeVisible();
    await shot(page, 'reminders');

    // Routines: the switch turns it off in the database.
    await page.getByRole('navigation', { name: 'Intelligence pages' }).getByRole('link', { name: 'Routines' }).click();
    await expect(page).toHaveURL(/\/email\/routines$/);
    await expect(page.getByRole('link', { name: `Weekly ${w.tag}` })).toBeVisible();
    await shot(page, 'routines');
    await page.getByRole('switch', { name: `Weekly ${w.tag} on` }).click();
    await expect.poll(async () => (await sql`select status from automation where id = ${routineId}`)[0]!.status).toBe('paused');
    await expect(page.getByRole('switch', { name: `Weekly ${w.tag} off` })).toBeVisible();

    // Its detail page.
    await page.getByRole('link', { name: `Weekly ${w.tag}` }).click();
    await expect(page).toHaveURL(new RegExp(`/email/routines/recurring(%3A|:)${routineId}$`));
    await expect(page.getByRole('heading', { level: 1, name: `Weekly ${w.tag}` })).toBeVisible();
    await expect(page.getByText('It has not run yet.')).toBeVisible();
    await shot(page, 'routine-detail');
    // A routine of another agent does not open under this one.
    // (200: the console's loading boundary has already streamed; the page is the not-found page.)
    await page.goto(`${urls.agency}/ai-agents/sms/routines/recurring%3A${routineId}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Not found' })).toBeVisible();
    await expect(page.getByText('It has not run yet.')).toHaveCount(0);

    // Create Routine: the form becomes words in the agent's chat box, not sent.
    await page.goto(`${urls.agency}/ai-agents/email/routines`);
    await page.getByRole('button', { name: 'Create Routine' }).click();
    const form = page.getByRole('dialog', { name: 'Create Routine' });
    await form.getByLabel('Routine name').fill('Monday listings');
    await form.getByLabel('What it should do').fill('Send my buyers list the weekly listings email.');
    await shot(page, 'create-routine');
    await form.getByRole('button', { name: 'Set it up in the chat' }).click();
    await expect(page).toHaveURL(/\/ai-agents\/email\?ask=/);
    await expect(page.getByLabel('Ask Email AI')).toHaveValue(/Set up a routine called “Monday listings”: Send my buyers list/);

    // An unknown agent is the not-found page.
    await page.goto(`${urls.agency}/ai-agents/no-such-agent`);
    await expect(page.getByRole('heading', { level: 1, name: 'Not found' })).toBeVisible();

    // The agent console: its own My AI Agents, without the agency-only agents.
    const ctx = await browser.newContext();
    const agentPage = await ctx.newPage();
    await signIn(agentPage, urls.agent, w.a.agent.email);
    await agentPage.getByRole('link', { name: 'AI Agents', exact: true }).click();
    await expect(agentPage).toHaveURL(/\/my-ai-agents$/);
    await expect(agentPage.getByRole('link', { name: 'Email AI', exact: true })).toBeVisible();
    await expect(agentPage.getByRole('link', { name: 'Team Activity AI', exact: true })).toHaveCount(0);
    await heart(agentPage, 'Email AI');
    if (SHOTS) await agentPage.screenshot({ path: `${SHOTS}/ai-agents-agent-directory.png` });
    await agentPage.getByRole('link', { name: 'Email AI', exact: true }).first().click();
    await expect(agentPage).toHaveURL(/\/my-ai-agents\/email$/);
    await expect(agentPage.getByRole('complementary', { name: 'Intelligence' })).toBeVisible();
    if (SHOTS) await agentPage.screenshot({ path: `${SHOTS}/ai-agents-agent-page.png` });
    await ctx.close();
  } finally {
    for (const { table, id } of added.reverse()) await sql`delete from ${sql(table)} where id = ${id}`;
    await sql.end();
  }
});
