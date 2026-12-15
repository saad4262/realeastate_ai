import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { integrationAccount, listing, property, socialPage, socialPost, socialPostTarget, type Db, type DbOrTx, type SocialPostMedia } from '@repo/db';
import { formatAddress } from '../listings/listing-schema';
import { can, type Actor } from '../permissions';
import { recordAudit } from '../audit';
import { integrationResource } from '../integrations/accounts';
import { listingScopeFilters } from '../listings/scope';
import {
  PLATFORM_LABEL,
  postProblems,
  saveDraftSchema,
  SOCIAL_MEDIA_TYPES,
  socialKeyBelongsTo,
  tiktokAudited,
  tiktokOptionsSchema,
  type SaveDraftInput,
  type SocialPostPlatform,
  type SocialPostStatus,
} from './post-schema';
import { SocialError } from './pages';
import { describeSocialObject, deleteSocialObject } from './storage';

/**
 * ADR 0117: social posts — drafts, the accounts they may go to, and the one door that lets one leave: `publishPost`,
 * pressed by a person. Every function asks can() in here (non-negotiable #2); the actor is the session's.
 * Network calls (HEADing the media) happen before any transaction.
 */

export type PostingAccount = {
  /** `page:<social_page id>` or `account:<integration_account id>` — what a target is chosen by. */
  ref: string;
  platform: SocialPostPlatform;
  name: string;
  owner: 'agency' | 'user';
};

const resourceOf = (p: { agencyId: string; createdBy: string | null }) => ({ type: 'social_post', agencyId: p.agencyId, ownerId: p.createdBy ?? undefined });

/**
 * The accounts this person may post to (ADR 0118): the agency's Facebook Pages and LinkedIn Company Pages (owners and
 * admins), their own Facebook Pages, and connected Instagram / LinkedIn / TikTok accounts they may use (their own; the
 * agency's for owners and admins). Two statements.
 */
export async function listPostingAccounts(db: DbOrTx, actor: Actor): Promise<PostingAccount[]> {
  const agencyId = actor.agencyId;
  if (!agencyId || !can(actor, 'social_post:create', { type: 'social_post', agencyId })) return [];
  const out: PostingAccount[] = [];
  const agencyPages = can(actor, 'social:manage', { type: 'social', agencyId });
  const pages = await db
    .select({ id: socialPage.id, platform: socialPage.platform, name: socialPage.name, ownerUserId: socialPage.ownerUserId })
    .from(socialPage)
    .where(
      and(
        eq(socialPage.agencyId, agencyId),
        // An Instagram row is only the agency's inbox: Instagram is posted to as its connection (below).
        inArray(socialPage.platform, ['facebook', 'linkedin']),
        // A Page posts with its own token; a Company Page with its connection's.
        or(sql`${socialPage.pageTokenEnc} is not null`, sql`${socialPage.integrationAccountId} is not null`),
        agencyPages ? or(isNull(socialPage.ownerUserId), eq(socialPage.ownerUserId, actor.userId)) : eq(socialPage.ownerUserId, actor.userId),
      ),
    )
    .orderBy(socialPage.platform, socialPage.createdAt, socialPage.id);
  for (const p of pages) {
    const owner = p.ownerUserId ? 'user' : 'agency';
    out.push({ ref: `page:${p.id}`, platform: p.platform as SocialPostPlatform, name: `${p.name} (${owner === 'agency' ? 'the agency’s' : 'yours'})`, owner });
  }
  const accounts = await db
    .select({ id: integrationAccount.id, provider: integrationAccount.provider, ownerType: integrationAccount.ownerType, ownerId: integrationAccount.ownerId, label: integrationAccount.externalAccountLabel })
    .from(integrationAccount)
    .where(and(eq(integrationAccount.agencyId, agencyId), inArray(integrationAccount.provider, ['instagram', 'linkedin', 'tiktok']), eq(integrationAccount.status, 'connected')))
    .orderBy(integrationAccount.createdAt, integrationAccount.id);
  for (const a of accounts) {
    if (!can(actor, 'integration:use', integrationResource({ agencyId, ownerType: a.ownerType, ownerId: a.ownerId }))) continue;
    const owner = a.ownerType === 'agency' ? 'agency' : 'user';
    const whose = owner === 'agency' ? 'the agency’s' : 'yours';
    out.push({ ref: `account:${a.id}`, platform: a.provider as SocialPostPlatform, name: a.label ? `${a.label} (${whose})` : `${PLATFORM_LABEL[a.provider as SocialPostPlatform]} (${whose})`, owner });
  }
  return out;
}

