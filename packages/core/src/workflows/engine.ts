import { and, asc, eq, gt, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { SUSPENDED_AGENCY_IDS } from '../platform/access';
import { agency, assistantTask, membership, notification, proposedAction, workflow, workflowEvent, workflowRun, type Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { activeMemberActor } from '../team/member-actor';
import { isSkillOn } from '../skill-switches/switches';
import { platformSkill, SKILL_OF_WORKFLOW_STEP } from '../skill-switches/catalog';
import { activateTask } from '../assistant/task-state';
import type { FrozenArgs } from '../assistant/actions';
import type { ProposalCard } from '../assistant/schema';
import { formatAddress } from '../listings/listing-schema';
import { displayAu } from '../phone/format';
import { distanceKm } from '../geo/distance';
import { actionInWords, AI_CONDITION_FIELDS, isNear, NO_REPLY_HOURS, renderMerge, specProblem, WORKFLOW_LIMITS, workflowSpecSchema, type Condition, type MergeValues, type Trigger, type TriggerKind, type ValuesCondition, type WorkflowSpec } from './catalog';
import { windowFrom, type SendWindow } from './send-window';
import { runTriggerScans, type ScanReport } from './scans';
import { decideRun, stepsOfChoice, type RunDecision, type WorkflowDecider } from './decide';
import { namesFor } from './manage';

/**
 * The workflow engine (ADR 0041 Part B), run by the minute tick:
 *
 * 1. `lead.no_reply` is found by a scan (one statement per agency and wait) and written as events.
 * 2. Events are claimed (`FOR UPDATE SKIP LOCKED`, a short lease), matched to the agency's active
 *    workflows for that trigger, and checked: the trigger's own facts, the owner still an active
 *    member, the record within the workflow's scope (D2), every condition — against the record as it
 *    is NOW, not as the event said.
 * 3. A match makes ONE run (unique per workflow and event) whose actions are an ADR 0040 task:
 *    proposed_action steps, decided by the owner when they approved the workflow, run by
 *    `runScheduledActions` with every check that a card has — as the owner, as they are then.
 *
 * An event a workflow's own step caused (origin `workflow`) is marked done and matched to nothing.
 * Nothing here sends, writes a note or changes a lead: the steps do, later, through the screens' code.
 */

export type WorkflowTickReport = { events: number; runs: number; skipped: number; paused: number; waiting: number; failed: number; noReplyEvents: number; scanned: ScanReport | null };

/** PLATFORM-PLAN 3.1: tries before an event is dead-lettered, and the waits between them. */
export const EVENT_MAX_ATTEMPTS = 5;
const RETRY_MINUTES = [1, 5, 15, 60];

/**
 * What a failed event becomes. Before its last attempt: back to the queue after a wait, claim released. On the
 * last: processed and failed — out of the queue, kept as a dead letter with its error. Never "processed" as if
 * it had run. Safe to retry: `workflow_run_once_idx` stops a workflow that already ran for it from running twice.
 */
export function failureUpdate(ev: { attempts: number }, message: string, now: Date): Partial<typeof workflowEvent.$inferInsert> {
  const attempts = ev.attempts + 1;
  const lastError = message.slice(0, 500);
  if (attempts >= EVENT_MAX_ATTEMPTS) return { attempts, lastError, processedAt: now, failedAt: now };
  const wait = RETRY_MINUTES[Math.min(attempts - 1, RETRY_MINUTES.length - 1)]!;
  return { attempts, lastError, claimedAt: null, retryAt: new Date(now.getTime() + wait * 60_000) };
}

const LEASE_MS = 2 * 60_000;
const DAY_MS = 86_400_000;

type EventRow = typeof workflowEvent.$inferSelect;
type WorkflowRow = typeof workflow.$inferSelect;

/** What a run may act on and its conditions read — the record as it is now, in this agency. */
export type Facts = {
  agencyId: string;
  leadId: string | null;
  leadStatus: string | null;
  leadKind: string | null;
  leadSource: string | null;
  leadAssignee: string | null;
  leadListingId: string | null;
  contactId: string | null;
  contactName: string | null;
  contactAssignee: string | null;
  contactRoles: string[];
  listingId: string | null;
  listingSuburb: string | null;
  listingChannel: string | null;
  listingAddress: string | null;
  /** The listing's map pin; null when it has none. */
  listingLat: number | null;
  listingLng: number | null;
  appointmentId: string | null;
  appointmentType: string | null;
  appointmentAgent: string | null;
  /** A deal event's agent (ADR 0066), from the event: whose deal it is, for a personal workflow's scope. */
  dealAgent?: string | null;
  /** ADR 0074: a missed call's agent (whose number it reached) and the caller's number, from the call row. */
  callAgent?: string | null;
  callerPhone?: string | null;
  /** ADR 0078: what the AI understood of the lead, and whether it has looked yet (null: not yet). */
  leadAiIntent?: string | null;
  leadAiUrgency?: string | null;
  leadAiStatus?: string | null;
  leadCreatedAt?: Date | null;
};

async function loadFacts(db: Db, ev: EventRow): Promise<Facts> {
  const id = (v: string | null) => sql`${v}::uuid`;
  const data = (ev.data ?? {}) as Record<string, unknown>;
  // ADR 0074: a missed call's event carries its call row and the agent whose number it reached.
  const callId = ev.kind === 'call.missed' && typeof data.call === 'string' ? data.call : null;
  const [r] = await db.execute<Record<string, unknown>>(sql`
    select l.id as lead_id, l.status::text as lead_status, l.kind::text as lead_kind, l.source as lead_source,
           l.assigned_to as lead_assignee, l.listing_id as lead_listing_id,
           l.ai_intent as lead_ai_intent, l.ai_urgency as lead_ai_urgency, l.ai_status as lead_ai_status, l.created_at as lead_created_at,
           c.id as contact_id, c.name as contact_name, c.assigned_to as contact_assignee,
           (select coalesce(array_agg(r.role::text), '{}') from contact_role r where r.contact_id = c.id) as contact_roles,
           li.id as listing_id, li.channel::text as listing_channel,
           p.unit, p.street_number, p.street, p.suburb, p.state, p.postcode, p.latitude, p.longitude,
           a.id as appointment_id, a.type::text as appointment_type, a.assigned_agent_id as appointment_agent,
           pc.from_e164 as caller_e164
    from (select 1) one
    left join lead l on l.id = ${id(ev.leadId)} and l.agency_id = ${ev.agencyId}
    left join appointment a on a.id = ${id(ev.appointmentId)} and a.agency_id = ${ev.agencyId}
    left join contact c on c.id = coalesce(${id(ev.contactId)}, l.contact_id, a.contact_id)
      and c.agency_id = ${ev.agencyId} and c.merged_into_id is null and c.archived_at is null
    left join listing li on li.id = coalesce(${id(ev.listingId)}, l.listing_id) and li.agency_id = ${ev.agencyId}
    left join property p on p.id = li.property_id
    left join phone_call pc on pc.id = ${id(callId)} and pc.agency_id = ${ev.agencyId}`);
  const s = (k: string) => (r?.[k] === null || r?.[k] === undefined ? null : String(r[k]));
  const roles = r?.contact_roles;
  const coord = (k: string) => {
    const n = s(k) === null ? NaN : Number(s(k));
    return Number.isFinite(n) ? n : null;
  };
  return {
    agencyId: ev.agencyId,
    leadId: s('lead_id'),
    leadStatus: s('lead_status'),
    leadKind: s('lead_kind'),
    leadSource: s('lead_source'),
    leadAssignee: s('lead_assignee'),
    leadListingId: s('lead_listing_id'),
    contactId: s('contact_id'),
    contactName: s('contact_name'),
    contactAssignee: s('contact_assignee'),
    contactRoles: Array.isArray(roles) ? roles.map(String) : typeof roles === 'string' ? roles.replace(/^\{|\}$/g, '').split(',').filter(Boolean) : [],
    listingId: s('listing_id'),
    listingSuburb: s('suburb'),
    listingChannel: s('listing_channel'),
    listingAddress: s('suburb') ? formatAddress({ unit: s('unit'), streetNumber: s('street_number'), street: s('street'), suburb: s('suburb')!, state: s('state') ?? '', postcode: s('postcode') ?? '' }) : null,
    listingLat: coord('latitude'),
    listingLng: coord('longitude'),
    appointmentId: s('appointment_id'),
    appointmentType: s('appointment_type'),
    appointmentAgent: s('appointment_agent'),
    dealAgent: typeof (ev.data as Record<string, unknown> | null)?.agent === 'string' ? ((ev.data as Record<string, string>).agent as string) : null,
    callAgent: ev.kind === 'call.missed' && typeof data.agent === 'string' ? data.agent : null,
    callerPhone: s('caller_e164') ? displayAu(s('caller_e164')) : null,
    leadAiIntent: s('lead_ai_intent'),
    leadAiUrgency: s('lead_ai_urgency'),
    leadAiStatus: s('lead_ai_status'),
    leadCreatedAt: s('lead_created_at') ? new Date(s('lead_created_at')!) : null,
  };
}

/** The trigger's own facts (`to`, `source`, `type`, `days`) agree with the event. */
export function triggerMatches(t: Trigger, data: Record<string, unknown>): boolean {
  switch (t.kind) {
    case 'lead.created':
      return !t.source || data.source === t.source;
    case 'contact.created':
      // PLATFORM-PLAN 3.4: "When a contact is added" means one at a time; only "…is imported" runs on an import.
      return t.source ? data.source === t.source : data.source !== 'import';
    case 'lead.status_changed':
    case 'listing.status_changed':
      return data.to === t.to;
    case 'lead.no_reply':
      return t.hours ? Number(data.hours) === t.hours : Number(data.days) === t.days;
    case 'appointment.booked':
    case 'appointment.completed':
      return !t.type || data.type === t.type;
    // ADR 0066
    case 'deal.stage_reached':
      return data.to === t.to && data.who === t.who;
    case 'deal.settled':
      return data.who === t.who;
    case 'buyer.matched':
      return true;
    case 'appointment.upcoming':
      return Number(data.hours) === t.hours && (!t.type || data.type === t.type);
    case 'appraisal.not_listed':
      return Number(data.days) === t.days;
    case 'sale.anniversary':
      return Number(data.years) === t.years;
    // ADR 0074
    case 'call.missed':
      return !t.caller || data.caller === t.caller;
  }
}

function fieldValues(c: ValuesCondition, f: Facts): string[] {
  switch (c.field) {
    case 'contact.name':
      return f.contactName ? [f.contactName] : [];
    case 'listing':
      return f.listingId ? [f.listingId] : [];
    case 'listing.suburb':
      return f.listingSuburb ? [f.listingSuburb] : [];
    case 'listing.channel':
      return f.listingChannel ? [f.listingChannel] : [];
    case 'lead.kind':
      return f.leadKind ? [f.leadKind] : [];
    case 'lead.source':
      return f.leadSource ? [f.leadSource] : [];
    case 'assignee': {
      const who = f.leadId ? f.leadAssignee : f.appointmentId ? f.appointmentAgent : f.contactAssignee;
      return who ? [who] : [];
    }
    case 'contact.role':
      return f.contactRoles;
    case 'appointment.type':
      return f.appointmentType ? [f.appointmentType] : [];
    // ADR 0078: nothing understood yet (or the skill off, the budget spent) — the condition never matches.
    case 'lead.intent':
      return f.leadAiIntent ? [f.leadAiIntent] : [];
    case 'lead.urgency':
      return f.leadAiUrgency ? [f.leadAiUrgency] : [];
  }
}

/** How long a workflow with an AI condition waits for the lead to be understood (ADR 0078 §7). */
export const AI_WAIT_MS = 2 * 60_000;

/**
 * Pure: should this event wait for "AI understands"? Only when one of its workflows has an AI condition, the
 * lead has not been looked at yet, and it is younger than AI_WAIT_MS — after that it is judged as it is.
 */
export function waitsForUnderstanding(specs: readonly WorkflowSpec[], f: Pick<Facts, 'leadId' | 'leadAiStatus' | 'leadCreatedAt'>, now: Date): boolean {
  if (!f.leadId || f.leadAiStatus || !f.leadCreatedAt) return false;
  if (now.getTime() - f.leadCreatedAt.getTime() >= AI_WAIT_MS) return false;
  return specs.some((s) => s.conditions.some((c) => !isNear(c) && AI_CONDITION_FIELDS.includes(c.field)));
}

const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');

export { distanceKm };

/** Every condition holds, against the record as it is now. Case and spacing do not matter (suburbs and names are typed by people). */
export function conditionsHold(conditions: Condition[], f: Facts): boolean {
  return conditions.every((c) => {
    if (isNear(c)) {
      if (f.listingLat === null || f.listingLng === null) return false;
      return distanceKm({ lat: f.listingLat, lng: f.listingLng }, c.place) <= c.km;
    }
    const have = fieldValues(c, f).map(norm);
    const want = c.values.map(norm);
    if (c.op === 'contains' || c.op === 'not_contains') {
      const hit = want.some((w) => have.some((h) => h.includes(w)));
      return c.op === 'contains' ? hit : !hit;
    }
    const hit = want.some((w) => have.includes(w));
    return c.op === 'not_in' ? !hit : hit;
  });
}

/**
 * Within the workflow's scope (D2): an agency-wide workflow, while its owner may still make one; a
 * personal one only for the owner's own record — a lead they may work (assigned to them, or on their
 * listing while unassigned), an appointment of theirs, a contact assigned to them, a listing they are on.
 * ADR 0066: a deal is theirs when they are its agent or on its listing; a sale's anniversary when the contact
 * is assigned to them or the sold listing was theirs; a buyer match when the buyer is assigned to them.
 */
export function inScope(owner: Actor, wf: { scope: string; agencyId: string }, f: Facts, kind?: TriggerKind): boolean {
  if (wf.scope === 'agency') return can(owner, 'workflow:create_agency', { type: 'workflow', agencyId: wf.agencyId });
  if (!can(owner, 'workflow:create', { type: 'workflow', agencyId: wf.agencyId })) return false;
  const onListing = () => Boolean(f.listingId) && can(owner, 'listing:edit', { type: 'listing', id: f.listingId!, agencyId: f.agencyId });
  if (kind === 'deal.stage_reached' || kind === 'deal.settled') return f.dealAgent === owner.userId || onListing();
  if (kind === 'sale.anniversary') return f.contactAssignee === owner.userId || onListing();
  if (kind === 'buyer.matched') return Boolean(f.contactId) && f.contactAssignee === owner.userId;
  // ADR 0074: a personal workflow acts on its owner's own missed calls — the number the call reached.
  if (kind === 'call.missed') return Boolean(f.callAgent) && f.callAgent === owner.userId;
  if (f.leadId) return can(owner, 'lead:update', { type: 'lead', id: f.leadId, agencyId: f.agencyId, ...(f.leadAssignee ? { ownerId: f.leadAssignee } : {}), listingId: f.leadListingId });
  if (f.appointmentId) return f.appointmentAgent === owner.userId;
  if (f.contactId) return f.contactAssignee === owner.userId;
  if (f.listingId) return can(owner, 'listing:edit', { type: 'listing', id: f.listingId, agencyId: f.agencyId });
  return false;
}

type Step = { tool: FrozenArgs['tool']; args: FrozenArgs & { gapHours?: number; window?: SendWindow }; card: ProposalCard; contactId: string | null };

/**
 * The run's steps, in order — record ids from the facts, texts with their merge fields filled. A `wait`
 * is the next step's gap; a `wait_until` its window, on the agency's clock (`timeZone`, frozen here).
 */
export function stepsFor(
  wf: { name: string },
  spec: WorkflowSpec,
  f: Facts,
  merge: MergeValues,
  now: Date,
  timeZone: string,
  names: Record<string, string> = {},
  /** ADR 0107: the member this run's `assign_in_turn` gives it to (taken in the run's transaction); null when none is left. */
  inTurn: string | null = null,
): Step[] | { problem: string } {
  const steps: Step[] = [];
  let gap = 0;
  let window: SendWindow | null = null;
  // ADR 0107: who an earlier step of this run gave it to — the agent `message_assigned_agent` tells.
  let given: string | null = null;
  // A step's wait and window belong to the first step it makes.
  const push = (args: FrozenArgs, title: string, touches: boolean) => {
    steps.push({
      tool: args.tool,
      args: { ...args, ...(gap > 0 ? { gapHours: gap } : {}), ...(window ? { window } : {}) },
      card: { title: renderMerge(title, merge), contact: { id: f.contactId ?? '', name: f.contactName ?? '' }, lines: [{ label: 'Workflow', value: wf.name }], notes: [] },
      contactId: touches ? f.contactId : null,
    });
    gap = 0;
    window = null;
  };
  for (const a of spec.actions) {
    if (a.type === 'wait') {
      gap += a.hours;
      continue;
    }
    if (a.type === 'wait_until') {
      window = windowFrom(a, timeZone);
      continue;
    }
    const contactId = f.contactId;
    const needContact = () => (contactId ? null : spec.trigger.kind === 'call.missed' ? 'the caller is not in Contacts' : 'the contact is archived, merged or gone');
    let args: FrozenArgs;
    switch (a.type) {
      case 'add_note':
        if (needContact()) return { problem: needContact()! };
        args = { tool: 'add_note', contactId: contactId!, body: renderMerge(a.text, merge), private: false };
        break;
      case 'set_next_action':
        if (needContact()) return { problem: needContact()! };
        args = { tool: 'set_next_action', contactId: contactId!, nextAction: renderMerge(a.text, merge), nextActionAt: new Date(now.getTime() + (gap / 24 + a.in_days) * DAY_MS).toISOString() };
        break;
      case 'remind_owner':
        args = { tool: 'remind', text: renderMerge(a.text, merge), email: a.mail_me };
        break;
      case 'set_lead_status':
        if (!f.leadId) return { problem: 'the lead is gone' };
        args = { tool: 'set_lead_status', leadId: f.leadId, status: a.to, before: f.leadStatus ?? '' };
        break;
      case 'assign_lead':
        if (!f.leadId) return { problem: 'the lead is gone' };
        args = { tool: 'assign_lead', leadId: f.leadId, to: a.to, from: f.leadAssignee };
        given = a.to;
        break;
      case 'assign_contact':
        if (needContact()) return { problem: needContact()! };
        args = { tool: 'assign_contacts', to: a.to, contactIds: [contactId!], from: { [contactId!]: f.contactAssignee } };
        given = a.to;
        break;
      case 'assign_in_turn': {
        if (needContact()) return { problem: needContact()! };
        if (!inTurn) return { problem: 'none of the members it gives leads to in turn is still in the agency' };
        const who = names[inTurn] ?? 'the next agent';
        // The lead (if the run has one) and the contact, to the same member: they see the person, texts go from their number.
        if (f.leadId) push({ tool: 'assign_lead', leadId: f.leadId, to: inTurn, from: f.leadAssignee }, `Give the lead to ${who}, in turn`, false);
        push({ tool: 'assign_contacts', to: inTurn, contactIds: [contactId!], from: { [contactId!]: f.contactAssignee } }, `Give the contact to ${who}, in turn`, true);
        given = inTurn;
        continue;
      }
      case 'message_assigned_agent': {
        const to = given ?? f.leadAssignee ?? f.contactAssignee;
        if (!to) return { problem: 'nobody has been given it yet, so there is no agent to message' };
        push({ tool: 'message_colleagues', to: [to], subject: renderMerge(a.subject, merge), body: renderMerge(a.body, merge) }, `Message ${names[to] ?? 'the agent it was given to'}: “${a.subject}”`, false);
        continue;
      }
      case 'tag_contact':
        if (needContact()) return { problem: needContact()! };
        args = { tool: 'tag_contact', contactId: contactId!, tag: a.tag };
        break;
      case 'message_colleagues':
        args = { tool: 'message_colleagues', to: a.to, subject: renderMerge(a.subject, merge), body: renderMerge(a.body, merge) };
        break;
      case 'send_template_email':
        if (needContact()) return { problem: needContact()! };
        // An approved template (D1), prepared and checked when the step runs — consent, opt-out, limits.
        args = { tool: 'send_template_email', part: { n: 1, of: 1, list: `Workflow “${wf.name}”` }, templateId: a.template_id, contactIds: [contactId!], gapHours: 0 };
        break;
      case 'send_template_sms':
        if (needContact()) return { problem: needContact()! };
        // ADR 0074 part 2: prepared, approved and checked when the step runs; sent from the contact's agent's number.
        args = { tool: 'send_template_sms', templateId: a.template_id, contactIds: [contactId!], workflowName: wf.name };
        break;
      case 'draft_email':
        if (needContact()) return { problem: needContact()! };
        args = { tool: 'draft_email', contactId: contactId!, instructions: a.instructions, workflowName: wf.name };
        break;
      case 'save_ai_brief':
        // ADR 0078: a card for the owner when the step runs — nothing reaches the contact without their Approve.
        if (!f.leadId) return { problem: 'the lead is gone' };
        args = { tool: 'propose_ai_brief', leadId: f.leadId, workflowName: wf.name };
        break;
    }
    push(args, actionInWords(a, names), ACTION_TOUCHES_CONTACT.has(a.type));
  }
  return steps;
}
const ACTION_TOUCHES_CONTACT = new Set(['add_note', 'set_next_action', 'assign_contact', 'tag_contact', 'send_template_email', 'send_template_sms', 'draft_email', 'save_ai_brief']);

/** ADR 0107: the member whose turn `turn` (1 for the first run) is, among those still active. Pure. */
export function pickInTurn(pool: readonly string[], turn: number): string | null {
  return pool.length ? pool[(((turn - 1) % pool.length) + pool.length) % pool.length]! : null;
}

/** ADR 0107: of these members, the ones still active in the agency, in the list's order. One query. */
async function activeInOrder(db: Db, agencyId: string, among: readonly string[]): Promise<string[]> {
  const rows = await db
    .select({ id: membership.userId })
    .from(membership)
    // ADR 0139: someone made staff after the workflow was saved drops out of the turn, as a removed member does.
    .where(and(eq(membership.agencyId, agencyId), eq(membership.status, 'active'), eq(membership.memberKind, 'agent'), inArray(membership.userId, [...among])));
  const active = new Set(rows.map((r) => r.id));
  return among.filter((id) => active.has(id));
}

/** Claim a batch of unprocessed events (a short lease, so two ticks never take the same one). */
async function claimEvents(db: Db, now: Date, limit: number): Promise<EventRow[]> {
  const stale = new Date(now.getTime() - LEASE_MS);
  return db.transaction(async (tx) => {
    const ids = await tx
      .select({ id: workflowEvent.id })
      .from(workflowEvent)
      .where(
        and(
          isNull(workflowEvent.processedAt),
          or(isNull(workflowEvent.claimedAt), lt(workflowEvent.claimedAt, stale)),
          // A failed event waits for its retry time (PLATFORM-PLAN 3.1).
          or(isNull(workflowEvent.retryAt), lte(workflowEvent.retryAt, now)),
        ),
      )
      .orderBy(asc(workflowEvent.occurredAt))
      .limit(limit)
      .for('update', { skipLocked: true });
    if (!ids.length) return [];
    return tx.update(workflowEvent).set({ claimedAt: now }).where(inArray(workflowEvent.id, ids.map((i) => i.id))).returning();
  });
}

/**
 * One workflow's wait, from its stored trigger: the hours to look back, what the event carries for
 * `triggerMatches`, the end of its dedupe key, and whether a new enquiry nobody has answered counts
 * too. Null for a wait the catalog does not allow. A wait in days keeps its old key and still looks
 * only at a buyer's later messages, so a workflow already saved behaves as it did (ADR 0085).
 */
export function noReplyWait(
  days: number | null,
  hours: number | null,
): { hours: number; data: { days: number } | { hours: number }; key: string; enquiries: boolean } | null {
  if (hours === NO_REPLY_HOURS) return { hours, data: { hours }, key: `${hours}h`, enquiries: true };
  if (hours !== null || days === null || !Number.isInteger(days) || days < 1 || days > 14) return null;
  return { hours: days * 24, data: { days }, key: String(days), enquiries: false };
}

/** `lead.no_reply`: a buyer's message last on a lead's conversation, or for a 6-hour wait a new enquiry with nothing on it, unanswered for the wait — once per message and wait. */
export async function scanNoReply(db: Db, now: Date): Promise<number> {
  const wanted = await db.execute<{ agency_id: string; days: number | null; hours: number | null }>(sql`
    select distinct agency_id, (spec->'trigger'->>'days')::int as days, (spec->'trigger'->>'hours')::int as hours from workflow
    where status = 'active' and spec->'trigger'->>'kind' = 'lead.no_reply'`);
  let made = 0;
  for (const w of wanted) {
    const wait = noReplyWait(w.days, w.hours);
    if (!wait) continue;
    // Only messages that reached the wait in the last two days: switching a workflow on never
    // floods it with every old unanswered thread.
    const from = sql`${now.toISOString()}::timestamptz - make_interval(hours => ${wait.hours}::int)`;
    const until = sql`${now.toISOString()}::timestamptz - make_interval(hours => ${wait.hours + 48}::int)`;
    // An enquiry's words are on the lead, so its conversation has no message until someone writes. A person
    // who recorded the lead by hand, or moved it on from New, has already seen it.
    const newEnquiry = wait.enquiries ? sql`or (m.id is null and l.status = 'new' and l.source = 'website' and l.created_at <= ${from} and l.created_at > ${until})` : sql``;
    const rows = await db.execute<{ lead_id: string; contact_id: string | null; listing_id: string | null; message_id: string | null }>(sql`
      select t.lead_id, l.contact_id, l.listing_id, m.id as message_id
      from mail_thread t
      join lead l on l.id = t.lead_id and l.status <> 'closed' and l.kind <> 'offer'
      left join lateral (select mm.id, mm.direction, mm.created_at from mail_message mm where mm.thread_id = t.id order by mm.created_at desc limit 1) m on true
      where t.agency_id = ${w.agency_id}
        and ((m.direction = 'in' and m.created_at <= ${from} and m.created_at > ${until}) ${newEnquiry})
      limit 200`);
    for (const r of rows) {
      const ins = await db
        .insert(workflowEvent)
        .values({ agencyId: w.agency_id, kind: 'lead.no_reply', leadId: r.lead_id, contactId: r.contact_id, listingId: r.listing_id, origin: 'system', data: wait.data, dedupeKey: `noreply:${r.lead_id}:${r.message_id ?? 'enquiry'}:${wait.key}` })
        .onConflictDoNothing()
        .returning({ id: workflowEvent.id });
      made += ins.length;
    }
  }
  return made;
}

/** Pause a workflow the system can no longer run, saying why; its owner sees it on the Workflows page. */
async function pause(db: Db, wf: WorkflowRow, reason: string): Promise<void> {
  await db.update(workflow).set({ status: 'paused', pausedReason: reason, updatedAt: sql`now()` }).where(and(eq(workflow.id, wf.id), eq(workflow.status, 'active')));
}

/** What the tick needs from outside core: the AI behind "AI decides" (ADR 0067), or null where it is not set up. */
export type WorkflowTickDeps = {
  decider?: WorkflowDecider | null;
  env?: NodeJS.ProcessEnv;
  /** false: only claim and run events — the minute tick's later rounds, the scans having run in its first. */
  scans?: boolean;
  /** The minute tick's stop: no event starts after it, and the unfinished ones go back to the queue. */
  signal?: AbortSignal;
};

export async function runWorkflowTick(db: Db, now = new Date(), limit = 50, deps: WorkflowTickDeps = {}): Promise<WorkflowTickReport> {
  const report: WorkflowTickReport = { events: 0, runs: 0, skipped: 0, paused: 0, waiting: 0, failed: 0, noReplyEvents: 0, scanned: null };
  if (deps.scans !== false) {
    report.noReplyEvents = await scanNoReply(db, now);
    report.scanned = await runTriggerScans(db, now);
  }
  const events = await claimEvents(db, now, limit);
  const workflows = new Map<string, WorkflowRow[]>();
  const owners = new Map<string, Actor | null>();
  // The tick ran out of time: this event and the rest are released, not failed — no attempt is spent. A workflow that
  // already ran for it does not run twice (one run per workflow and event).
  const release = async (i: number) => {
    const rest = events.slice(i).map((e) => e.id);
    await db.update(workflowEvent).set({ claimedAt: null }).where(and(inArray(workflowEvent.id, rest), isNull(workflowEvent.processedAt)));
    report.events -= 1;
  };
  for (const [i, ev] of events.entries()) {
    report.events += 1;
    if (deps.signal?.aborted) {
      await release(i);
      break;
    }
    try {
      if (ev.origin !== 'workflow') {
        const key = `${ev.agencyId}|${ev.kind}`;
        if (!workflows.has(key)) {
          workflows.set(
            key,
            await db
              .select()
              .from(workflow)
              .where(
                and(
                  eq(workflow.agencyId, ev.agencyId),
                  eq(workflow.status, 'active'),
                  sql`${workflow.spec}->'trigger'->>'kind' = ${ev.kind}`,
                  // A suspended agency's workflows do not react while it lasts (ADR 0050); the event is spent.
                  sql`${workflow.agencyId} not in ${SUSPENDED_AGENCY_IDS}`,
                ),
              ),
          );
        }
        const candidates = workflows.get(key)!;
        const facts = candidates.length ? await loadFacts(db, ev) : null;
        // ADR 0078 §7: a workflow with an AI condition waits (up to AI_WAIT_MS) for the lead to be understood —
        // the event stays unprocessed, its claim set to lapse in a minute (the next tick, not this tick's next round).
        const specs = candidates.map((w) => workflowSpecSchema.safeParse(w.spec)).flatMap((r) => (r.success ? [r.data] : []));
        if (facts && waitsForUnderstanding(specs, facts, now)) {
          await db.update(workflowEvent).set({ claimedAt: new Date(now.getTime() - LEASE_MS + 60_000) }).where(eq(workflowEvent.id, ev.id));
          report.waiting += 1;
          continue;
        }
        for (const wf of candidates) {
          const r = await runOne(db, wf, ev, facts!, owners, now, deps);
          if (r === 'run') report.runs += 1;
          else if (r === 'paused') report.paused += 1;
          else if (r === 'skipped') report.skipped += 1;
        }
      }
    } catch (err) {
      if (deps.signal?.aborted) {
        await release(i);
        break;
      }
      const message = err instanceof Error ? err.message : String(err);
      console.error('[workflow] event failed', ev.id, `attempt ${ev.attempts + 1}`, message);
      await db.update(workflowEvent).set(failureUpdate(ev, message, now)).where(eq(workflowEvent.id, ev.id));
      report.failed += 1;
      continue;
    }
    await db.update(workflowEvent).set({ processedAt: now }).where(eq(workflowEvent.id, ev.id));
  }
  return report;
}

async function runOne(db: Db, wf: WorkflowRow, ev: EventRow, facts: Facts, owners: Map<string, Actor | null>, now: Date, deps: WorkflowTickDeps): Promise<'run' | 'no' | 'skipped' | 'paused'> {
  const parsed = workflowSpecSchema.safeParse(wf.spec);
  if (!parsed.success || specProblem(parsed.data, wf.scope as 'mine' | 'agency')) {
    await pause(db, wf, 'Its steps are no longer valid — open it and save it again.');
    return 'paused';
  }
  const spec = parsed.data;
  if (!triggerMatches(spec.trigger, ev.data as Record<string, unknown>)) return 'no';
  const key = `${wf.ownerId}|${wf.agencyId}`;
  if (!owners.has(key)) owners.set(key, await activeMemberActor(db, wf.ownerId, wf.agencyId));
  const owner = owners.get(key) ?? null;
  if (!owner) {
    await pause(db, wf, 'Its owner is no longer an active member of the agency.');
    return 'paused';
  }
  if (wf.scope === 'agency' && !can(owner, 'workflow:create_agency', { type: 'workflow', agencyId: wf.agencyId })) {
    await pause(db, wf, 'Its owner is no longer an owner or admin, so it cannot act across the agency.');
    return 'paused';
  }
  if (!inScope(owner, wf, facts, spec.trigger.kind)) return 'no';
  if (!conditionsHold(spec.conditions, facts)) return 'no';

  // The daily cap: a runaway workflow stops for the day, and its owner is told once.
  const [{ n } = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(workflowRun)
    .where(and(eq(workflowRun.workflowId, wf.id), gt(workflowRun.createdAt, new Date(now.getTime() - DAY_MS))));
  if (n >= WORKFLOW_LIMITS.runsPerDay) {
    await db
      .insert(notification)
      .values({ userId: wf.ownerId, agencyId: wf.agencyId, kind: 'workflow_limit', title: `Your workflow “${wf.name}” reached ${WORKFLOW_LIMITS.runsPerDay} runs today and is skipping the rest until tomorrow`, dedupeKey: `wfcap:${wf.id}:${now.toISOString().slice(0, 10)}` })
      .onConflictDoNothing();
    return 'skipped';
  }

  // ADR 0067: the AI picks one of the workflow's labels — or "Not sure", the workflow's own steps — once, at the start.
  let decision: RunDecision | null = null;
  if (spec.decide) {
    decision = await decideRun(db, owner, spec.decide, facts, deps.decider ?? null, { env: deps.env, now, ...(deps.signal ? { signal: deps.signal } : {}) });
  }
  const chosen: WorkflowSpec = spec.decide ? { ...spec, actions: stepsOfChoice(spec, decision?.choice ?? null) } : spec;

  const merge: MergeValues = {
    ...(facts.contactName ? { contact_name: facts.contactName, contact_first_name: facts.contactName.trim().split(/\s+/)[0] } : {}),
    ...(facts.listingAddress ? { listing_address: facts.listingAddress } : {}),
    ...(facts.callerPhone ? { caller_phone: facts.callerPhone } : {}),
  };
  const [ownerRow] = await db.execute<{ name: string | null; email: string }>(sql`select name, email from "user" where id = ${wf.ownerId}`);
  if (ownerRow) merge.agent_name = ownerRow.name || ownerRow.email;
  // Only a workflow that waits for a time reads the agency's clock.
  let timeZone = 'Australia/Sydney';
  if (chosen.actions.some((a) => a.type === 'wait_until')) {
    const [z] = await db.select({ tz: agency.timeZone }).from(agency).where(eq(agency.id, wf.agencyId)).limit(1);
    if (z?.tz) timeZone = z.tz;
  }
  // Each step's title names its template and people, as the card did — the run's panel shows it (ADR 0106 part 3).
  const names = await namesFor(db, wf.agencyId, chosen);
  // ADR 0107: the in-turn members still in the agency, in the list's order; the turn itself is taken in the run's transaction.
  const turnStep = chosen.actions.find((a) => a.type === 'assign_in_turn');
  const pool = turnStep?.type === 'assign_in_turn' ? await activeInOrder(db, wf.agencyId, turnStep.among) : [];
  let steps = stepsFor(wf, chosen, facts, merge, now, timeZone, names, pool[0] ?? null);
  // A step that reaches a contact runs only while its owner has that skill switched on (ADR 0058, 0069).
  if (!('problem' in steps)) {
    for (const key of new Set(chosen.actions.map((a) => SKILL_OF_WORKFLOW_STEP[a.type]).filter((k) => k !== undefined))) {
      if (!(await isSkillOn(db, owner, key))) {
        steps = { problem: `“${platformSkill(key).name}” is switched off in Skills` };
        break;
      }
    }
  }

  return db.transaction(async (tx) => {
    const [run] = await tx
      .insert(workflowRun)
      .values({ workflowId: wf.id, agencyId: wf.agencyId, eventId: ev.id, status: 'problem' in steps ? 'skipped' : 'started', contactId: facts.contactId, leadId: facts.leadId, error: 'problem' in steps ? `Not run: ${steps.problem}.` : null,
        // Only when there was one: a workflow without a decision never names the column, so this code also runs
        // against a database that does not have migration 0069 yet (ADR 0067).
        ...(decision ? { decision } : {}) })
      .onConflictDoNothing({ target: [workflowRun.workflowId, workflowRun.eventId] })
      .returning({ id: workflowRun.id });
    if (!run) return 'no' as const; // this event already ran for this workflow
    if ('problem' in steps) return 'skipped' as const;
    if (turnStep) {
      // One guarded increment: two runs at once never take the same turn.
      const [t] = await tx.update(workflow).set({ turn: sql`${workflow.turn} + 1` }).where(eq(workflow.id, wf.id)).returning({ turn: workflow.turn });
      steps = stepsFor(wf, chosen, facts, merge, now, timeZone, names, pickInTurn(pool, t!.turn));
      if ('problem' in steps) return 'skipped' as const;
    }
    const endsAt = new Date(now.getTime() + 30 * DAY_MS);
    const [task] = await tx
      .insert(assistantTask)
      .values({ agencyId: wf.agencyId, userId: wf.ownerId, conversationId: null, title: `Workflow: ${wf.name}`.slice(0, 200), status: 'proposed', endsAt })
      .returning({ id: assistantTask.id });
    for (const [i, s] of steps.entries()) {
      await tx.insert(proposedAction).values({
        agencyId: wf.agencyId,
        userId: wf.ownerId,
        conversationId: null,
        contactId: s.contactId,
        tool: s.tool,
        args: s.args,
        card: s.card,
        status: 'blocked',
        origin: 'workflow',
        idempotencyKey: `wf:${run.id}:${i + 1}`,
        expiresAt: endsAt,
        taskId: task!.id,
        taskSeq: i + 1,
      });
    }
    // The owner decided every step when they approved the workflow; the first is due now (or after its wait).
    await activateTask(tx, task!.id, wf.ownerId, now);
    await tx.update(workflowRun).set({ taskId: task!.id }).where(eq(workflowRun.id, run.id));
    return 'run' as const;
  });
}

/** History: processed events after 30 days, runs after 90 (ADR 0041 defaults). The runs' tasks keep their own record. */
export async function purgeWorkflowHistory(db: Db, now = new Date()): Promise<{ events: number; runs: number }> {
  const events = await db.delete(workflowEvent).where(and(lt(workflowEvent.occurredAt, new Date(now.getTime() - 30 * DAY_MS)), sql`${workflowEvent.processedAt} is not null`)).returning({ id: workflowEvent.id });
  const runs = await db.delete(workflowRun).where(lt(workflowRun.createdAt, new Date(now.getTime() - 90 * DAY_MS))).returning({ id: workflowRun.id });
  return { events: events.length, runs: runs.length };
}
