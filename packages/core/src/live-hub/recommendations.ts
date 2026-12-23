import { and, eq, inArray, sql } from 'drizzle-orm';
import { contact, opportunity, type Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { visibleContactIdsSql } from '../contacts/visibility';
import { intentSignalsEnabled } from '../contacts/site-history';
import { gatherIntentFacts, INTENT_KINDS, intentText, isSellerIntent, strongestIntentFacts, type IntentFact, type IntentKind } from '../intent/signals';
import { listIntegrationSlots } from '../integrations/accounts';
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
  /**
   * An opportunity row, a live interest signal (`signal:<kind>:<contactId>`), or an everyday tip that keeps the
   * section from ever being empty (`tip:<kind>:<contactId|slug>`).
   */
  source: 'opportunity' | 'signal' | 'tip';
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
  /** Where Open goes, when it is not the contact (a tip's settings page). */
  openPath?: string | null;
};

/** The section always shows at least this many: found work first, then tips (ADR 0130, "Changes, 2026-12-23"). */
export const HUB_MIN_RECOMMENDATIONS = 4;

/** A signal or tip someone marked done or dismissed is kept as an already-closed opportunity of this kind, for its week. */
export const SIGNAL_DECISION_KIND = 'site_interest';
const SIGNAL_ID = /^signal:([a-z_]+):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIP_ID = /^tip:([a-z_]+):([0-9a-f-]{36}|[a-z_]+)$/i;

/** Tips about one contact of theirs: a next step that is due, and the client they have not been in touch with longest. */
const CONTACT_TIPS = ['follow_up_due', 'quiet_contact'] as const;
/** Tips about their setup, shown only while true. */
const SETUP_TIPS = ['connect_email', 'add_contacts'] as const;
/** Everyday ideas: no one's data, always true, the last to fill the section. */
const IDEA_TIPS = ['weekly_social', 'lead_review', 'listing_refresh', 'past_clients'] as const;
export const TIP_KINDS = [...CONTACT_TIPS, ...SETUP_TIPS, ...IDEA_TIPS] as const;
export type TipKind = (typeof TIP_KINDS)[number];

/** A quiet client is one with nothing for at least this many days. */
export const QUIET_AFTER_DAYS = 14;

/** The Monday (UTC) of `now`'s week: a decision holds for the week the signal's "this week" words describe. */
export function signalWeek(now: Date): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function signalKey(userId: string, kind: IntentKind, contactId: string, now: Date): string {
  return `signal:${userId}:${kind}:${contactId}:${signalWeek(now)}`;
}

function tipKey(userId: string, kind: TipKind, ref: string, now: Date): string {
  return `tip:${userId}:${kind}:${ref}:${signalWeek(now)}`;
}

/** The facts one tip is written from. `days` and `due` are SQL's, never a model's. */
export type TipFact =
  | { kind: 'follow_up_due'; contactId: string; name: string; due: Date; nextAction: string | null }
  | { kind: 'quiet_contact'; contactId: string; name: string; days: number }
  | { kind: Exclude<TipKind, 'follow_up_due' | 'quiet_contact'> };

const IDEA_WORDS: Record<(typeof IDEA_TIPS)[number], { agent: HubAgentKey; label: string; title: string; detail: string; ask: string }> = {
  weekly_social: {
    agent: 'marketing',
    label: 'Marketing idea',
    title: "Plan this week's social posts",
    detail: 'A post or two a week keeps your listings and sales in front of your followers. The assistant drafts them; nothing is posted until you approve it.',
    ask: 'Draft two social posts for this week about my latest listings and sales, for me to approve.',
  },
  lead_review: {
    agent: 'lead',
    label: 'Pipeline idea',
    title: 'Review the leads waiting on you',
    detail: 'A quick look at which leads have waited longest for a reply keeps them from going cold.',
    ask: 'Which of my open leads have waited longest for a reply? List them with when they last heard from us.',
  },
  listing_refresh: {
    agent: 'listing',
    label: 'Listing idea',
    title: 'Freshen up a listing description',
    detail: 'A listing that has been live for a while reads better with a new opening line and its best features first.',
    ask: 'Which of my live listings has been on the market longest? Suggest a fresher description for it, for me to review.',
  },
  past_clients: {
    agent: 'email',
    label: 'Relationship idea',
    title: 'Check in with a past client',
    detail: 'People you sold for or bought with are the likeliest to come back or refer a friend. A short hello keeps you front of mind.',
    ask: 'Who are my past clients I have not been in touch with for the longest? Draft a short, friendly check-in for the first one, for me to approve.',
  },
};

