// DETAIL-PAGES-PLAN step 6 (and step 7 on the public site): the agency page, the agent page, and writing a review there.
import { expect, test } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { passwordSession, useSession } from './helpers';

test('the agency and agent pages show SQL figures and their listings; a buyer reviews the agent; the agency cannot review itself', async ({ browser, page }) => {
  test.setTimeout(420_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const w = world();
  const sql = sqlClient();
  const slug = `${w.tag}-agent`;
  const shots = process.env.SHOTS;
  try {
    await sql`insert into agent_profile (user_id, slug, public, bio, specialties, years_experience)
      values (${w.a.agent.id}, ${slug}, true, 'Selling homes in Richmond for years.', ${['Inner-city apartments']}, 4)`;

    // Agency page: the snapshot, the people, and its listing for sale.
    await page.goto(`${urls.web}/agency/${w.tag}-a?show=for_sale`);
    await expect(page.getByRole('heading', { level: 1, name: `E2E a ${w.tag}` })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Market performance snapshot' })).toBeVisible();
    await expect(page.getByText('Properties for sale').first()).toBeVisible();
    await expect(page.locator('#properties').getByRole('link', { name: /1 E2E Street/ })).toBeVisible();
    await expect(page.getByRole('link', { name: 'E2E Agent' })).toHaveAttribute('href', `/agent/${slug}`);
    if (shots) await page.screenshot({ path: `${shots}/agency-page.png`, fullPage: true });

    // Agent page: profile facts from a public profile, the type table, the agency link.
    await page.goto(`${urls.web}/agent/${slug}?show=for_sale`);
    await expect(page.getByRole('heading', { level: 1, name: 'E2E Agent' })).toBeVisible();
    await expect(page.getByRole('link', { name: `E2E a ${w.tag}` })).toHaveAttribute('href', `/agency/${w.tag}-a`);
    await expect(page.getByText('4 years experience').first()).toBeVisible();
    await expect(page.getByText('Inner-city apartments')).toBeVisible();
    await expect(page.getByText('Houses').first()).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/agent-page.png`, fullPage: true });

    // A buyer (agency B's agent, a stranger to agency A) reviews the agent.
    const buyer = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await useSession(buyer, urls.web, await passwordSession(w.b.agent.email));
    const bp = await buyer.newPage();
    await bp.goto(`${urls.web}/agent/${slug}`);
    const form = bp.getByTestId('review-form');
    await form.getByLabel('4 stars').check({ force: true });
    await form.getByLabel(/What was it like/).fill(`Calm and clear ${w.tag}`);
    await form.getByRole('button', { name: 'Publish review' }).click();
    await expect(form.getByText('Thank you. Your review is published.')).toBeVisible({ timeout: 60_000 });
    await bp.reload();
    await expect(bp.getByTestId('public-review').filter({ hasText: `Calm and clear ${w.tag}` })).toBeVisible();
    await expect(bp.getByTestId('stars').first()).toContainText('4.0');
    const [row] = await sql`select agency_id, agent_user_id, stars from review where author_id = ${w.b.agent.id}`;
    expect(row).toEqual({ agency_id: w.a.agencyId, agent_user_id: w.a.agent.id, stars: 4 });
    const [bell] = await sql`select count(*)::int as n from notification where user_id = ${w.a.agent.id} and kind = 'review'`;
    expect(bell!.n).toBe(1);
    await buyer.close();

    // The agency's own people cannot review it.
    const own = await browser.newContext();
    await useSession(own, urls.web, await passwordSession(w.a.owner.email));
    const op = await own.newPage();
    await op.goto(`${urls.web}/agency/${w.tag}-a`);
    const ownForm = op.getByTestId('review-form');
    await ownForm.getByLabel('5 stars').check({ force: true });
    await ownForm.getByRole('button', { name: 'Publish review' }).click();
    await expect(ownForm.getByText('You cannot review your own agency or its agents')).toBeVisible({ timeout: 60_000 });
    await own.close();
  } finally {
    await sql`delete from review where agency_id = ${w.a.agencyId}`;
    await sql`delete from notification where agency_id = ${w.a.agencyId} and kind = 'review'`;
    await sql`delete from agent_profile where user_id = ${w.a.agent.id}`;
    await sql.end();
  }
});
