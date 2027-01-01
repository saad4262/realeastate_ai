import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { review, reviewReport, type Db, type DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';
import { recordAudit } from '../audit';
import { webEmailConfirmed } from '../identity/auth-admin';
import { resolvePublicTarget, type AgentLeadTarget } from '../leads/create-agent-lead';
import { buildReviewNoticeEmail, type TransactionalMessage } from '../email';

/**
 * Reviews of agents and agencies on this site (ADR 0128); `reviews/` is the agency's Google reviews (ADR 0028).
 * Every rule is here and in can(); the apps only pass who and what. A rating is an SQL average over visible reviews,
 * never stored and never a model's.
 */

export type ReviewTarget = AgentLeadTarget;

export const reviewInputSchema = z.object({
  stars: z.coerce.number().int('Whole stars only').min(1, 'Pick 1 to 5 stars').max(5, 'Pick 1 to 5 stars'),
  comment: z.string().trim().max(1000, 'Up to 1,000 characters').default(''),
});
export type ReviewInput = z.infer<typeof reviewInputSchema>;

const replySchema = z.string().trim().min(1, 'Write a reply').max(1000, 'Up to 1,000 characters');
const reasonSchema = z.string().trim().min(3, 'Give a reason').max(500, 'Up to 500 characters');
const idSchema = z.string().uuid();

export class ReviewError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReviewError';
  }
}

/**
 * Write or update the author's review of an agent or an agency. One per person per agent and per agency; writing again
 * edits it (the agency stays the one it was first written about). Refused unless can('review:create'): signed in,
 * email verified (read from the account's auth project, never the browser), not a member of that agency (nor a member's
 * own website account, ADR 0151). A new review rings the bell of
 * the agent and the agency's owners, in the same transaction.
 */
export async function saveReview(
  db: Db,
  actor: Actor,
  target: ReviewTarget,
  input: unknown,
): Promise<{ reviewId: string; created: boolean; agencyId: string }> {
  const parsed = reviewInputSchema.safeParse(input);
  if (!parsed.success) throw new ReviewError(parsed.error.issues[0]?.message ?? 'Check the review');
  const resolved = await resolvePublicTarget(db, target);
  if (!resolved) throw new ReviewError('That agent or agency cannot be reviewed here');

  // ADR 0151: a website account is in its own auth project once it has one; asked there, before any write.
  const webVerified = await webEmailConfirmed(actor.userId);
  const [facts] = (await db.execute(sql`
    select
      exists (select 1 from auth.users a where a.id = ${actor.userId} and a.email_confirmed_at is not null) as verified,
      exists (select 1 from membership m where m.agency_id = ${resolved.agencyId} and m.status = 'active' and m.removed_at is null
        and (m.user_id = ${actor.userId}
          -- ADR 0151: a member's own website account (same email, the other realm) is still them.
          or m.user_id in (select c.id from "user" c join "user" me on me.id = ${actor.userId}
                           where c.realm = 'console' and lower(c.email) = lower(me.email)))) as member
  `)) as unknown as { verified: boolean; member: boolean }[];
  const verified = webVerified ?? Boolean(facts?.verified);
  if (!can(actor, 'review:create', { type: 'review', agencyId: resolved.agencyId, ownerId: actor.userId, emailVerified: verified, selfReview: Boolean(facts?.member) })) {
    throw new ReviewError(facts?.member ? 'You cannot review your own agency or its agents' : 'Confirm your email address before writing a review');
  }

  const agentUserId = 'agentUserId' in target ? target.agentUserId : null;
  return await db.transaction(async (tx) => {
    const values = { authorId: actor.userId, agencyId: resolved.agencyId, agentUserId, stars: parsed.data.stars, comment: parsed.data.comment };
    const set = { stars: parsed.data.stars, comment: parsed.data.comment, updatedAt: sql`now()` };
    const insert = tx.insert(review).values(values);
    const [row] = await (agentUserId
      ? insert.onConflictDoUpdate({ target: [review.authorId, review.agentUserId], targetWhere: sql`${review.agentUserId} is not null`, set })
      : insert.onConflictDoUpdate({ target: [review.authorId, review.agencyId], targetWhere: sql`${review.agentUserId} is null`, set })
    ).returning({ id: review.id, agencyId: review.agencyId, created: sql<boolean>`(xmax = 0)` });
    if (!row) throw new ReviewError('Could not save the review');

    if (row.created) {
      // The agent it is about, and the agency's owners: active members of the agency it was written about.
      await tx.execute(sql`
        insert into notification (user_id, agency_id, kind, title, body, href, dedupe_key)
        select m.user_id, m.agency_id, 'review',
          ${`New ${parsed.data.stars}-star review`},
          ${parsed.data.comment.slice(0, 300) || null},
          case when m.user_id = ${agentUserId} then '/my-reviews' else '/reviews' end,
          ${`review:${row.id}`}
        from membership m
        where m.agency_id = ${row.agencyId} and m.status = 'active' and m.removed_at is null
          and (m.role = 'owner' or m.user_id = ${agentUserId})
        on conflict do nothing`);
    }
    return { reviewId: row.id, created: Boolean(row.created), agencyId: row.agencyId };
  });
}

