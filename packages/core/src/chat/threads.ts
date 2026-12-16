import { and, asc, desc, eq, ilike, isNull, lt, sql } from 'drizzle-orm';
import { chatMessage, chatThread, type Db, type DbOrTx } from '@repo/db';
import { isConsumerSkillKey, type ConsumerSkillKey } from '../consumer-skills/catalog';
import { can, type Actor } from '../permissions';

/**
 * How long a saved conversation is kept.
 *
 * Privacy Act / APP 11.2: personal information that is no longer needed must
 * be destroyed or de-identified. A property search transcript says where
 * somebody wants to live and what they can spend, and it stops being useful
 * to them long before it stops being sensitive.
 *
 * 90 days, enforced by `pruneOldChatMessages` on the scheduler tick rather
 * than by a policy nobody runs. A person can delete a thread sooner, and
 * deleting their account takes everything with it by cascade.
 */
export const CHAT_RETENTION_DAYS = 90;

/** Turns kept per thread when replaying to the model. Matches the client's cap. */
const MAX_REPLAY_TURNS = 12;

const UUID = /^[0-9a-f-]{36}$/i;

export class ChatError extends Error {
  constructor(
    message: string,
    readonly code: 'refused' | 'not_found' | 'invalid',
  ) {
    super(message);
    this.name = 'ChatError';
  }
}

export type ThreadSummary = {
  id: string;
  title: string;
  /** The agent it was opened with (ADR 0113); null is the guide itself, or a key the catalog no longer has. */
  agentKey: ConsumerSkillKey | null;
  /** The scheduled task it is about (ADR 0114). */
  scheduleId: string | null;
  lastMessageAt: Date;
  createdAt: Date;
};

/**
 * One stored turn.
 *
 * `searches` is the citation shape `chatRequestSchema` already accepts from
 * a browser. `resultsFrame` is display-only and deliberately separate — see
 * the note on the table, and `threadForModel` below, which does not read it.
 */
export type StoredTurn = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  searches: unknown;
  resultsFrame: unknown;
  /** Display-only, like `resultsFrame`. Never replayed to the model. */
  salesFrame: unknown;
  deepLink: string | null;
  /** Display-only: the buttons under the answer (ADR 0115). */
  pageLinks: unknown;
  createdAt: Date;
};

function resourceFor(ownerId: string, id?: string) {
  return id ? { type: 'chat', id, ownerId } : { type: 'chat', ownerId };
}

/**
 * Who a conversation belongs to: an account, decided by `can()`; or, signed out, the browser's visitor cookie
 * (ADR 0112). A visitor is not an Actor (no account to hold a role), so their claim is the stored row itself:
 * its `visitor_id` is theirs and no account has it yet. The id comes from an httpOnly cookie read on the server.
 */
export type ChatOwner = Actor | { visitorId: string };

const isVisitor = (owner: ChatOwner): owner is { visitorId: string } => 'visitorId' in owner;

/** Whether `owner` may read or write this stored thread. */
export function ownsThread(
  owner: ChatOwner,
  row: { id: string; userId: string | null; visitorId: string | null },
  action: 'chat:read' | 'chat:write',
): boolean {
  if (isVisitor(owner)) return Boolean(owner.visitorId) && row.userId === null && row.visitorId === owner.visitorId;
  return row.userId !== null && can(owner, action, resourceFor(row.userId, row.id));
}

/** The owner's own threads, for a list. A thread a visitor started stops being theirs once an account claims it. */
function ownedBy(owner: ChatOwner) {
  return isVisitor(owner)
    ? and(eq(chatThread.visitorId, owner.visitorId), isNull(chatThread.userId))
    : eq(chatThread.userId, owner.userId);
}

const agentOf = (key: string | null): ConsumerSkillKey | null => (isConsumerSkillKey(key) ? key : null);

/** What a chat was opened with (ADR 0113, 0114): its agent, and the scheduled task it is about. */
export type ThreadOrigin = { agentKey: ConsumerSkillKey | null; scheduleId: string | null };

/**
 * What a stored thread was opened with, for a later turn of it: read from the row, never taken from the browser.
 * Null for a thread that is not `owner`'s.
 */
export async function threadOrigin(db: DbOrTx, owner: ChatOwner, threadId: string): Promise<ThreadOrigin | null> {
  if (!UUID.test(threadId)) return null;
  const [row] = await db
    .select({ id: chatThread.id, userId: chatThread.userId, visitorId: chatThread.visitorId, agentKey: chatThread.agentKey, scheduleId: chatThread.scheduleId })
    .from(chatThread)
    .where(eq(chatThread.id, threadId))
    .limit(1);
  return row && ownsThread(owner, row, 'chat:read') ? { agentKey: agentOf(row.agentKey), scheduleId: row.scheduleId } : null;
}

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/** A thread's name, from the first thing the person said. */
export function titleFrom(text: string): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (cleaned.length <= 60) return cleaned || 'New conversation';
  return `${cleaned.slice(0, 57)}…`;
}