type Resolved = { platform: SocialPostPlatform; socialPageId: string | null; integrationAccountId: string | null; owner: 'agency' | 'user'; options: Record<string, unknown> };

/** Targets as chosen, each one an account this person may post to now. Refuses the whole list on any other. */
async function resolveTargets(db: DbOrTx, actor: Actor, wanted: { ref: string; options: Record<string, unknown> }[]): Promise<Resolved[]> {
  const mine = new Map((await listPostingAccounts(db, actor)).map((a) => [a.ref, a]));
  const seen = new Set<string>();
  const out: Resolved[] = [];
  for (const w of wanted) {
    if (seen.has(w.ref)) continue;
    seen.add(w.ref);
    const a = mine.get(w.ref);
    if (!a) throw new SocialError('forbidden', 'One of those accounts is not one you may post to. Reload and choose again.');
    const [kind, id] = w.ref.split(':') as ['page' | 'account', string];
    const options = a.platform === 'tiktok' ? tiktokOptionsSchema.parse(w.options ?? {}) : {};
    out.push({ platform: a.platform, socialPageId: kind === 'page' ? id : null, integrationAccountId: kind === 'account' ? id : null, owner: a.owner, options });
  }
  return out;
}

/** The media as storage says it is (HEAD + first bytes), in the order given. Network: call before a transaction. */
async function describeMedia(agencyId: string, keys: readonly string[]): Promise<SocialPostMedia[]> {
  const out: SocialPostMedia[] = [];
  const described = await Promise.all(keys.map(async (key) => ({ key, d: socialKeyBelongsTo(key, agencyId) ? await describeSocialObject(key) : null })));
  for (const { key, d } of described) {
    if (!d) throw new SocialError('not_found', 'A photo or video was not found. Upload it again.');
    out.push({ key, kind: SOCIAL_MEDIA_TYPES[d.contentType]!.kind, contentType: d.contentType, bytes: d.bytes });
  }
  return out;
}

async function loadPost(db: DbOrTx, actor: Actor, postId: string, action: 'social_post:read' | 'social_post:manage') {
  if (!actor.agencyId) throw new SocialError('forbidden', 'Sign in to an agency first');
  const [row] = await db.select().from(socialPost).where(and(eq(socialPost.id, postId), eq(socialPost.agencyId, actor.agencyId))).limit(1);
  if (!row || !can(actor, action, resourceOf(row))) throw new SocialError('not_found', 'That post was not found');
  return row;
}

/**
 * Save a draft — new (`social_post:create`) or an existing draft or failed post (`social_post:manage`; a failed one
 * becomes a draft again). A scheduled post is unscheduled first: what was approved is never edited under the approval.
 * `deps.describe` is the storage HEAD (a test passes a fake).
 */