/** The words and rule for one tip. Pure. */
export function tipRecommendation(f: TipFact, now: Date, timeZone = 'Australia/Sydney'): HubRecommendation {
  const base = { source: 'tip' as const, kind: f.kind, threadId: null, listingId: null, createdAt: now, openPath: null };
  if (f.kind === 'follow_up_due') {
    const due = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone }).format(f.due);
    const step = f.nextAction?.trim();
    return {
      ...base,
      id: `tip:follow_up_due:${f.contactId}`,
      label: 'Follow-up due',
      title: `Follow up with ${f.name}`,
      detail: step ? `Your next step, due ${due}: ${step}` : `The next step you set for ${f.name} was due ${due}.`,
      ask: `My next step with ${f.name} was due ${due}${step ? `: ${step}` : ''}. Help me do it now.`,
      contactId: f.contactId,
      contactName: f.name,
      priority: 'high',
      agent: 'lead',
    };
  }
  if (f.kind === 'quiet_contact') {
    return {
      ...base,
      id: `tip:quiet_contact:${f.contactId}`,
      label: 'Keep in touch',
      title: `Check in with ${f.name}`,
      detail: `Nothing has happened with ${f.name} for ${f.days} days. Of your clients, they have waited longest.`,
      ask: `I have not been in touch with ${f.name} for ${f.days} days. Draft a short, friendly check-in for me to approve.`,
      contactId: f.contactId,
      contactName: f.name,
      priority: f.days >= 60 ? 'high' : 'medium',
      agent: 'monitor',
    };
  }
  if (f.kind === 'connect_email') {
    return {
      ...base,
      id: 'tip:connect_email:setup',
      label: 'Setup',
      title: 'Connect your email',
      detail: 'With Gmail or Outlook connected, the Email Assistant can send from your own address and notice the emails waiting on a reply.',
      ask: 'How do I connect my Gmail or Outlook, and what will the assistant do with it?',
      contactId: null,
      contactName: null,
      priority: 'medium',
      agent: 'email',
      openPath: '/settings/integrations',
    };
  }
  if (f.kind === 'add_contacts') {
    return {
      ...base,
      id: 'tip:add_contacts:setup',
      label: 'Setup',
      title: 'Add your contacts',
      detail: 'Recommendations come from your contacts, emails and sales. Import a list or add your clients to get the first ones.',
      ask: 'Help me import my contacts from a spreadsheet.',
      contactId: null,
      contactName: null,
      priority: 'medium',
      agent: 'lead',
      openPath: '/customers',
    };
  }
  const w = IDEA_WORDS[f.kind];
  return { ...base, id: `tip:${f.kind}:idea`, label: w.label, title: w.title, detail: w.detail, ask: w.ask, contactId: null, contactName: null, priority: 'low', agent: w.agent };
}

/** The ref a tip's decision is kept under: its contact, or its own slug. */
function tipRef(f: TipFact): string {
  return 'contactId' in f ? f.contactId : f.kind;
}

/**
 * The facts for the tips, strongest first: a due next step on their own contacts, then their quietest client, then
 * what their setup lacks, then the everyday ideas. Their own assigned contacts, and only those they may read.
 */
async function gatherTipFacts(db: Db, actor: Actor, now: Date, skip: Set<string>): Promise<TipFact[]> {
  const agencyId = actor.agencyId as string;
  const visible = visibleContactIdsSql(actor);
  // A raw statement takes the instant as text: the driver does not serialise a Date here.
  const at = now.toISOString();
  const [due, quiet, contacts, slots] = await Promise.all([
    db.execute<{ id: string; name: string; next_action: string | null; next_action_at: string }>(sql`
      select c.id, c.name, c.next_action, c.next_action_at from contact c
      where c.agency_id = ${agencyId} and c.assigned_to = ${actor.userId} and c.archived_at is null and c.merged_into_id is null
        and c.next_action_at is not null and c.next_action_at <= ${at}::timestamptz and c.id in (${visible})
      order by c.next_action_at desc limit 4`),
    db.execute<{ id: string; name: string; days: number }>(sql`
      select x.id, x.name, floor(extract(epoch from (${at}::timestamptz - x.last_touch)) / 86400)::int as days from (
        select c.id, c.name, greatest(
          c.created_at,
          (select max(a.created_at) from activity a where a.contact_id = c.id),
          (select max(n.created_at) from note n where n.contact_id = c.id and n.deleted_at is null),
          (select max(m.created_at) from mail_message m join mail_thread t on t.id = m.thread_id where t.contact_id = c.id)
        ) as last_touch
        from contact c
        where c.agency_id = ${agencyId} and c.assigned_to = ${actor.userId} and c.archived_at is null and c.merged_into_id is null
          and c.id in (${visible})
      ) x
      where x.last_touch < ${at}::timestamptz - make_interval(days => ${QUIET_AFTER_DAYS})
      order by x.last_touch asc limit 4`),
    db.execute<{ n: number }>(sql`select count(*)::int as n from contact c where c.archived_at is null and c.id in (${visible})`),
    listIntegrationSlots(db, actor, now).catch(() => null),
  ]);
  const facts: TipFact[] = [];
  for (const r of due) facts.push({ kind: 'follow_up_due', contactId: r.id, name: r.name, due: new Date(r.next_action_at), nextAction: r.next_action });
  for (const r of quiet) if (!skip.has(r.id)) facts.push({ kind: 'quiet_contact', contactId: r.id, name: r.name, days: Number(r.days) });
  const mail = slots?.some((s) => (s.provider === 'gmail' || s.provider === 'outlook_mail') && s.account?.state === 'connected');
  if (slots && !mail) facts.push({ kind: 'connect_email' });
  if (Number(contacts[0]?.n ?? 0) === 0) facts.push({ kind: 'add_contacts' });
  for (const kind of IDEA_TIPS) facts.push({ kind });
  // One tip per contact: a due follow-up already names them.
  const seen = new Set<string>();
  return facts.filter((f) => {
    if (!('contactId' in f)) return true;
    if (seen.has(f.contactId) || skip.has(f.contactId)) return false;
    seen.add(f.contactId);
    return true;
  });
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
  opts: { limit?: number; env?: NodeJS.ProcessEnv; now?: Date; timeZone?: string } = {},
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
  const total = list.total + signals.length;
  // Never an empty section: top it up with tips, strongest first, skipping any dismissed or done this week.
  const need = Math.min(HUB_MIN_RECOMMENDATIONS, opts.limit ?? 50) - rows.length;
  const tips = mayAct && need > 0 ? await pickTips(db, actor, now, need, new Set(rows.map((r) => r.contactId).filter((c): c is string => Boolean(c))), opts.timeZone) : [];
  return { rows: [...rows, ...tips].slice(0, opts.limit ?? 50), total: total + tips.length };
}