export async function listThreads(
  db: Db,
  owner: ChatOwner,
  opts: { limit?: number; scheduleId?: string; query?: string } = {},
): Promise<ThreadSummary[]> {
  if (isVisitor(owner) ? !owner.visitorId : !can(owner, 'chat:read', resourceFor(owner.userId))) return [];
  const needle = opts.query?.trim().slice(0, 80);

  const rows = await db
    .select({
      id: chatThread.id,
      title: chatThread.title,
      agentKey: chatThread.agentKey,
      scheduleId: chatThread.scheduleId,
      lastMessageAt: chatThread.lastMessageAt,
      createdAt: chatThread.createdAt,
    })
    .from(chatThread)
    .where(
      and(
        ownedBy(owner),
        opts.scheduleId ? eq(chatThread.scheduleId, opts.scheduleId) : undefined,
        // `%` and `_` are what the person typed, not wildcards.
        needle ? ilike(chatThread.title, `%${needle.replace(/[\\%_]/g, '\\$&')}%`) : undefined,
      ),
    )
    // lastMessageAt is not unique, so the id is the tiebreaker (§ 5).
    .orderBy(desc(chatThread.lastMessageAt), desc(chatThread.id))
    .limit(opts.limit ?? 30);

  return rows.map((row) => ({
    ...row,
    agentKey: agentOf(row.agentKey),
    lastMessageAt: asDate(row.lastMessageAt),
    createdAt: asDate(row.createdAt),
  }));
}

export async function getThread(
  db: Db,
  owner: ChatOwner,
  threadId: string,
): Promise<{ thread: ThreadSummary; turns: StoredTurn[] } | null> {
  const [thread] = await db
    .select()
    .from(chatThread)
    .where(eq(chatThread.id, threadId))
    .limit(1);

  if (!thread) return null;
  // Decided against the row that was read, not the id that was asked for.
  if (!ownsThread(owner, thread, 'chat:read')) return null;

  const rows = await db
    .select()
    .from(chatMessage)
    .where(eq(chatMessage.threadId, threadId))
    .orderBy(asc(chatMessage.createdAt), asc(chatMessage.id));

  return {
    thread: {
      id: thread.id,
      title: thread.title,
      agentKey: agentOf(thread.agentKey),
      scheduleId: thread.scheduleId,
      lastMessageAt: asDate(thread.lastMessageAt),
      createdAt: asDate(thread.createdAt),
    },
    turns: rows.map((row) => ({
      id: row.id,
      role: row.role,
      text: row.text,
      searches: row.searches,
      resultsFrame: row.resultsFrame,
      salesFrame: row.salesFrame,
      deepLink: row.deepLink,
      pageLinks: row.pageLinks,
      createdAt: asDate(row.createdAt),
    })),
  };
}

/**
 * A stored thread, in the shape that may be sent back to the model.
 *
 * This is the function that makes persistence safe, and the omission is the
 * point: it returns `role`, `text` and `searches` and **nothing else**.
 * `resultsFrame` — the listings, with their prices — is dropped on the
 * floor, because a tool result is the only legitimate source of a price
 * (#4) and a replayed transcript must not become a second one.
 *
 * What comes back is byte-for-byte the shape the browser already posts
 * today, so `chatRequestSchema` validates it unchanged and no new trust
 * surface opens. Anything added to this return value needs that sentence to
 * still be true.
 */
export async function threadForModel(
  db: Db,
  owner: ChatOwner,
  threadId: string,
): Promise<ModelTurn[]> {
  const loaded = await getThread(db, owner, threadId);
  if (!loaded) return [];
  return toModelTurns(loaded.turns);
}

export type ModelTurn = { role: 'user' | 'assistant'; text: string; searches: unknown };

/**
 * The projection, on its own so it can be tested without a database.
 *
 * This is the whole safety argument in four lines, and it is worth being
 * able to break deliberately: `resultsFrame` — the listings, with their
 * prices — is dropped, and only `role`, `text` and `searches` survive.
 */
export function toModelTurns(turns: StoredTurn[]): ModelTurn[] {
  return turns
    .slice(-MAX_REPLAY_TURNS)
    .map((turn) => ({ role: turn.role, text: turn.text, searches: turn.searches }));
}