/** Delete one's own review. Nobody else can: not the agency, and not an admin (who hides instead). */
export async function deleteMyReview(db: DbOrTx, actor: Actor, reviewId: string): Promise<boolean> {
  if (!idSchema.safeParse(reviewId).success || !can(actor, 'review:manage_own', { type: 'review', ownerId: actor.userId })) return false;
  const done = await db.delete(review).where(and(eq(review.id, reviewId), eq(review.authorId, actor.userId))).returning({ id: review.id });
  return done.length > 0;
}

/** The agency's one reply under a review: the reviewed agent, or an owner or admin. Never an edit of the review. */
export async function replyToReview(db: DbOrTx, actor: Actor, reviewId: string, text: unknown): Promise<void> {
  const reply = replySchema.safeParse(text);
  if (!reply.success) throw new ReviewError(reply.error.issues[0]?.message ?? 'Write a reply');
  if (!idSchema.safeParse(reviewId).success) throw new ReviewError('No such review');
  const [r] = await db.select({ agencyId: review.agencyId, agentUserId: review.agentUserId }).from(review).where(eq(review.id, reviewId)).limit(1);
  if (!r || !can(actor, 'review:reply', { type: 'review', agencyId: r.agencyId, ownerId: r.agentUserId ?? undefined })) {
    throw new ReviewError('You cannot reply to that review');
  }
  await db.update(review).set({ reply: reply.data, repliedBy: actor.userId, repliedAt: sql`now()` }).where(eq(review.id, reviewId));
}

/** A platform admin hides a review, with a reason, and the agency's audit log says so (ADR 0128). */
export async function hideReview(db: Db, actor: Actor, reviewId: string, reason: unknown): Promise<void> {
  const why = reasonSchema.safeParse(reason);
  if (!why.success) throw new ReviewError(why.error.issues[0]?.message ?? 'Give a reason');
  if (!idSchema.safeParse(reviewId).success) throw new ReviewError('No such review');
  if (!can(actor, 'review:hide', { type: 'review' })) throw new ReviewError('Only a platform admin can hide a review');
  await db.transaction(async (tx) => {
    const [r] = await tx
      .update(review)
      .set({ hiddenAt: sql`now()`, hiddenBy: actor.userId, hiddenReason: why.data })
      .where(and(eq(review.id, reviewId), sql`${review.hiddenAt} is null`))
      .returning({ agencyId: review.agencyId });
    if (!r) throw new ReviewError('That review is already hidden, or gone');
    await recordAudit(tx, { agencyId: r.agencyId, actorUserId: actor.userId, action: 'review_hidden', refId: reviewId, detail: { reason: why.data } });
  });
}

/** Report a review, once per person. True when this report is new. */
export async function reportReview(db: DbOrTx, actor: Actor, reviewId: string, reason: unknown): Promise<boolean> {
  const why = reasonSchema.safeParse(reason);
  if (!why.success) throw new ReviewError(why.error.issues[0]?.message ?? 'Give a reason');
  if (!idSchema.safeParse(reviewId).success || !can(actor, 'review:report', { type: 'review' })) throw new ReviewError('Sign in to report a review');
  const made = await db
    .insert(reviewReport)
    .values({ reviewId, reporterId: actor.userId, reason: why.data })
    .onConflictDoNothing()
    .returning({ id: reviewReport.id });
  return made.length > 0;
}

/** `lastYear`: how many of `count` were written in the last 12 months. */
export type Rating = { stars: number; count: number; lastYear: number };

/**
 * Stars for these agents and agencies, in one statement. An agent's are the reviews about them; an agency's are every
 * review with its id, direct and its agents'. Hidden reviews never count. Absent from the maps: no reviews yet.
 */
