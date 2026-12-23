import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { proposedAction, type Db, type DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';
import type { ProposalCard } from '../assistant/schema';
import { figuresIn } from '../assistant/write-tools';
import { agentOfTool, type HubAgentKey } from './agents';

/**
 * LIVE HUB's "Completed by AI · Awaiting approval" (ADR 0130): the cards the assistant and the person's workflows
 * made that wait for THEIR click. Only the author may decide a card (`proposed_action:decide`), so only theirs
 * are listed. One statement, the total with it. Every word shown is the card's own, written when it was made.
 */

export class HubError extends Error {
  constructor(
    public code: 'not_found' | 'forbidden' | 'conflict' | 'invalid',
    message: string,
  ) {
    super(message);
  }
}

/** A card still waiting, or one this person already decided (ADR 0130, "Changes, 2026-12-23"). */
export const HUB_DECIDED_STATUSES = ['done', 'scheduled', 'running', 'rejected', 'failed'] as const;
export type HubApprovalStatus = 'proposed' | (typeof HUB_DECIDED_STATUSES)[number];

export type HubApproval = {
  id: string;
  status: HubApprovalStatus;
  /** When they approved or rejected it; null while it waits. */
  decidedAt: Date | null;
  /** When it ran (done or failed). */
  finishedAt: Date | null;
  runAt: Date | null;
  /** Why it failed, in the platform's own words. */
  error: string | null;
  tool: string;
  agent: HubAgentKey | null;
  origin: 'assistant' | 'workflow';
  title: string;
  card: ProposalCard;
  createdAt: Date;
  expiresAt: Date;
  /** An email card: its subject and body may be changed before it is approved. */
  editable: boolean;
};

export type HubApprovalList = {
  rows: HubApproval[];
  total: number;
  /** The ones this person decided most recently, newest first: only when asked for (`recent`). */
  recent: HubApproval[];
};

function mine(actor: Actor) {
  return { type: 'proposed_action', agencyId: actor.agencyId ?? undefined, ownerId: actor.userId };
}

const COLUMNS = {
  id: proposedAction.id,
  tool: proposedAction.tool,
  origin: proposedAction.origin,
  card: proposedAction.card,
  status: proposedAction.status,
  createdAt: proposedAction.createdAt,
  expiresAt: proposedAction.expiresAt,
  decidedAt: proposedAction.decidedAt,
  finishedAt: proposedAction.finishedAt,
  runAt: proposedAction.runAt,
  error: proposedAction.error,
};

type Row = { [K in keyof typeof COLUMNS]: unknown } & { id: string; tool: string; origin: string; card: unknown; status: string };

const at = (v: unknown) => (v ? new Date(v as string) : null);

function toApproval(r: Row): HubApproval {
  const card = r.card as ProposalCard;
  return {
    id: r.id,
    status: r.status as HubApprovalStatus,
    decidedAt: at(r.decidedAt),
    finishedAt: at(r.finishedAt),
    runAt: at(r.runAt),
    error: typeof r.error === 'string' && r.error ? r.error : null,
    tool: r.tool,
    agent: agentOfTool(r.tool),
    origin: r.origin === 'workflow' ? 'workflow' : 'assistant',
    title: card.title,
    card,
    createdAt: new Date(r.createdAt as string),
    expiresAt: new Date(r.expiresAt as string),
    editable: r.status === 'proposed' && r.tool === 'send_email',
  };
}

/**
 * The waiting cards, newest first, with their total — and, with `recent`, the cards this person decided last
 * (approved, scheduled, rejected, done or failed), newest decision first. Their own cards only, both lists.
 */
export async function listHubApprovals(db: Db, actor: Actor, opts: { limit?: number; recent?: number } = {}, now = new Date()): Promise<HubApprovalList> {
  if (!actor.agencyId || !can(actor, 'proposed_action:decide', mine(actor))) return { rows: [], total: 0, recent: [] };
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
  const recentLimit = Math.min(Math.max(opts.recent ?? 0, 0), 50);
  const waiting = db
    .select({ ...COLUMNS, total: sql<number>`count(*) over ()` })
    .from(proposedAction)
    .where(
      and(
        eq(proposedAction.agencyId, actor.agencyId),
        eq(proposedAction.userId, actor.userId),
        eq(proposedAction.status, 'proposed'),
        gt(proposedAction.expiresAt, now),
      ),
    )
    .orderBy(desc(proposedAction.createdAt), desc(proposedAction.id))
    .limit(limit);
  const decided = recentLimit
    ? db
        .select(COLUMNS)
        .from(proposedAction)
        .where(
          and(
            eq(proposedAction.agencyId, actor.agencyId),
            eq(proposedAction.userId, actor.userId),
            inArray(proposedAction.status, [...HUB_DECIDED_STATUSES]),
            sql`${proposedAction.decidedAt} is not null`,
          ),
        )
        .orderBy(sql`coalesce(${proposedAction.finishedAt}, ${proposedAction.decidedAt}) desc`, desc(proposedAction.id))
        .limit(recentLimit)
    : Promise.resolve([] as Row[]);
  const [rows, done] = await Promise.all([waiting, decided]);
  return { total: Number(rows[0]?.total ?? 0), rows: rows.map((r) => toApproval(r as Row)), recent: done.map((r) => toApproval(r as Row)) };
}

/** How many wait, for the tile. Same rule as the list. */
export async function countHubApprovals(db: Db, actor: Actor, now = new Date()): Promise<number> {
  if (!actor.agencyId || !can(actor, 'proposed_action:decide', mine(actor))) return 0;
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(proposedAction)
    .where(and(eq(proposedAction.agencyId, actor.agencyId), eq(proposedAction.userId, actor.userId), eq(proposedAction.status, 'proposed'), gt(proposedAction.expiresAt, now)));
  return Number(r?.n ?? 0);
}

export const editEmailSchema = z.object({
  subject: z.string().trim().min(1, 'The subject is empty.').max(200, 'The subject is too long.'),
  body: z.string().trim().min(1, 'The email is empty.').max(5000, 'The email is too long.'),
});

const EDITED_NOTE = 'Changed by you before approval.';

/**
 * The card with the person's own subject and body: the Subject line, the text and the figures to check all follow,
 * so what the card shows is what Approve sends. Pure.
 */
export function editedEmailCard(card: ProposalCard, subject: string, body: string): ProposalCard {
  const figures = figuresIn(`${subject}\n${body}`);
  const { figures: _old, ...rest } = card;
  return {
    ...rest,
    lines: card.lines.map((l) => (l.label === 'Subject' ? { ...l, value: subject } : l)),
    text: { label: card.text?.label ?? 'Email', value: body },
    ...(figures.length ? { figures } : {}),
    notes: card.notes.includes(EDITED_NOTE) ? card.notes : [...card.notes, EDITED_NOTE],
  };
}

/**
 * Edit an email card's subject and body while it waits (ADR 0130). Its author only — the same rule as Approve —
 * and only a `send_email` card still `proposed` and not expired. The update re-checks all of that in its WHERE, so a
 * card approved in another tab between the read and the write is left alone.
 */
export async function editProposedEmail(db: DbOrTx, actor: Actor, id: string, input: unknown, now = new Date()): Promise<void> {
  if (!actor.agencyId || !/^[0-9a-f-]{36}$/i.test(id)) throw new HubError('not_found', 'That card was not found.');
  const parsed = editEmailSchema.safeParse(input);
  if (!parsed.success) throw new HubError('invalid', parsed.error.issues[0]?.message ?? 'That is not a valid email.');
  const [row] = await db
    .select({ id: proposedAction.id, agencyId: proposedAction.agencyId, userId: proposedAction.userId, tool: proposedAction.tool, status: proposedAction.status, args: proposedAction.args, card: proposedAction.card, expiresAt: proposedAction.expiresAt })
    .from(proposedAction)
    .where(and(eq(proposedAction.id, id), eq(proposedAction.agencyId, actor.agencyId)))
    .limit(1);
  if (!row || !can(actor, 'proposed_action:read', { type: 'proposed_action', id: row.id, agencyId: row.agencyId, ownerId: row.userId })) {
    throw new HubError('not_found', 'That card was not found.');
  }
  if (!can(actor, 'proposed_action:decide', { type: 'proposed_action', id: row.id, agencyId: row.agencyId, ownerId: row.userId })) {
    throw new HubError('forbidden', 'Only the person the assistant was working for can change this.');
  }
  if (row.tool !== 'send_email') throw new HubError('conflict', 'Only an email can be changed here.');
  if (row.status !== 'proposed' || new Date(row.expiresAt).getTime() <= now.getTime()) {
    throw new HubError('conflict', 'This card is no longer waiting, so it cannot be changed.');
  }
  const { subject, body } = parsed.data;
  const args = { ...(row.args as Record<string, unknown>), subject, body };
  const card = editedEmailCard(row.card as ProposalCard, subject, body);
  const changed = await db
    .update(proposedAction)
    .set({ args, card, updatedAt: now })
    .where(and(eq(proposedAction.id, id), eq(proposedAction.userId, actor.userId), eq(proposedAction.status, 'proposed'), gt(proposedAction.expiresAt, now)))
    .returning({ id: proposedAction.id });
  if (!changed.length) throw new HubError('conflict', 'This card is no longer waiting, so it cannot be changed.');
}