export type AppendTurnInput = {
  threadId?: string | null;
  role: 'user' | 'assistant';
  text: string;
  searches?: unknown;
  resultsFrame?: unknown;
  salesFrame?: unknown;
  deepLink?: string | null;
  pageLinks?: { href: string; label: string }[] | null;
  /** Both kept only when this turn creates the thread: what a chat is about never changes. The caller has checked the task is the owner's. */
  agentKey?: ConsumerSkillKey | null;
  scheduleId?: string | null;
};

/**
 * Append a turn, creating the thread on the first one.
 *
 * Takes `DbOrTx` because the two turns of one exchange — what the person
 * said and what the guide answered — are written together, and half an
 * exchange in the record is worse than none.
 */
export async function appendTurn(
  db: DbOrTx,
  owner: ChatOwner,
  input: AppendTurnInput,
): Promise<{ threadId: string }> {
  const allowed = isVisitor(owner)
    ? Boolean(owner.visitorId)
    : can(owner, 'chat:write', resourceFor(owner.userId, input.threadId ?? undefined));
  if (!allowed) throw new ChatError('Sign in to save this conversation', 'refused');
  const userId = isVisitor(owner) ? null : owner.userId;

  let threadId = input.threadId ?? null;

  if (threadId) {
    // Ownership is re-checked against the stored row: a threadId arrives
    // from the browser, and the session is the only thing that says whose
    // it is.
    const [existing] = await db
      .select({ id: chatThread.id, userId: chatThread.userId, visitorId: chatThread.visitorId })
      .from(chatThread)
      .where(eq(chatThread.id, threadId))
      .limit(1);

    if (!existing || !ownsThread(owner, existing, 'chat:write')) {
      throw new ChatError('No such conversation', 'not_found');
    }
  } else {
    const [created] = await db
      .insert(chatThread)
      .values({ userId, visitorId: isVisitor(owner) ? owner.visitorId : null, title: titleFrom(input.text), agentKey: input.agentKey ?? null, scheduleId: input.scheduleId ?? null })
      .returning({ id: chatThread.id });

    if (!created) throw new ChatError('Could not start a conversation', 'not_found');
    threadId = created.id;
  }

  await db.insert(chatMessage).values({
    threadId,
    userId,
    role: input.role,
    text: input.text,
    searches: input.searches ?? null,
    resultsFrame: input.resultsFrame ?? null,
    salesFrame: input.salesFrame ?? null,
    deepLink: input.deepLink ?? null,
    pageLinks: input.pageLinks ?? null,
  });

  await db
    .update(chatThread)
    .set({ lastMessageAt: sql`now()`, updatedAt: sql`now()` })
    .where(eq(chatThread.id, threadId));

  return { threadId };
}

/** Throws unless `owner` may change this stored thread. */
async function requireOwnThread(db: DbOrTx, owner: ChatOwner, threadId: string): Promise<void> {
  const [existing] = UUID.test(threadId)
    ? await db
        .select({ id: chatThread.id, userId: chatThread.userId, visitorId: chatThread.visitorId })
        .from(chatThread)
        .where(eq(chatThread.id, threadId))
        .limit(1)
    : [];
  // Same message for a missing row and somebody else's: "you may not touch this" confirms it exists.
  if (!existing || !ownsThread(owner, existing, 'chat:write')) throw new ChatError('No such conversation', 'not_found');
}

/** Give a chat another name. Its place in the list stays: a rename is not activity. */
export async function renameThread(db: DbOrTx, owner: ChatOwner, threadId: string, title: string): Promise<string> {
  const name = title.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 80) throw new ChatError('Give it a name of up to 80 characters', 'invalid');
  await requireOwnThread(db, owner, threadId);
  await db.update(chatThread).set({ title: name, updatedAt: sql`now()` }).where(eq(chatThread.id, threadId));
  return name;
}

export async function deleteThread(db: Db, owner: ChatOwner, threadId: string): Promise<void> {
  await requireOwnThread(db, owner, threadId);
  await db.delete(chatThread).where(eq(chatThread.id, threadId));
}

/**
 * Destroy transcripts past the retention window.
 *
 * Called from the scheduler tick, which already runs on a clock — a
 * retention policy enforced by a cron nobody set up is a policy that exists
 * only in a document. Threads are deleted rather than emptied, so nothing is
 * left holding a title that was itself the person's first sentence.
 */
export async function pruneOldChats(
  db: Db,
  opts: { now?: Date; retentionDays?: number } = {},
): Promise<number> {
  const now = opts.now ?? new Date();
  const days = opts.retentionDays ?? CHAT_RETENTION_DAYS;
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  const deleted = await db
    .delete(chatThread)
    .where(and(lt(chatThread.lastMessageAt, cutoff)))
    .returning({ id: chatThread.id });

  return deleted.length;
}