export async function saveSocialDraft(
  db: Db,
  actor: Actor,
  raw: SaveDraftInput,
  deps: { describe?: (agencyId: string, keys: readonly string[]) => Promise<SocialPostMedia[]> } = {},
): Promise<{ id: string }> {
  const input = saveDraftSchema.parse(raw);
  const agencyId = actor.agencyId;
  if (!agencyId || !can(actor, 'social_post:create', { type: 'social_post', agencyId })) throw new SocialError('forbidden', 'You may not write social posts');
  const existing = input.id ? await loadPost(db, actor, input.id, 'social_post:manage') : null;
  if (existing && existing.status !== 'draft' && existing.status !== 'failed') {
    throw new SocialError('forbidden', existing.status === 'scheduled' ? 'Cancel the schedule before changing this post.' : 'This post has already gone out and cannot be changed here.');
  }
  if (existing?.status === 'failed') {
    // Some accounts may already show it: rewriting the post would send it to them twice.
    const [out] = await db.select({ id: socialPostTarget.id }).from(socialPostTarget).where(and(eq(socialPostTarget.postId, existing.id), eq(socialPostTarget.status, 'published'))).limit(1);
    if (out) throw new SocialError('forbidden', 'Some accounts already have this post. Try the failed ones again, or write a new post.');
  }
  if (input.listingId) {
    const [l] = await db.select({ id: listing.id }).from(listing).where(and(eq(listing.id, input.listingId), ...listingScopeFilters(actor))).limit(1);
    if (!l) throw new SocialError('not_found', 'That listing is not one you work on');
  }
  const targets = await resolveTargets(db, actor, input.targets);
  // Network before the transaction (CLAUDE.md).
  const media = await (deps.describe ?? describeMedia)(agencyId, input.mediaKeys);
  const ownerType = targets.some((t) => t.owner === 'agency') || existing?.ownerType === 'agency' ? 'agency' : 'user';

  const saved = await db.transaction(async (tx) => {
    let id = existing?.id;
    if (!id) {
      const [row] = await tx
        .insert(socialPost)
        .values({ agencyId, ownerType, createdBy: actor.userId, caption: input.caption, media, listingId: input.listingId, aiDrafted: input.aiDrafted })
        .returning({ id: socialPost.id });
      id = row!.id;
    } else {
      // Guarded on the status read above: a post that was approved meanwhile is not rewritten.
      const done = await tx
        .update(socialPost)
        .set({ ownerType, caption: input.caption, media, listingId: input.listingId, aiDrafted: existing!.aiDrafted || input.aiDrafted, status: 'draft', updatedAt: sql`now()` })
        .where(and(eq(socialPost.id, id), inArray(socialPost.status, ['draft', 'failed'])))
        .returning({ id: socialPost.id });
      if (!done.length) throw new SocialError('forbidden', 'This post changed meanwhile. Reload it.');
      await tx.delete(socialPostTarget).where(eq(socialPostTarget.postId, id));
    }
    if (targets.length) {
      await tx.insert(socialPostTarget).values(targets.map((t) => ({ postId: id!, agencyId, platform: t.platform, socialPageId: t.socialPageId, integrationAccountId: t.integrationAccountId, options: t.options })));
    }
    return { id: id! };
  });
  // Files taken off the draft, after the commit (a file with no row is invisible; a row with no file is a broken post).
  const kept = new Set(media.map((m) => m.key));
  await Promise.all((existing?.media ?? []).filter((m) => !kept.has(m.key)).map((m) => deleteSocialObject(m.key)));
  return saved;
}

/**
 * The one door out (CLAUDE.md #7): a PERSON publishes now or schedules a post. Asked as them: `social_post:manage`,
 * every target still one they may post to, and the post fit for each platform. Sets `approved_by/at` (the CHECK
 * that keeps every non-draft post approved) and records it in the audit log. A failed post's failed targets go
 * again; the ones that went out stay out. The worker does the rest.
 */
export async function publishSocialPost(
  db: Db,
  actor: Actor,
  postId: string,
  opts: { at?: Date | null; now?: Date; env?: NodeJS.ProcessEnv } = {},
): Promise<{ status: 'scheduled'; scheduledFor: Date; hasVideo: boolean }> {
  const now = opts.now ?? new Date();
  const post = await loadPost(db, actor, postId, 'social_post:manage');
  if (post.status !== 'draft' && post.status !== 'failed') throw new SocialError('forbidden', 'This post is already on its way.');
  const at = opts.at ?? now;
  if (at.getTime() < now.getTime() - 60_000) throw new SocialError('forbidden', 'Choose a time in the future.');
  if (at.getTime() > now.getTime() + 60 * 86_400_000) throw new SocialError('forbidden', 'Schedule up to 60 days ahead.');

  const targets = await db.select().from(socialPostTarget).where(eq(socialPostTarget.postId, postId));
  const owed = targets.filter((t) => t.status !== 'published');
  const mayUse = new Set((await listPostingAccounts(db, actor)).map((a) => a.ref));
  for (const t of owed) {
    const ref = t.socialPageId ? `page:${t.socialPageId}` : t.integrationAccountId ? `account:${t.integrationAccountId}` : '';
    if (!mayUse.has(ref)) throw new SocialError('forbidden', `You may not post to one of its ${PLATFORM_LABEL[t.platform as SocialPostPlatform]} accounts any more (disconnected, or not yours). Edit the post.`);
  }
  const problems = postProblems(post, owed.map((t) => ({ platform: t.platform as SocialPostPlatform, options: t.options })), { audited: tiktokAudited(opts.env) });
  if (problems.length) throw new SocialError('forbidden', problems.join(' '));

  return db.transaction(async (tx) => {
    const done = await tx
      .update(socialPost)
      .set({ status: 'scheduled', scheduledFor: at, approvedBy: actor.userId, approvedAt: now, updatedAt: sql`now()` })
      .where(and(eq(socialPost.id, postId), inArray(socialPost.status, ['draft', 'failed'])))
      .returning({ id: socialPost.id });
    if (!done.length) throw new SocialError('forbidden', 'This post changed meanwhile. Reload it.');
    await tx
      .update(socialPostTarget)
      .set({ status: 'pending', state: {}, attempts: 0, nextCheckAt: null, lastError: null, updatedAt: sql`now()` })
      .where(and(eq(socialPostTarget.postId, postId), eq(socialPostTarget.status, 'failed')));
    await recordAudit(tx, {
      agencyId: post.agencyId,
      actorUserId: actor.userId,
      action: 'social_post_approved',
      refId: postId,
      detail: { platforms: [...new Set(owed.map((t) => PLATFORM_LABEL[t.platform as SocialPostPlatform]))], scheduled: at.getTime() > now.getTime() + 60_000, aiDrafted: post.aiDrafted },
    });
    return { status: 'scheduled' as const, scheduledFor: at, hasVideo: post.media.some((m) => m.kind === 'video') };
  });
}

