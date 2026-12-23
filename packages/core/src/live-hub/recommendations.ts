import { and, eq, inArray, sql } from 'drizzle-orm';
import { contact, opportunity, type Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { visibleContactIdsSql } from '../contacts/visibility';
import { intentSignalsEnabled } from '../contacts/site-history';
import { gatherIntentFacts, INTENT_KINDS, intentText, isSellerIntent, strongestIntentFacts, type IntentFact, type IntentKind } from '../intent/signals';
import { listOpportunities } from '../opportunities/opportunities';
import { agentOfOpportunity, priorityOf, PRIORITY_ORDER, type HubAgentKey, type HubPriority } from './agents';
import { HubError } from './approvals';

/**
 * LIVE HUB's "AI Recommendations" (ADR 0130): the person's open opportunities (ADR 0054), with the design's priority
 * and the agent that found them, and — ADR 0130 §7 — this week's interest signals (ADR 0114): who among their own
 * contacts wrote to the agency's Page about buying or selling, kept opening one home, or looked up the home they own.
 * The signals are read live at every visit (one statement, the same rules as the Morning Brief: first-party only, the
 * contacts this person may read, the website's part only with INTENT_SIGNALS_ENABLED). Every sentence is a fixed
 * template over SQL facts; no model ranks or words anything.
 */
export type HubRecommendation = {
  id: string;
  /** An opportunity row, or a live interest signal (`signal:<kind>:<contactId>`). */
  source: 'opportunity' | 'signal';
  kind: string;
  label: string;
  title: string;
  detail: string;
  /** The question for the assistant's box. */
  ask: string;
  contactId: string | null;
  contactName: string | null;
  threadId: string | null;
  listingId: string | null;
  createdAt: Date;
  priority: HubPriority;
  agent: HubAgentKey;
};

/** A signal someone marked done or dismissed is kept as an already-closed opportunity of this kind, for its week. */
export const SIGNAL_DECISION_KIND = 'site_interest';
const SIGNAL_ID = /^signal:([a-z_]+):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/** The Monday (UTC) of `now`'s week: a decision holds for the week the signal's "this week" words describe. */
export function signalWeek(now: Date): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function signalKey(userId: string, kind: IntentKind, contactId: string, now: Date): string {
  return `signal:${userId}:${kind}:${contactId}:${signalWeek(now)}`;
}

/** The words and rule for one signal. Pure. */
export function signalRecommendation(f: IntentFact, now: Date): HubRecommendation {
  const seller = isSellerIntent(f.kind);
  const said = f.kind === 'social_sell' || f.kind === 'social_buy';
  const home = f.address ?? 'a home';
  const title = seller
    ? `${f.name} may be thinking of selling`
    : said
      ? `${f.name} is looking to buy`
      : `${f.name} is interested in ${home}`;
  const detail = intentText(f);
  const ask = seller
    ? `${detail}. Draft a short, friendly message to ${f.name} offering an appraisal, without saying how we know.`
    : `${detail}. Draft a short, friendly message to ${f.name} about it, without saying how we know.`;
  return {
    id: `signal:${f.kind}:${f.contactId}`,
    source: 'signal',
    kind: f.kind,
    label: seller ? 'Selling signal' : 'Buyer interest',
    title,
    detail,
    ask,
    contactId: f.contactId,
    contactName: f.name,
    threadId: null,
    listingId: null,
    createdAt: now,
    // What they told the agency, or their own home, goes cold first; browsing can wait a day.
    priority: seller || said ? 'high' : 'medium',
    agent: seller ? 'monitor' : 'lead',
  };
}

export async function listHubRecommendations(
  db: Db,
  actor: Actor,
  opts: { limit?: number; env?: NodeJS.ProcessEnv; now?: Date } = {},
): Promise<{ rows: HubRecommendation[]; total: number }> {
  const now = opts.now ?? new Date();
  const mayAct = Boolean(actor.agencyId) && can(actor, 'opportunity:update', { type: 'opportunity', agencyId: actor.agencyId ?? undefined, ownerId: actor.userId });
  const [list, facts] = await Promise.all([
    listOpportunities(db, actor, { limit: opts.limit ?? 50 }),
    mayAct ? gatherIntentFacts(db, actor, { site: intentSignalsEnabled(opts.env ?? process.env) }) : Promise.resolve([]),
  ]);
  const strongest = strongestIntentFacts(facts, 20);
  const keys = strongest.map((f) => signalKey(actor.userId, f.kind, f.contactId, now));
  const decided = keys.length
    ? new Set(
        (
          await db
            .select({ key: opportunity.dedupeKey })
            .from(opportunity)
            .where(and(eq(opportunity.agencyId, actor.agencyId as string), eq(opportunity.kind, SIGNAL_DECISION_KIND), inArray(opportunity.dedupeKey, keys)))
        ).map((r) => r.key),
      )
    : new Set<string>();
  const signals = strongest.filter((_, i) => !decided.has(keys[i]!)).map((f) => signalRecommendation(f, now));
  const found: HubRecommendation[] = list.rows.map((o) => ({ ...o, source: 'opportunity', priority: priorityOf(o.kind), agent: agentOfOpportunity(o.kind) }));
  const rows = [...found, ...signals].sort(
    (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || b.createdAt.getTime() - a.createdAt.getTime(),
  );
  return { rows: rows.slice(0, opts.limit ?? 50), total: list.total + signals.length };
}

/**
 * Done or Dismiss on a signal: kept for this week, for this person only. Their own `opportunity:update` rule, and only a
 * contact they may read — the signal list's own rule, checked again here rather than trusted from the page.
 */
export async function resolveHubSignal(db: Db, actor: Actor, id: string, status: 'done' | 'dismissed', now = new Date()): Promise<void> {
  const m = SIGNAL_ID.exec(String(id));
  const kind = m?.[1] as IntentKind | undefined;
  const contactId = m?.[2];
  if (!actor.agencyId || !kind || !contactId || !(INTENT_KINDS as readonly string[]).includes(kind)) throw new HubError('not_found', 'That recommendation was not found.');
  if (status !== 'done' && status !== 'dismissed') throw new HubError('invalid', 'Choose done or dismissed.');
  if (!can(actor, 'opportunity:update', { type: 'opportunity', agencyId: actor.agencyId, ownerId: actor.userId })) {
    throw new HubError('forbidden', 'You cannot change this recommendation.');
  }
  const [seen] = await db
    .select({ id: contact.id })
    .from(contact)
    .where(and(eq(contact.id, contactId), sql`${contact.id} in (${visibleContactIdsSql(actor)})`));
  if (!seen) throw new HubError('not_found', 'That recommendation was not found.');
  await db
    .insert(opportunity)
    .values({
      agencyId: actor.agencyId,
      userId: actor.userId,
      kind: SIGNAL_DECISION_KIND,
      contactId,
      facts: { signal: kind },
      dedupeKey: signalKey(actor.userId, kind, contactId, now),
      status,
      resolvedAt: now,
    })
    .onConflictDoUpdate({ target: [opportunity.agencyId, opportunity.dedupeKey], set: { status, resolvedAt: now } });
}
