import { and, eq, inArray, sql } from 'drizzle-orm';
import { integrationAccount, socialPage, socialPost, socialPostTarget, type Db, type SocialPostMedia } from '@repo/db';
import { can, type Actor } from '../permissions';
import { IntegrationError } from '../integrations/accounts';
import { decryptToken, type TokenKeys } from '../integrations/crypto';
import { metaClientFromEnv, type MetaClient } from '../integrations/meta-oauth';
import { isStubToken, stubEnabled } from '../integrations/oauth';
import { ProviderError, type Fetch } from '../integrations/provider-http';
import { withAccessToken } from '../integrations/tokens';
import { memberContext } from '../platform/member-actor';
import { tiktokAudited, type SocialPostPlatform } from './post-schema';
import { mockPublisher, PUBLISHERS, PublishRefused, type PublishContext, type StepResult } from './publishers';
import { realSocialStorage, type SocialStorage } from './storage';

/**
 * ADR 0117: the publishing worker, on the minute tick. Only posts a person approved ever reach it (status
 * `scheduled` needs `approved_at` — a CHECK). Each tick:
 *   1. due scheduled posts become `publishing`;
 *   2. a few of their targets are claimed (FOR UPDATE SKIP LOCKED; the claim pushes `next_check_at` out as a lease,
 *      so an overlapping tick skips them) and stepped once — as the APPROVER, whose permission is asked again;
 *   3. a post whose targets are all done becomes `published`, or `failed` when any failed.
 * A step's network calls happen with no transaction open; each write is one statement.
 */

export const SOCIAL_PUBLISH_BATCH = 3;
/** Stop claiming new targets after this: the tick is 60 s for every job, and one step may move megabytes. */
const RUN_BUDGET_MS = 15_000;
// Raw SQL takes times as ISO strings: the driver refuses a Date there (found by smoke).
const LEASE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 5;
/** A held agency (sends paused) is looked at again after this. */
const HELD_MS = 10 * 60_000;

export type SocialWorkerDeps = {
  keys: TokenKeys | null;
  env?: NodeJS.ProcessEnv;
  fetch?: Fetch;
  storage?: SocialStorage;
  meta?: MetaClient | null;
  now?: () => Date;
  /** Only this post (the Publish now button runs its first step at once); the tick passes none. */
  postId?: string;
};

export type SocialPublishReport = { started: number; stepped: number; published: number; failed: number; retried: number; held: number };

type Claimed = { id: string; post_id: string; agency_id: string; platform: string; social_page_id: string | null; integration_account_id: string | null; options: Record<string, unknown>; status: string; state: Record<string, unknown>; attempts: number };

export async function runSocialPublishing(db: Db, deps: SocialWorkerDeps, limit = SOCIAL_PUBLISH_BATCH): Promise<SocialPublishReport> {
  const now = deps.now ?? (() => new Date());
  const env = deps.env ?? process.env;
  const report: SocialPublishReport = { started: 0, stepped: 0, published: 0, failed: 0, retried: 0, held: 0 };

  const started = await db.execute<{ id: string }>(sql`
    update social_post set status = 'publishing', updated_at = now()
     where id in (select id from social_post where status = 'scheduled' and scheduled_for <= ${now().toISOString()}::timestamptz and approved_at is not null
                     ${deps.postId ? sql`and id = ${deps.postId}` : sql``}
                   order by scheduled_for, id limit 20 for update skip locked)
     returning id`);
  report.started = [...started].length;

  const touched = new Set<string>();
  const startedAt = Date.now();
  // One target at a time, so the run stops claiming once its time is spent (what is left waits for the next tick).
  for (let n = 0; n < limit && Date.now() - startedAt < RUN_BUDGET_MS; n += 1) {
    const [t] = await db.execute<Claimed>(sql`
      update social_post_target t set next_check_at = ${new Date(now().getTime() + LEASE_MS).toISOString()}::timestamptz, updated_at = now()
       where t.id in (
         select t2.id from social_post_target t2 join social_post p on p.id = t2.post_id
          where p.status = 'publishing' and t2.status in ('pending', 'processing') ${deps.postId ? sql`and p.id = ${deps.postId}` : sql``}
            and (t2.next_check_at is null or t2.next_check_at <= ${now().toISOString()}::timestamptz)
          order by coalesce(t2.next_check_at, t2.created_at), t2.id
          limit 1 for update of t2 skip locked)
       returning t.id, t.post_id, t.agency_id, t.platform, t.social_page_id, t.integration_account_id, t.options, t.status, t.state, t.attempts`);
    if (!t) break;
    touched.add(t.post_id);
    report.stepped += 1;
    const outcome = await stepTarget(db, deps, t, env, now);
    if (outcome === 'held') report.held += 1;
    else if (outcome === 'retry') report.retried += 1;
    else if (outcome === 'failed') report.failed += 1;
    else if (outcome === 'published') report.published += 1;
  }
  // Also posts whose every target was already done when they started (a retried post with nothing owed).
  for (const r of started) touched.add(r.id);
  if (touched.size) await finishPosts(db, [...touched]);
  return report;
}

