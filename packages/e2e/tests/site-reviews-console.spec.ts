// ADR 0128: a review rings the agent's bell; the agent replies in the console; only a platform admin hides one, with a
// reason the agency sees. The review is written in SQL here; writing one on the public pages is covered with them (step 6).
import { expect, test } from '@playwright/test';
import { sqlClient, world } from '../fixture';
import { urls } from '../playwright.config';
import { passwordSession, signIn, useSession } from './helpers';

const admin = process.env.E2E_ADMIN ?? 'http://admin.lvh.me:3001';

test('the reviewed agent replies; the platform admin hides it with a reason; the agency sees why', async ({ browser, page }) => {
  // Three console surfaces, each compiled on first visit by a dev server.
  test.setTimeout(480_000);
  const w = world();
  const sql = sqlClient();
  const comment = `Great to deal with ${w.tag}`;
  try {
    const [r] = await sql`insert into review (author_id, agency_id, agent_user_id, stars, comment)
      values (${w.b.agent.id}, ${w.a.agencyId}, ${w.a.agent.id}, 4, ${comment}) returning id`;
    // What saveReview writes with a new review: the agent's and the owner's bell.
    await sql`insert into notification (user_id, agency_id, kind, title, href, dedupe_key)
      values (${w.a.agent.id}, ${w.a.agencyId}, 'review', 'New 4-star review', '/my-reviews', ${`review:${r!.id}`})`;

    await signIn(page, urls.agent, w.a.agent.email);
    await page.goto(`${urls.agent}/my-reviews`);
    const item = page.getByTestId('review').filter({ hasText: comment });
    await expect(item).toBeVisible();
    await item.getByLabel(/Reply under this review/).fill('Thank you, it was a pleasure.');
    await item.getByRole('button', { name: 'Reply' }).click();
    await expect(item.getByText('Reply from the agency')).toBeVisible({ timeout: 60_000 });
    const [after] = await sql`select reply, replied_by from review where id = ${r!.id}`;
    expect(after).toEqual({ reply: 'Thank you, it was a pleasure.', replied_by: w.a.agent.id });

    const ctx = await browser.newContext();
    await useSession(ctx, admin, await passwordSession(w.admin.email));
    const adminPage = await ctx.newPage();
    await adminPage.goto(`${admin}/review-moderation`);
    const mod = adminPage.getByTestId('review').filter({ hasText: comment });
    await mod.getByLabel(/Why hide it/).fill('Names a private person');
    await mod.getByRole('button', { name: 'Hide review' }).click();
    await expect(mod.getByText('Hidden by the platform: Names a private person')).toBeVisible({ timeout: 60_000 });
    const [logged] = await sql`select action, actor_user_id, detail->>'reason' as reason from audit_log where ref_id = ${r!.id}`;
    expect(logged).toEqual({ action: 'review_hidden', actor_user_id: w.admin.id, reason: 'Names a private person' });
    await ctx.close();

    // A fresh browser: the agent's session cookie is shared across *.lvh.me and the agency host would refuse it.
    const ownerCtx = await browser.newContext();
    const owner = await ownerCtx.newPage();
    await signIn(owner, urls.agency, w.a.owner.email);
    await owner.goto(`${urls.agency}/reviews`);
    await expect(owner.getByTestId('review').filter({ hasText: comment }).getByText('Hidden by the platform: Names a private person')).toBeVisible();
    // The agency has no way to hide, edit or delete it.
    await expect(owner.getByRole('button', { name: /Hide|Delete|Edit/ })).toHaveCount(0);
    await ownerCtx.close();
  } finally {
    await sql`delete from audit_log where action = 'review_hidden' and agency_id = ${w.a.agencyId}`;
    await sql`delete from review where agency_id = ${w.a.agencyId}`;
    await sql`delete from notification where agency_id = ${w.a.agencyId} and kind = 'review'`;
    await sql.end();
  }
});