async function pickTips(db: Db, actor: Actor, now: Date, need: number, skip: Set<string>, timeZone?: string): Promise<HubRecommendation[]> {
  const facts = await gatherTipFacts(db, actor, now, skip).catch((err) => {
    console.error('[live-hub] tips failed', err instanceof Error ? err.message : err);
    return [] as TipFact[];
  });
  if (!facts.length) return [];
  const keys = facts.map((f) => tipKey(actor.userId, f.kind, tipRef(f), now));
  const decided = new Set(
    (
      await db
        .select({ key: opportunity.dedupeKey })
        .from(opportunity)
        .where(and(eq(opportunity.agencyId, actor.agencyId as string), eq(opportunity.kind, SIGNAL_DECISION_KIND), inArray(opportunity.dedupeKey, keys)))
    ).map((r) => r.key),
  );
  return facts
    .filter((_, i) => !decided.has(keys[i]!))
    .slice(0, need)
    .map((f) => tipRecommendation(f, now, timeZone));
}

/**
 * Done or Dismiss on a signal: kept for this week, for this person only. Their own `opportunity:update` rule, and only a
 * contact they may read — the signal list's own rule, checked again here rather than trusted from the page.
 */
export async function resolveHubSignal(db: Db, actor: Actor, id: string, status: 'done' | 'dismissed', now = new Date()): Promise<void> {
  if (String(id).startsWith('tip:')) return resolveHubTip(db, actor, String(id), status, now);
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

/** Done or Dismiss on a tip: the same rule as a signal, kept for this week. A contact's tip needs that contact readable. */
async function resolveHubTip(db: Db, actor: Actor, id: string, status: 'done' | 'dismissed', now: Date): Promise<void> {
  const m = TIP_ID.exec(id);
  const kind = m?.[1] as TipKind | undefined;
  const ref = m?.[2];
  if (!actor.agencyId || !kind || !ref || !(TIP_KINDS as readonly string[]).includes(kind)) throw new HubError('not_found', 'That recommendation was not found.');
  const aboutContact = (CONTACT_TIPS as readonly string[]).includes(kind);
  if (aboutContact !== UUID.test(ref)) throw new HubError('not_found', 'That recommendation was not found.');
  if (status !== 'done' && status !== 'dismissed') throw new HubError('invalid', 'Choose done or dismissed.');
  if (!can(actor, 'opportunity:update', { type: 'opportunity', agencyId: actor.agencyId, ownerId: actor.userId })) {
    throw new HubError('forbidden', 'You cannot change this recommendation.');
  }
  if (aboutContact) {
    const [seen] = await db
      .select({ id: contact.id })
      .from(contact)
      .where(and(eq(contact.id, ref), sql`${contact.id} in (${visibleContactIdsSql(actor)})`));
    if (!seen) throw new HubError('not_found', 'That recommendation was not found.');
  }
  await db
    .insert(opportunity)
    .values({
      agencyId: actor.agencyId,
      userId: actor.userId,
      kind: SIGNAL_DECISION_KIND,
      contactId: aboutContact ? ref : null,
      facts: { tip: kind },
      dedupeKey: tipKey(actor.userId, kind, aboutContact ? ref : kind, now),
      status,
      resolvedAt: now,
    })
    .onConflictDoUpdate({ target: [opportunity.agencyId, opportunity.dedupeKey], set: { status, resolvedAt: now } });
}
