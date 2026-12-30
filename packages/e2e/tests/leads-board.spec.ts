// ADR 0134: the leads board and the lead workspace. Every inbound thing is a row (an enquiry, an auction enquiry, an email
// no lead owns, a meeting); View opens the workspace as pages — Next and Back walk the eight tabs, Close returns to the
// board. The agent's /my-leads holds only what their own readers show. Every row added lives in agency A and goes with the
// world at teardown. Nothing here sends or calls a model.
import { expect as base, test, type Page } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { signIn } from './helpers';

const SHOTS = process.env.E2E_SHOTS;
const expect = base.configure({ timeout: 150_000 });
test.setTimeout(900_000);

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/leads-${name}.png`, fullPage: true });
}

const TABS = [
  ['personal', 'Personal Information'],
  ['requirements', 'Requirements & Qualification'],
  ['communication', 'Communication'],
  ['properties', 'Properties & Matching'],
  ['journey', 'Automated Lead Journey'],
  ['tasks', 'Tasks & Activities'],
  ['notes', 'Notes & Documents'],
] as const;

test('LEADS: one board for every channel, the workspace as pages with Next and Back (agency); an agent’s own board', async ({ page, browser }) => {
  const w = world();
  const sql = sqlClient();
  const A = w.a.agencyId;
  const cora = { id: w.a.contactId, name: `Cora ${w.tag}` };
  const elena = `Elena ${w.tag}`;
  const day = (d: number) => new Date(Date.now() + d * 86_400_000);

  try {
    const [live] = await sql`select property_id from listing where id = ${w.a.liveListingId}`;
    const [draft] = await sql`select property_id from listing where id = ${w.a.draftListingId}`;
    await sql`update listing set auction_date = ${day(12)} where id = ${w.a.draftListingId}`;
    // An enquiry the lead-understanding skill read (the AI fields as it stores them), assigned to the agent.
    await sql`insert into lead ${sql({
      agency_id: A, property_id: live!.property_id, listing_id: w.a.liveListingId, contact_id: cora.id, name: cora.name,
      email: `cora.${w.tag}@e2e.test`, phone: '0400 111 222', message: 'We are after a family home in the next three months.',
      kind: 'enquiry', status: 'new', source: 'website', assigned_to: w.a.agent.id,
      ai_intent: 'buyer', ai_urgency: 'high', ai_status: 'done', ai_summary: `Cora wants a family home soon (${w.tag}).`,
      ai_qualification: sql.json({ facts: [{ field: 'timeline', value: 'next three months', quote: 'in the next three months' }], dropped: [] } as never),
      ai_understood_at: new Date(),
    } as Record<string, unknown>)}`;
    // An inspection request through the auction listing: an auction lead.
    await sql`insert into lead ${sql({
      agency_id: A, property_id: draft!.property_id, listing_id: w.a.draftListingId, contact_id: cora.id, name: cora.name,
      email: `cora.${w.tag}@e2e.test`, kind: 'inspection', status: 'contacted', source: 'website',
    } as Record<string, unknown>)}`;
    // A lead already won (migration 0126): closed, and recorded as converted.
    const vera = `Vera ${w.tag}`;
    await sql`insert into lead ${sql({
      agency_id: A, property_id: live!.property_id, listing_id: w.a.liveListingId, name: vera, email: `vera.${w.tag}@e2e.test`,
      kind: 'enquiry', status: 'closed', outcome: 'converted', source: 'website',
    } as Record<string, unknown>)}`;
    // Mail to the agency from somebody else, owned by no lead and nobody's contact: the owner sees it, the agent does not.
    const [ec] = await sql`insert into contact (agency_id, name, email) values (${A}, ${elena}, ${`elena.${w.tag}@e2e.test`}) returning id`;
    const [t] = await sql`insert into mail_thread ${sql({ agency_id: A, subject: `Selling ${w.tag}`, contact_email: `elena.${w.tag}@e2e.test`, contact_name: elena, contact_id: ec!.id } as Record<string, unknown>)} returning id`;
    await sql`insert into mail_message ${sql({ thread_id: t!.id, agency_id: A, direction: 'in', status: 'received', from_email: `elena.${w.tag}@e2e.test`, subject: `Selling ${w.tag}`, text: 'Can you appraise my home?' } as Record<string, unknown>)}`;
    await sql`insert into appointment ${sql({
      agency_id: A, contact_id: cora.id, created_by: w.a.owner.id, assigned_agent_id: w.a.agent.id, title: `Coffee ${w.tag}`, type: 'meeting',
      // Day 5: data-export books this agent an hour at day 3, and an agent's appointments may not overlap.
      starts_at: day(5), ends_at: new Date(day(5).getTime() + 3_600_000), timezone: 'Australia/Sydney', status: 'scheduled',
    } as Record<string, unknown>)}`;
    await sql`insert into note (agency_id, contact_id, author_id, body) values (${A}, ${cora.id}, ${w.a.owner.id}, ${`Prefers texts ${w.tag}`})`;

    // ── The agency's board ──
    await signIn(page, urls.agency, w.a.owner.email);
    await page.goto(`${urls.agency}/leads`);
    await expect(page.getByRole('heading', { name: 'Leads', exact: true })).toBeVisible();
    const rows = page.locator('tbody tr');
    await expect(rows.filter({ hasText: elena })).toHaveCount(1);
    await expect(rows.filter({ hasText: cora.name }).filter({ hasText: 'Enquiry' }).filter({ hasText: 'Hot' })).toHaveCount(1);
    await expect(rows.filter({ hasText: cora.name }).filter({ hasText: 'Auction' })).toHaveCount(1);
    await expect(rows.filter({ hasText: `Coffee ${w.tag}` })).toHaveCount(1);
    // The mock's Likelihood column: a lead score worked out in core (ADR 0134), drawn as a bar and a percentage.
    await expect(page.getByRole('columnheader', { name: 'Likelihood' })).toBeVisible();
    await expect(rows.filter({ hasText: cora.name }).filter({ hasText: 'Enquiry' }).getByText(/^\d{1,2}%$/)).toBeVisible();
    await shot(page, 'board');

    // The design's Converted and Lost pills: Converted holds the won lead and nothing open.
    await expect(page.getByRole('link', { name: 'Lost', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Converted', exact: true }).click();
    await expect(page).toHaveURL(/stage=converted/);
    await expect(page.locator('tbody tr').filter({ hasText: vera })).toHaveCount(1);
    await expect(page.locator('tbody tr').filter({ hasText: cora.name })).toHaveCount(0);
    await page.goto(`${urls.agency}/leads`);

    // More filters opens the likelihood pills; 80%+ keeps only the likely rows, in the URL.
    await page.getByRole('link', { name: 'More filters' }).click();
    await page.getByRole('link', { name: '80%+ High intent' }).click();
    await expect(page).toHaveURL(/min=80/);

    // Filters are links: Source → Email leaves the email only; Reset brings everything back.
    await page.goto(`${urls.agency}/leads?type=email`);
    await expect(page.locator('tbody tr').filter({ hasText: elena })).toHaveCount(1);
    await expect(page.locator('tbody tr').filter({ hasText: cora.name })).toHaveCount(0);
    await page.getByRole('link', { name: 'Reset filters' }).click();
    await expect(page).toHaveURL(/\/leads$/);

    // ── The workspace: View opens pages, not a popup ──
    await page.locator('tbody tr').filter({ hasText: cora.name }).filter({ hasText: 'Enquiry' }).getByRole('link', { name: 'View' }).click();
    await expect(page).toHaveURL(new RegExp(`/leads/${cora.id}$`));
    await expect(page.getByRole('heading', { name: cora.name })).toBeVisible();
    await expect(page.getByText(`Cora wants a family home soon (${w.tag}).`).first()).toBeVisible();
    await expect(page.getByText('AI generated').first()).toBeVisible();
    await expect(page.getByText(/^\d{1,2}\/100$/).first()).toBeVisible();
    await shot(page, 'ws-overview');

    for (const [key, label] of TABS) {
      await page.getByRole('link', { name: `Next: ${label}` }).click();
      await expect(page).toHaveURL(new RegExp(`/leads/${cora.id}/${key}$`));
      await expect(page.getByRole('link', { name: label, exact: true })).toHaveAttribute('aria-current', 'page');
      if (key === 'requirements') await expect(page.getByText('next three months').first()).toBeVisible();
      if (key === 'journey') {
        await expect(page.getByText('Lead captured').first()).toBeVisible();
        // Closing a lead as Converted writes status closed + outcome converted.
        await page.getByLabel('Lead status').selectOption('converted');
        await expect
          .poll(async () => (await sql`select count(*)::int as n from lead where contact_id = ${cora.id} and status = 'closed' and outcome = 'converted'`)[0]!.n, { timeout: 30_000 })
          .toBe(1);
      }
      if (key === 'tasks') await expect(page.getByText(`Coffee ${w.tag}`).first()).toBeVisible();
      if (key === 'notes') await expect(page.getByText(`Prefers texts ${w.tag}`)).toBeVisible();
      await shot(page, `ws-${key}`);
    }
    await expect(page.getByRole('link', { name: /^Next:/ })).toHaveCount(0);
    await page.getByRole('link', { name: 'Back: Tasks & Activities' }).click();
    await expect(page).toHaveURL(new RegExp(`/leads/${cora.id}/tasks$`));
    await page.getByRole('link', { name: 'Close and go back to all leads' }).click();
    await expect(page).toHaveURL(/\/leads$/);

    // ── The agent's board: their lead, not the agency's stray email ──
    const agent = await browser.newPage();
    await signIn(agent, urls.agent, w.a.agent.email);
    await agent.goto(`${urls.agent}/my-leads`);
    await expect(agent.getByRole('heading', { name: 'My leads' })).toBeVisible();
    await expect(agent.locator('tbody tr').filter({ hasText: cora.name }).first()).toBeVisible();
    await expect(agent.locator('tbody tr').filter({ hasText: elena })).toHaveCount(0);
    await agent.locator('tbody tr').filter({ hasText: cora.name }).first().getByRole('link', { name: 'View' }).click();
    await expect(agent).toHaveURL(new RegExp(`/my-leads/${cora.id}$`));
    await expect(agent.getByRole('heading', { name: cora.name })).toBeVisible();
    await shot(agent, 'agent-ws');
  } finally {
    await sql.end();
  }
});