type Outcome = 'published' | 'processing' | 'retry' | 'failed' | 'held';

async function stepTarget(db: Db, deps: SocialWorkerDeps, t: Claimed, env: NodeJS.ProcessEnv, now: () => Date): Promise<Outcome> {
  const [post] = await db
    .select({ caption: socialPost.caption, media: socialPost.media, approvedBy: socialPost.approvedBy })
    .from(socialPost)
    .where(eq(socialPost.id, t.post_id))
    .limit(1);
  if (!post) return 'failed';
  const fail = (message: string) => write(db, t.id, { status: 'failed', lastError: message.slice(0, 500), nextCheckAt: null }).then(() => 'failed' as const);

  // As the person who approved it: their permission is asked again now.
  if (!post.approvedBy) return fail('The person who approved this post is no longer here. Publish it again.');
  const who = await memberContext(db, post.approvedBy);
  const actor = who.actor;
  if (!actor.agencyId || actor.agencyId !== t.agency_id) return fail('The person who approved this post is no longer in the agency. Publish it again.');
  if (who.sendsPaused) {
    await write(db, t.id, { nextCheckAt: new Date(now().getTime() + HELD_MS) });
    return 'held';
  }

  const platform = t.platform as SocialPostPlatform;
  try {
    const result = await withCredentials(db, deps, actor, t, env, async (token, accountId) => {
      const real = !isStubToken(token);
      if (!real && !stubEnabled(env)) throw new PublishRefused('This account was connected in test mode. Reconnect it.');
      const ctx: PublishContext = {
        platform,
        token,
        accountId,
        caption: post.caption,
        media: post.media as SocialPostMedia[],
        options: t.options ?? {},
        state: t.state ?? {},
        storage: deps.storage ?? realSocialStorage,
        fetch: deps.fetch ?? fetch,
        now,
        meta: deps.meta === undefined ? metaClientFromEnv(env) : deps.meta,
        tiktokAudited: tiktokAudited(env),
      };
      const publisher = real ? PUBLISHERS[platform] : mockPublisher;
      return t.status === 'pending' && !Object.keys(ctx.state).length ? publisher.publishPost(ctx) : publisher.checkPublishStatus(ctx);
    });
    return record(db, t.id, result, now);
  } catch (err) {
    if (err instanceof PublishRefused) return fail(err.message);
    if (err instanceof IntegrationError) {
      // expired → reconnect; forbidden/not_found → not theirs to use any more; unavailable → try later.
      if (err.code === 'unavailable') return retry(db, t, err.message, now);
      return fail(err.code === 'expired' ? `${err.message}. Reconnect it, then publish again.` : `This account can no longer be used by the person who approved the post (${err.message}).`);
    }
    if (err instanceof ProviderError) {
      if (err.kind === 'unauthorized' || err.kind === 'revoked') return fail('The platform refused the connection. Reconnect it, then publish again.');
      return retry(db, t, err.message, now);
    }
    console.error('[social] publish step failed', err instanceof Error ? err.message : err);
    return retry(db, t, 'Something went wrong while posting', now);
  }
}

/**
 * The token and the platform's id for the account. A Page target: the Page's own token (social:manage asked as the
 * approver). An account target: `withAccessToken`, which asks `integration:use` as the approver and renews.
 */