/** A scheduled post back to a draft, its approval withdrawn. Not once the worker has started on it. */
export async function unscheduleSocialPost(db: Db, actor: Actor, postId: string): Promise<void> {
  await loadPost(db, actor, postId, 'social_post:manage');
  const done = await db
    .update(socialPost)
    .set({ status: 'draft', scheduledFor: null, approvedBy: null, approvedAt: null, updatedAt: sql`now()` })
    .where(and(eq(socialPost.id, postId), eq(socialPost.status, 'scheduled')))
    .returning({ id: socialPost.id });
  if (!done.length) throw new SocialError('forbidden', 'Only a scheduled post that has not started can be cancelled.');
}

/** Delete our copy (never one that is going out right now). What a platform already shows stays there. */
export async function deleteSocialPost(db: Db, actor: Actor, postId: string): Promise<void> {
  const post = await loadPost(db, actor, postId, 'social_post:manage');
  const gone = await db
    .delete(socialPost)
    .where(and(eq(socialPost.id, postId), sql`${socialPost.status} <> 'publishing'`))
    .returning({ id: socialPost.id });
  if (!gone.length) throw new SocialError('forbidden', 'This post is going out right now. Try again in a minute.');
  // After the row: an orphaned file is invisible, a row with no file is a broken post.
  await Promise.all(post.media.map((m) => deleteSocialObject(m.key)));
}

export type SocialPostView = {
  id: string;
  ownerType: 'agency' | 'user';
  createdBy: string | null;
  authorName: string | null;
  caption: string;
  media: SocialPostMedia[];
  listingId: string | null;
  aiDrafted: boolean;
  status: SocialPostStatus;
  scheduledFor: Date | null;
  approvedAt: Date | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  mayManage: boolean;
  targets: {
    id: string;
    platform: SocialPostPlatform;
    ref: string | null;
    accountName: string | null;
    options: Record<string, unknown>;
    status: 'pending' | 'processing' | 'published' | 'failed';
    url: string | null;
    externalPostId: string | null;
    lastError: string | null;
    publishedAt: Date | null;
  }[];
};

/**
 * Posts this person may see, newest first, each with its targets — one statement (targets folded in as JSON).
 * Owners and admins see the agency's; everyone else their own.
 */