export async function ratings(db: DbOrTx, ids: { agents?: string[]; agencies?: string[] }): Promise<{ agents: Map<string, Rating>; agencies: Map<string, Rating> }> {
  const agents = (ids.agents ?? []).filter((id) => idSchema.safeParse(id).success);
  const agencies = (ids.agencies ?? []).filter((id) => idSchema.safeParse(id).success);
  const out = { agents: new Map<string, Rating>(), agencies: new Map<string, Rating>() };
  if (!agents.length && !agencies.length) return out;
  const arr = (xs: string[]) => sql`array[${sql.join(xs.length ? xs.map((x) => sql`${x}`) : [sql`null`], sql`, `)}]::uuid[]`;
  const rows = (await db.execute(sql`
    select 'agent' as kind, r.agent_user_id::text as id, round(avg(r.stars)::numeric, 1)::float8 as stars, count(*)::int as count,
      (count(*) filter (where r.created_at > now() - interval '12 months'))::int as last_year
    from review r where r.hidden_at is null and r.agent_user_id = any(${arr(agents)}) group by r.agent_user_id
    union all
    select 'agency', r.agency_id::text, round(avg(r.stars)::numeric, 1)::float8, count(*)::int,
      (count(*) filter (where r.created_at > now() - interval '12 months'))::int
    from review r where r.hidden_at is null and r.agency_id = any(${arr(agencies)}) group by r.agency_id
  `)) as unknown as { kind: 'agent' | 'agency'; id: string; stars: number; count: number; last_year: number }[];
  for (const r of rows) (r.kind === 'agent' ? out.agents : out.agencies).set(r.id, { stars: Number(r.stars), count: Number(r.count), lastYear: Number(r.last_year) });
  return out;
}

export type PublicReview = {
  id: string;
  stars: number;
  comment: string;
  /** The reviewer's first name only: a review is public, its author's surname and email are not. */
  author: string;
  /** The agent it is about, on an agency's list; null for a review of the agency itself. */
  agentName: string | null;
  createdAt: Date;
  reply: string | null;
  repliedAt: Date | null;
};

const firstName = sql<string>`coalesce(nullif(split_part(trim(au.name), ' ', 1), ''), 'A buyer')`;
const agentName = sql<string | null>`(select max(la.snapshot_name) from listing_agent la where la.user_id = r.agent_user_id)`;

type Row = { id: string; stars: number; comment: string; author: string; agent_name: string | null; created_at: Date | string; reply: string | null; replied_at: Date | string | null };
const toPublic = (r: Row): PublicReview => ({
  id: r.id,
  stars: Number(r.stars),
  comment: r.comment,
  author: r.author,
  agentName: r.agent_name,
  createdAt: new Date(r.created_at),
  reply: r.reply,
  repliedAt: r.replied_at ? new Date(r.replied_at) : null,
});

/** The visible reviews of an agent, or of an agency (direct and its agents'), newest first. One statement. */
export async function publicReviews(db: DbOrTx, target: ReviewTarget, limit = 20): Promise<PublicReview[]> {
  const id = 'agentUserId' in target ? target.agentUserId : target.agencyId;
  if (!idSchema.safeParse(id).success) return [];
  const scope = 'agentUserId' in target ? sql`r.agent_user_id = ${id}` : sql`r.agency_id = ${id}`;
  const rows = (await db.execute(sql`
    select r.id, r.stars, r.comment, ${firstName} as author, ${agentName} as agent_name, r.created_at, r.reply, r.replied_at
    from review r join "user" au on au.id = r.author_id
    where r.hidden_at is null and ${scope}
    order by r.created_at desc, r.id desc
    limit ${Math.min(Math.max(limit, 1), 50)}
  `)) as unknown as Row[];
  return rows.map(toPublic);
}

/** The signed-in person's own review of this agent or agency, to edit it. */
export async function myReview(db: DbOrTx, actor: Actor, target: ReviewTarget): Promise<{ id: string; stars: number; comment: string } | null> {
  if (!can(actor, 'review:manage_own', { type: 'review', ownerId: actor.userId })) return null;
  const id = 'agentUserId' in target ? target.agentUserId : target.agencyId;
  if (!idSchema.safeParse(id).success) return null;
  const where = 'agentUserId' in target
    ? and(eq(review.authorId, actor.userId), eq(review.agentUserId, id))
    : and(eq(review.authorId, actor.userId), eq(review.agencyId, id), sql`${review.agentUserId} is null`);
  const [r] = await db.select({ id: review.id, stars: review.stars, comment: review.comment }).from(review).where(where).limit(1);
  return r ?? null;
}

export type ConsoleReview = PublicReview & { agentUserId: string | null; hiddenReason: string | null; reports: number; mayReply: boolean };

/**
 * The console's Reviews page: the agency's reviews (`mine`: only those about the actor). Hidden ones stay listed, with
 * the platform's reason, so the agency can see what happened. One statement.
 */