async function withCredentials(db: Db, deps: SocialWorkerDeps, actor: Actor, t: Claimed, env: NodeJS.ProcessEnv, use: (token: string, accountId: string) => Promise<StepResult>): Promise<StepResult> {
  if (!deps.keys) throw new IntegrationError('unavailable', 'Connectors are not set up on this server (INTEGRATION_TOKEN_KEY)');
  if (t.social_page_id) {
    const [page] = await db.select().from(socialPage).where(and(eq(socialPage.id, t.social_page_id), eq(socialPage.agencyId, t.agency_id))).limit(1);
    if (!page || (!page.pageTokenEnc && !page.integrationAccountId)) throw new PublishRefused('That Page is no longer connected. Choose it again under Social posts, then publish again.');
    // ADR 0118: a person's own Page is theirs alone; the agency's needs social:manage — both asked as the approver.
    if (page.ownerUserId ? page.ownerUserId !== actor.userId : !can(actor, 'social:manage', { type: 'social', agencyId: t.agency_id })) {
      throw new PublishRefused('The person who approved this post may no longer post to that Page.');
    }
    if (page.pageTokenEnc) return use(decryptToken(page.pageTokenEnc, { rowId: page.id, column: 'page_token' }, deps.keys), page.externalId);
    // A LinkedIn Company Page: its connection's token (renewed, integration:use asked), posting as the Page's URN.
    return withAccessToken(db, deps.keys, actor, page.integrationAccountId!, { env, fetch: deps.fetch }, (token) => use(token, page.externalId));
  }
  if (t.integration_account_id) {
    const [acc] = await db.select({ externalAccountId: integrationAccount.externalAccountId }).from(integrationAccount).where(eq(integrationAccount.id, t.integration_account_id)).limit(1);
    if (!acc) throw new PublishRefused('That account is no longer connected. Connect it again, then publish again.');
    return withAccessToken(db, deps.keys, actor, t.integration_account_id, { env, fetch: deps.fetch }, (token) => {
      // The platform's id for the account (LinkedIn's member, TikTok's open_id); the dev stub's connections have none.
      if (!acc.externalAccountId && !isStubToken(token)) throw new PublishRefused('That account was connected without its id. Reconnect it, then publish again.');
      return use(token, acc.externalAccountId ?? 'stub');
    });
  }
  throw new PublishRefused('That account is no longer connected. Connect it again, then publish again.');
}

async function write(db: Db, id: string, set: Partial<typeof socialPostTarget.$inferInsert>): Promise<void> {
  await db.update(socialPostTarget).set({ ...set, updatedAt: sql`now()` }).where(eq(socialPostTarget.id, id));
}

async function record(db: Db, id: string, r: StepResult, now: () => Date): Promise<Outcome> {
  if (r.kind === 'published') {
    await write(db, id, { status: 'published', externalPostId: r.externalPostId, url: r.url, publishedAt: now(), nextCheckAt: null, lastError: null, state: {} });
    return 'published';
  }
  await write(db, id, { status: 'processing', state: r.state, nextCheckAt: new Date(now().getTime() + r.checkInMs), lastError: null });
  return 'processing';
}

/** Try again later: 1, 2, 4, 8 minutes; the fifth failure is final. */
async function retry(db: Db, t: Claimed, message: string, now: () => Date): Promise<Outcome> {
  const attempts = t.attempts + 1;
  if (attempts >= MAX_ATTEMPTS) {
    await write(db, t.id, { status: 'failed', attempts, lastError: `${message.slice(0, 400)} (gave up after ${attempts} tries)`, nextCheckAt: null });
    return 'failed';
  }
  await write(db, t.id, { attempts, lastError: message.slice(0, 500), nextCheckAt: new Date(now().getTime() + 2 ** (attempts - 1) * 60_000) });
  return 'retry';
}

/** A publishing post with nothing left pending: published when every target went out, failed when any did not. */
async function finishPosts(db: Db, ids: string[]): Promise<void> {
  await db
    .update(socialPost)
    .set({
      status: sql`case when exists (select 1 from social_post_target t where t.post_id = ${socialPost.id} and t.status = 'failed') then 'failed' else 'published' end`,
      publishedAt: sql`case when exists (select 1 from social_post_target t where t.post_id = ${socialPost.id} and t.status = 'published') then coalesce(${socialPost.publishedAt}, now()) else ${socialPost.publishedAt} end`,
      updatedAt: sql`now()`,
    })
    .where(and(inArray(socialPost.id, ids), eq(socialPost.status, 'publishing'), sql`not exists (select 1 from social_post_target t where t.post_id = ${socialPost.id} and t.status in ('pending', 'processing'))`));
}