export async function listSocialPosts(db: DbOrTx, actor: Actor, opts: { id?: string; limit?: number } = {}): Promise<SocialPostView[]> {
  const agencyId = actor.agencyId;
  if (!agencyId || !actor.membershipRole) return [];
  // Someone else's post: only owners and admins may read those, so this asks for every post.
  const all = can(actor, 'social_post:read', { type: 'social_post', agencyId, ownerId: '\u0000' });
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  type Row = {
    id: string; owner_type: string; created_by: string | null; author_name: string | null; caption: string; media: SocialPostMedia[] | null; listing_id: string | null;
    ai_drafted: boolean; status: string; scheduled_for: string | Date | null; approved_at: string | Date | null; published_at: string | Date | null;
    created_at: string | Date; updated_at: string | Date; targets: Record<string, unknown>[] | null;
  };
  const rows = await db.execute<Row>(sql`
    select p.id, p.owner_type, p.created_by, u.name as author_name, p.caption, p.media, p.listing_id, p.ai_drafted, p.status,
           p.scheduled_for, p.approved_at, p.published_at, p.created_at, p.updated_at,
           (select coalesce(json_agg(json_build_object(
               'id', t.id, 'platform', t.platform, 'socialPageId', t.social_page_id, 'integrationAccountId', t.integration_account_id,
               'accountName', coalesce(sp.name, ia.external_account_label), 'options', t.options, 'status', t.status, 'url', t.url,
               'externalPostId', t.external_post_id, 'lastError', t.last_error, 'publishedAt', t.published_at
             ) order by t.created_at, t.id), '[]'::json)
              from social_post_target t
              left join social_page sp on sp.id = t.social_page_id
              left join integration_account ia on ia.id = t.integration_account_id
             where t.post_id = p.id) as targets
      from social_post p
      left join "user" u on u.id = p.created_by
     where p.agency_id = ${agencyId}
       ${all ? sql`` : sql`and p.created_by = ${actor.userId}`}
       ${opts.id ? sql`and p.id = ${opts.id}` : sql``}
     order by p.created_at desc, p.id desc
     limit ${limit}`);
  const d = (v: unknown) => (v ? new Date(v as string) : null);
  return [...rows].map((r) => ({
    id: r.id,
    ownerType: r.owner_type === 'agency' ? 'agency' : 'user',
    createdBy: r.created_by,
    authorName: r.author_name,
    caption: r.caption ?? '',
    media: r.media ?? [],
    listingId: r.listing_id,
    aiDrafted: Boolean(r.ai_drafted),
    status: r.status as SocialPostStatus,
    scheduledFor: d(r.scheduled_for),
    approvedAt: d(r.approved_at),
    publishedAt: d(r.published_at),
    createdAt: new Date(r.created_at),
    updatedAt: new Date(r.updated_at),
    mayManage: can(actor, 'social_post:manage', { type: 'social_post', agencyId, ownerId: r.created_by ?? undefined }),
    targets: (r.targets ?? []).map((t) => ({
      id: String(t.id),
      platform: t.platform as SocialPostPlatform,
      ref: t.socialPageId ? `page:${String(t.socialPageId)}` : t.integrationAccountId ? `account:${String(t.integrationAccountId)}` : null,
      accountName: (t.accountName as string | null) ?? null,
      options: (t.options as Record<string, unknown>) ?? {},
      status: t.status as SocialPostView['targets'][number]['status'],
      url: (t.url as string | null) ?? null,
      externalPostId: (t.externalPostId as string | null) ?? null,
      lastError: (t.lastError as string | null) ?? null,
      publishedAt: d(t.publishedAt),
    })),
  }));
}

export async function getSocialPost(db: DbOrTx, actor: Actor, postId: string): Promise<SocialPostView> {
  const [post] = await listSocialPosts(db, actor, { id: postId, limit: 1 });
  if (!post) throw new SocialError('not_found', 'That post was not found');
  return post;
}

/** The listings this person works on, newest first, for the composer's "About" choice. One statement. */
export async function listListingChoices(db: DbOrTx, actor: Actor, limit = 100): Promise<{ id: string; label: string }[]> {
  if (!actor.agencyId) return [];
  const rows = await db
    .select({ id: listing.id, status: listing.status, unit: property.unit, streetNumber: property.streetNumber, street: property.street, suburb: property.suburb, state: property.state, postcode: property.postcode })
    .from(listing)
    .innerJoin(property, eq(property.id, listing.propertyId))
    .where(and(...listingScopeFilters(actor)))
    .orderBy(desc(listing.updatedAt), listing.id)
    .limit(limit);
  return rows.map((r) => ({ id: r.id, label: `${formatAddress(r)}${r.status === 'live' ? '' : ` (${r.status.replace('_', ' ')})`}` }));
}
