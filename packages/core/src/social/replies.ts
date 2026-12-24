import { and, desc, eq, sql } from 'drizzle-orm';
import { contact, socialIdentity, socialMessage, socialPage, socialRead, socialReply, user, type Db, type DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';
import { IntegrationError } from '../integrations/accounts';
import { decryptToken } from '../integrations/crypto';
import { INSTAGRAM_GRAPH } from '../integrations/instagram-oauth';
import { graphPostForm } from '../integrations/meta-oauth';
import { isStubToken } from '../integrations/oauth';
import { call, ProviderError } from '../integrations/provider-http';
import { withAccessToken } from '../integrations/tokens';
import { metaClient, SocialError, type SocialDeps } from './pages';

/**
 * Conversations with the agency's own Pages, and answering them (ADR 0135). A conversation is one sender
 * (`social_identity`); what they wrote is `social_message`, what the agency answered is `social_reply`. Owners and
 * admins read (`social:read`) and answer (`social:reply`). Meta's docs, read 2026-12-24 (v27.0):
 *  - Facebook DM: POST graph.facebook.com/{page}/messages, `recipient {id: PSID}`, `messaging_type RESPONSE`, Page token;
 *  - Instagram DM: POST graph.instagram.com/me/messages, JSON `{recipient:{id: IGSID}, message:{text}}`, Bearer token;
 *  - Instagram comment: POST graph.instagram.com/{comment}/replies, JSON `{message}`;
 *  - a DM only inside the standard messaging window: 24 hours from the person's last message.
 * A Facebook comment is answered on Facebook: replying needs `pages_manage_engagement`, which is not asked for.
 */

export const SOCIAL_REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Instagram's limit is 1,000 bytes of UTF-8; Facebook's is larger. One rule for both. */
export const MAX_SOCIAL_REPLY_BYTES = 1000;

export type SocialConversationRow = {
  identityId: string;
  platform: 'facebook' | 'instagram';
  senderName: string | null;
  contactId: string | null;
  contactName: string | null;
  pageName: string;
  /** Their newest message's kind: a DM or a comment. */
  kind: 'dm' | 'comment';
  intent: string | null;
  preview: string;
  lastFromUs: boolean;
  lastAt: Date;
  /** Their newest message: unread and "waiting" are measured from it. */
  lastInAt: Date;
  unread: boolean;
};

const at = (v: Date | string) => (v instanceof Date ? v : new Date(v));

function mayRead(actor: Actor): string {
  if (!actor.agencyId || !can(actor, 'social:read', { type: 'social', agencyId: actor.agencyId })) {
    throw new SocialError('forbidden', 'Only an owner or admin reads the agency’s Facebook and Instagram messages');
  }
  return actor.agencyId;
}

/**
 * The senders who wrote to the agency's Pages, newest activity first, with this person's unread. One statement.
 * shortcut: groups every message of the agency to find the newest senders; fine at thousands of messages an agency —
 * keep a `last_message_at` on `social_identity` when an agency passes ~100k.
 */
export async function listSocialConversations(db: DbOrTx, actor: Actor, limit = 100): Promise<SocialConversationRow[]> {
  const agencyId = mayRead(actor);
  const rows = await db.execute<{
    identity_id: string;
    platform: 'facebook' | 'instagram';
    display_name: string | null;
    contact_id: string | null;
    contact_name: string | null;
    page_name: string;
    kind: 'dm' | 'comment';
    intent: string | null;
    text: string;
    last_in: Date | string;
    reply_text: string | null;
    reply_at: Date | string | null;
    last_read_at: Date | string | null;
  }>(sql`
    with recent as (
      select m.identity_id, max(m.sent_at) as last_in
      from social_message m where m.agency_id = ${agencyId}
      group by m.identity_id order by last_in desc limit ${Math.min(Math.max(limit, 1), 200)}
    )
    select i.id as identity_id, i.platform, i.display_name, i.contact_id, c.name as contact_name,
      lm.page_name, lm.kind, lm.intent, lm.text, recent.last_in,
      lr.text as reply_text, lr.created_at as reply_at, r.last_read_at
    from recent
    join social_identity i on i.id = recent.identity_id
    join lateral (
      select m.kind, m.intent, m.text, p.name as page_name from social_message m join social_page p on p.id = m.social_page_id
      where m.identity_id = i.id order by m.sent_at desc limit 1
    ) lm on true
    left join lateral (
      select x.text, x.created_at from social_reply x where x.identity_id = i.id and x.status <> 'failed' order by x.created_at desc limit 1
    ) lr on true
    left join contact c on c.id = i.contact_id
    left join social_read r on r.identity_id = i.id and r.user_id = ${actor.userId}
    order by greatest(recent.last_in, coalesce(lr.created_at, recent.last_in)) desc`);
  return rows.map((r) => {
    const lastIn = at(r.last_in);
    const replyAt = r.reply_at == null ? null : at(r.reply_at);
    const ours = Boolean(replyAt && replyAt > lastIn);
    const read = r.last_read_at == null ? null : at(r.last_read_at);
    return {
      identityId: r.identity_id,
      platform: r.platform,
      senderName: r.display_name,
      contactId: r.contact_id,
      contactName: r.contact_name,
      pageName: r.page_name,
      kind: r.kind,
      intent: r.intent,
      preview: (ours ? r.reply_text! : r.text).slice(0, 160),
      lastFromUs: ours,
      lastAt: ours ? replyAt! : lastIn,
      lastInAt: lastIn,
      unread: !read || lastIn > read,
    };
  });
}

/** How the agency may answer now, from their newest message. Pure: the tests drive it. */
export type ReplyMode = { ok: true; kind: 'dm' | 'comment' } | { ok: false; why: string };

export function replyMode(last: { platform: string; kind: string; sentAt: Date } | null, now: Date): ReplyMode {
  if (!last) return { ok: false, why: 'They have not written yet.' };
  if (last.kind === 'comment') {
    return last.platform === 'instagram' ? { ok: true, kind: 'comment' } : { ok: false, why: 'Reply to Facebook comments on Facebook.' };
  }
  if (now.getTime() - last.sentAt.getTime() > SOCIAL_REPLY_WINDOW_MS) {
    return { ok: false, why: 'Meta allows a reply within 24 hours of their last message. Answer them when they write again, or by email or text.' };
  }
  return { ok: true, kind: 'dm' };
}

export type SocialConversationView = {
  identityId: string;
  platform: 'facebook' | 'instagram';
  senderName: string | null;
  pageName: string;
  contact: { id: string; name: string } | null;
  messages: { id: string; direction: 'in' | 'out'; kind: 'dm' | 'comment'; text: string; at: Date; byName: string | null; status: string | null; error: string | null; intent: string | null }[];
  /** What the AI read their newest message as (selling, buying, renting, other): a label, never an action. */
  intent: string | null;
  /** Decided here by can() and Meta's rules; the action asks again. */
  reply: ReplyMode;
};

type Head = {
  id: string;
  platform: 'facebook' | 'instagram';
  externalUserId: string;
  displayName: string | null;
  contactId: string | null;
  contactName: string | null;
};

async function loadIdentity(db: DbOrTx, agencyId: string, identityId: string): Promise<Head> {
  if (!/^[0-9a-f-]{36}$/i.test(identityId)) throw new SocialError('not_found', 'That conversation was not found');
  const [row] = await db
    .select({ id: socialIdentity.id, platform: socialIdentity.platform, externalUserId: socialIdentity.externalUserId, displayName: socialIdentity.displayName, contactId: socialIdentity.contactId, contactName: contact.name })
    .from(socialIdentity)
    .leftJoin(contact, eq(contact.id, socialIdentity.contactId))
    .where(and(eq(socialIdentity.id, identityId), eq(socialIdentity.agencyId, agencyId)))
    .limit(1);
  if (!row) throw new SocialError('not_found', 'That conversation was not found');
  return row as Head;
}

/** One sender's conversation, oldest first (the last 200 each way), marked read for this person. Four statements. */
export async function getSocialConversation(db: Db, actor: Actor, identityId: string, now = new Date()): Promise<SocialConversationView> {
  const agencyId = mayRead(actor);
  const who = await loadIdentity(db, agencyId, identityId);
  const [ins, outs] = await Promise.all([
    db
      .select({ id: socialMessage.id, kind: socialMessage.kind, text: socialMessage.text, at: socialMessage.sentAt, intent: socialMessage.intent, pageName: socialPage.name })
      .from(socialMessage)
      .innerJoin(socialPage, eq(socialPage.id, socialMessage.socialPageId))
      .where(eq(socialMessage.identityId, who.id))
      .orderBy(desc(socialMessage.sentAt))
      .limit(200),
    db
      .select({ id: socialReply.id, kind: socialReply.kind, text: socialReply.text, at: socialReply.createdAt, status: socialReply.status, error: socialReply.error, byName: sql<string | null>`coalesce(${user.name}, ${user.email})` })
      .from(socialReply)
      .leftJoin(user, eq(user.id, socialReply.sentBy))
      .where(eq(socialReply.identityId, who.id))
      .orderBy(desc(socialReply.createdAt))
      .limit(200),
  ]);
  await db
    .insert(socialRead)
    .values({ identityId: who.id, userId: actor.userId, agencyId })
    .onConflictDoUpdate({ target: [socialRead.identityId, socialRead.userId], set: { lastReadAt: sql`now()` } });
  const newest = ins[0];
  const messages = [
    ...ins.map((m) => ({ id: m.id, direction: 'in' as const, kind: m.kind as 'dm' | 'comment', text: m.text, at: m.at, byName: null, status: null, error: null, intent: m.intent ?? null })),
    ...outs.map((m) => ({ id: m.id, direction: 'out' as const, kind: m.kind as 'dm' | 'comment', text: m.text, at: m.at, byName: m.byName, status: m.status, error: m.error, intent: null })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  const reply = can(actor, 'social:reply', { type: 'social', agencyId })
    ? replyMode(newest ? { platform: who.platform, kind: newest.kind, sentAt: newest.at } : null, now)
    : ({ ok: false, why: 'Only an owner or admin answers the agency’s Pages.' } as const);
  return {
    identityId: who.id,
    platform: who.platform,
    senderName: who.displayName,
    pageName: newest?.pageName ?? '',
    contact: who.contactId && who.contactName ? { id: who.contactId, name: who.contactName } : null,
    messages,
    intent: newest?.intent ?? null,
    reply,
  };
}

/**
 * Answer a sender on the Page they wrote to: their newest message decides how (a DM, or a reply under an Instagram
 * comment). Written `queued` first, so a call that never comes back is still on the record; then `sent` or `failed`.
 * The network call is outside any transaction.
 */
export async function sendSocialReply(db: Db, actor: Actor, identityId: string, rawText: string, d: SocialDeps & { now?: () => Date }): Promise<{ id: string; status: 'sent' | 'failed'; error: string | null }> {
  if (!actor.agencyId || !can(actor, 'social:reply', { type: 'social', agencyId: actor.agencyId })) {
    throw new SocialError('forbidden', 'Only an owner or admin answers the agency’s Pages');
  }
  const agencyId = actor.agencyId;
  const text = rawText.trim();
  if (!text) throw new SocialError('invalid', 'Write the message first.');
  if (Buffer.byteLength(text, 'utf8') > MAX_SOCIAL_REPLY_BYTES) throw new SocialError('invalid', 'A Facebook or Instagram reply can be at most about 1,000 characters.');

  const who = await loadIdentity(db, agencyId, identityId);
  const [last] = await db
    .select({
      id: socialMessage.id,
      kind: socialMessage.kind,
      externalId: socialMessage.externalId,
      sentAt: socialMessage.sentAt,
      pageId: socialPage.id,
      pageExternalId: socialPage.externalId,
      pageTokenEnc: socialPage.pageTokenEnc,
      accountId: socialPage.integrationAccountId,
    })
    .from(socialMessage)
    .innerJoin(socialPage, eq(socialPage.id, socialMessage.socialPageId))
    .where(eq(socialMessage.identityId, who.id))
    .orderBy(desc(socialMessage.sentAt))
    .limit(1);
  const mode = replyMode(last ? { platform: who.platform, kind: last.kind, sentAt: last.sentAt } : null, (d.now ?? (() => new Date()))());
  if (!mode.ok || !last) throw new SocialError('invalid', mode.ok ? 'They have not written yet.' : mode.why);

  const [row] = await db
    .insert(socialReply)
    .values({ agencyId, socialPageId: last.pageId, identityId: who.id, inReplyTo: mode.kind === 'comment' ? last.id : null, kind: mode.kind, text, sentBy: actor.userId })
    .returning({ id: socialReply.id });
  const id = row!.id;

  let externalId: string | null = null;
  let error: string | null = null;
  try {
    externalId = await deliverSocialReply(db, actor, d, { platform: who.platform, kind: mode.kind, recipient: who.externalUserId, commentId: last.externalId, page: { id: last.pageId, externalId: last.pageExternalId, tokenEnc: last.pageTokenEnc, accountId: last.accountId }, text });
  } catch (err) {
    // Ours, Meta's or the connection's own words; anything else is not shown.
    error = err instanceof SocialError || err instanceof ProviderError || err instanceof IntegrationError ? err.message : 'Meta could not be reached. Try again.';
  }
  await db
    .update(socialReply)
    .set({ status: error ? 'failed' : 'sent', error, externalId, updatedAt: sql`now()` })
    .where(eq(socialReply.id, id));
  return { id, status: error ? 'failed' : 'sent', error };
}

export type Delivery = {
  platform: 'facebook' | 'instagram';
  kind: 'dm' | 'comment';
  recipient: string;
  commentId: string;
  page: { id: string; externalId: string; tokenEnc: string | null; accountId: string | null };
  text: string;
};

/** The one call to Meta. Returns Meta's id for what was sent. A stub connection (dev) sends nothing. */
export async function deliverSocialReply(db: Db, actor: Actor, d: SocialDeps, x: Delivery): Promise<string> {
  const fetchImpl = d.fetch ?? fetch;
  if (x.platform === 'facebook') {
    if (!x.page.tokenEnc) throw new SocialError('not_connected', 'This Facebook Page needs connecting again in Social inbox.');
    const token = decryptToken(x.page.tokenEnc, { rowId: x.page.id, column: 'page_token' }, d.keys);
    if (isStubToken(token)) return `stub-${Date.now()}`;
    const { json } = await graphPostForm(metaClient(d), fetchImpl, 'Facebook', `/${encodeURIComponent(x.page.externalId)}/messages`, token, {
      recipient: JSON.stringify({ id: x.recipient }),
      messaging_type: 'RESPONSE',
      message: JSON.stringify({ text: x.text }),
    });
    return typeof json?.message_id === 'string' ? json.message_id : '';
  }
  if (!x.page.accountId) throw new SocialError('not_connected', 'The Instagram account needs connecting again in Social inbox.');
  return withAccessToken(db, d.keys, actor, x.page.accountId, { env: d.env, fetch: d.fetch }, async (token) => {
    if (isStubToken(token)) return `stub-${Date.now()}`;
    const post = (path: string, body: unknown) =>
      call(fetchImpl, 'Instagram', `${INSTAGRAM_GRAPH}${path}`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const { json } = x.kind === 'comment'
      ? await post(`/${encodeURIComponent(x.commentId)}/replies`, { message: x.text })
      : await post('/me/messages', { recipient: { id: x.recipient }, message: { text: x.text } });
    const sent = x.kind === 'comment' ? json?.id : json?.message_id;
    return typeof sent === 'string' ? sent : '';
  });
}

/** "I have read all of these" for senders this person may see. One statement. */
export async function markSocialRead(db: DbOrTx, actor: Actor, identityIds: readonly string[]): Promise<void> {
  const agencyId = mayRead(actor);
  const ids = identityIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length) return;
  await db.execute(sql`
    insert into social_read (identity_id, user_id, agency_id)
    select i.id, ${actor.userId}, ${agencyId} from social_identity i
    where i.agency_id = ${agencyId} and i.id in (${sql.join(ids.map((x) => sql`${x}::uuid`), sql`, `)})
    on conflict (identity_id, user_id) do update set last_read_at = now()`);
}