export async function consoleReviews(db: DbOrTx, actor: Actor, opts: { mine?: boolean } = {}): Promise<ConsoleReview[]> {
  if (!actor.agencyId || !can(actor, 'review:read', { type: 'review', agencyId: actor.agencyId })) return [];
  const rows = (await db.execute(sql`
    select r.id, r.stars, r.comment, ${firstName} as author, r.agent_user_id, ${agentName} as agent_name,
      r.created_at, r.reply, r.replied_at, r.hidden_reason,
      (select count(*)::int from review_report rr where rr.review_id = r.id) as reports
    from review r join "user" au on au.id = r.author_id
    where r.agency_id = ${actor.agencyId} ${opts.mine ? sql`and r.agent_user_id = ${actor.userId}` : sql``}
    order by r.created_at desc, r.id desc
    limit 200
  `)) as unknown as (Row & { agent_user_id: string | null; hidden_reason: string | null; reports: number })[];
  return rows.map((r) => ({
    ...toPublic(r),
    agentUserId: r.agent_user_id,
    hiddenReason: r.hidden_reason,
    reports: Number(r.reports),
    mayReply: can(actor, 'review:reply', { type: 'review', agencyId: actor.agencyId, ownerId: r.agent_user_id ?? undefined }),
  }));
}

export type AdminReview = PublicReview & { agencyName: string; hiddenReason: string | null; reports: number; reportReasons: string[] };

/** The platform admin's moderation list: reported first, then newest. One statement. */
export async function adminReviews(db: DbOrTx, actor: Actor): Promise<AdminReview[]> {
  if (!can(actor, 'review:hide', { type: 'review' })) return [];
  const rows = (await db.execute(sql`
    select r.id, r.stars, r.comment, ${firstName} as author, a.name as agency_name, ${agentName} as agent_name,
      r.created_at, r.reply, r.replied_at, r.hidden_reason,
      (select count(*)::int from review_report rr where rr.review_id = r.id) as reports,
      coalesce((select array_agg(rr.reason order by rr.created_at desc) from review_report rr where rr.review_id = r.id), '{}') as reasons
    from review r join "user" au on au.id = r.author_id join agency a on a.id = r.agency_id
    order by reports desc, r.created_at desc, r.id desc
    limit 200
  `)) as unknown as (Row & { agency_name: string; hidden_reason: string | null; reports: number; reasons: string[] })[];
  return rows.map((r) => ({
    ...toPublic(r),
    agencyName: r.agency_name,
    hiddenReason: r.hidden_reason,
    reports: Number(r.reports),
    reportReasons: r.reasons ?? [],
  }));
}

/**
 * Email the people whose bell a new review rang (ADR 0128): the agent it is about and the agency's owners. After the
 * response and outside the write, as lead notices are; a mail failure loses nothing (the bell has it). One read.
 */
export async function notifyNewReview(
  db: DbOrTx,
  deps: { mailer: { sender: { from: { email: string; name: string }; postalAddress: string }; transport: { send: (m: TransactionalMessage) => Promise<{ ok: boolean; error?: string }> } }; urls: { agentUrl: string; agencyUrl: string } },
  reviewId: string,
): Promise<{ sent: number; failed: number }> {
  const rows = (await db.execute(sql`
    select u.email, u.name, m.role, (m.user_id = r.agent_user_id) as is_agent, a.name as agency_name,
      (select max(la.snapshot_name) from listing_agent la where la.user_id = r.agent_user_id) as agent_name,
      r.stars, r.comment
    from review r
    join agency a on a.id = r.agency_id
    join membership m on m.agency_id = r.agency_id and m.status = 'active' and m.removed_at is null
      and (m.role = 'owner' or m.user_id = r.agent_user_id)
    join "user" u on u.id = m.user_id
    where r.id = ${reviewId} and r.hidden_at is null and u.email is not null
  `)) as unknown as { email: string; name: string | null; role: string; is_agent: boolean; agency_name: string; agent_name: string | null; stars: number; comment: string }[];
  const out = { sent: 0, failed: 0 };
  for (const p of rows) {
    const message = buildReviewNoticeEmail({
      to: { email: p.email, ...(p.name ? { name: p.name } : {}) },
      from: deps.mailer.sender.from,
      postalAddress: deps.mailer.sender.postalAddress,
      agencyName: p.agency_name,
      about: p.is_agent ? 'you' : (p.agent_name ?? 'the agency'),
      stars: Number(p.stars),
      comment: p.comment,
      consoleUrl: p.is_agent ? `${deps.urls.agentUrl}/my-reviews` : `${deps.urls.agencyUrl}/reviews`,
    });
    const result = await deps.mailer.transport.send(message);
    if (result.ok) out.sent += 1;
    else {
      out.failed += 1;
      console.error(`[review-notice] notice for review ${reviewId} not sent: ${result.error}`);
    }
  }
  return out;
}
