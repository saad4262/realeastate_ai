import { and, asc, desc, eq, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  agentProfile,
  lead,
  listingAgent,
  mailThread,
  membership,
  property,
  user,
  type Db,
  type leadKindEnum,
  type leadStatusEnum,
} from '@repo/db';
import { can, type Actor, type MembershipRole } from '../permissions';
import { formatAddress } from '../listings/listing-schema';
import type { StoredUnderstanding } from './understand';
import { leadOutcomeSql, toOutcome, type LeadOutcome } from './outcome';

/** Derived from the enums, never re-typed (#8). */
export type LeadKind = (typeof leadKindEnum.enumValues)[number];
export type LeadStatus = (typeof leadStatusEnum.enumValues)[number];

/** The user row again, as the person a lead is assigned to. */
const assignee = alias(user, 'assignee');

/** One row of the agency's inbox. */
export type LeadRow = {
  id: string;
  kind: LeadKind;
  status: LeadStatus;
  name: string;
  email: string;
  phone: string | null;
  message: string | null;
  /** Dollars, on an offer. Null on every other kind. */
  offerAmount: number | null;
  /**
   * The address, always. A lead is anchored to the property (docs/adr/0012),
   * which is what lets an enquiry and an offer sit in one table and one list —
   * an offer has no listing to take an address from.
   */
  propertyId: string;
  address: string;
  suburb: string;
  state: string;
  postcode: string;
  /** Which ad brought it in, if an ad did. Null on an offer. */
  listingId: string | null;
  createdAt: Date;
  /** Its email conversation (ADR 0016). Null only before migration 0016 ran. */
  threadId: string | null;
  /** Whose job it is, or null while nobody's. */
  assignedTo: string | null;
  assigneeName: string | null;
  /** Where it came in: `website`, `manual`… */
  source: string;
  /** The person it is from, once matched to a contact (ADR 0018). Opens their lead workspace (ADR 0134). */
  contactId: string | null;
  /** The ad's auction time, when it came through an auction listing (ADR 0134: an auction lead). */
  auctionAt: Date | null;
  /** How a closed lead ended, Converted or Lost (ADR 0134, migration 0126); null while open or when nobody said. */
  outcome: LeadOutcome | null;
  /**
   * Whether THIS actor may change the status — decided by can() here, with the
   * row's assignee as its owner, so the table never compares roles (#2).
   */
  mayUpdate: boolean;
  /**
   * ADR 0078: what the AI understood of it, labelled as the AI's on every screen — or null while nothing was
   * (skill off, not yet, no text…). `status` says which.
   */
  ai: LeadAiView | null;
  aiStatus: string | null;
};

export type LeadAiView = {
  intent: string;
  urgency: string | null;
  summary: string | null;
  intentWhy: string | null;
  urgencyWhy: string | null;
  facts: { field: string; value: number | string | string[]; quote: string }[];
  dropped: { field: string; value: string; why: string }[];
};

/** The tab counts, over the whole inbox rather than the page. */
export type LeadCounts = {
  total: number;
  /** Unactioned, any kind. What the nav badge shows. */
  unread: number;
  /** Private offers the actor is allowed to see. Zero when they are not. */
  offers: number;
};

export type LeadPage = {
  rows: LeadRow[];
  counts: LeadCounts;
  /**
   * Whether this actor may see private offers at all.
   *
   * Returned rather than recomputed in the UI: the screen has to know whether
   * to draw the Offers tab, and a second role check in a component is the thing
   * non-negotiable #2 forbids. The decision is made once, by can().
   */
  maySeeOffers: boolean;
  /** Whether this actor may assign leads. Same reasoning as `maySeeOffers`. */
  mayAssign: boolean;
};

export type ListLeadsOptions = {
  /** Narrow to one kind — the tabs. Omit for everything visible. */
  kind?: LeadKind;
  /** One person's leads, for their contact profile (ADR 0018). Still scoped as below. */
  contactId?: string;
  /** ADR 0078: only leads the AI understood as this kind of person. */
  aiIntent?: string;
  /** ADR 0078: only leads the AI rated urgent. */
  aiUrgent?: boolean;
  limit?: number;
  offset?: number;
};

export class LeadError extends Error {
  readonly code: 'forbidden';
  constructor(message: string) {
    super(message);
    this.name = 'LeadError';
    this.code = 'forbidden';
  }
}

const FORBIDDEN = new LeadError('You do not have permission to view this inbox');

/**
 * The leads this actor may see, as WHERE clauses on `lead` — the inbox's rule,
 * shared with the contact profile and its timeline so they can never show a
 * lead the inbox would not.
 *
 * Their agency; no offers without `lead:read_offer`; and an agent's are THEIR
 * leads (ADR 0014): assigned to them, or come through a listing they are named
 * on — assigned to anyone or no one.
 *
 * In SQL, like the offer filter, and for the same reason: the counts are
 * window functions over this scan, so an agent's tab counts describe their
 * leads and never disclose how many the rest of the agency has. The listing
 * half reads `listing_agent` in the statement rather than trusting the
 * actor's loaded links, so a caller that forgot to load them narrows to
 * "assigned to me" instead of widening.
 */
export function leadScopeFilters(db: Db, actor: Actor): SQL[] {
  const agencyId = actor.agencyId ?? '00000000-0000-0000-0000-000000000000';
  const resource = { type: 'lead', agencyId };
  const filters: SQL[] = [eq(lead.agencyId, agencyId)];
  // ADR 0137: without the inbox-wide answer, only offers assigned to them.
  if (!can(actor, 'lead:read_offer', resource)) filters.push(or(ne(lead.kind, 'offer'), eq(lead.assignedTo, actor.userId))!);
  if (!can(actor, 'lead:read_all', resource)) {
    filters.push(
      or(
        eq(lead.assignedTo, actor.userId),
        inArray(
          lead.listingId,
          db
            .select({ id: listingAgent.listingId })
            .from(listingAgent)
            .where(eq(listingAgent.userId, actor.userId)),
        ),
      )!,
    );
  }
  return filters;
}

/**
 * One page of the agency's lead inbox, plus the counts for the whole of it.
 *
 * ## Two permissions, and why the second one filters rows
 *
 * `lead:read` opens the inbox. `lead:read_offer` is narrower — an offer is a
 * named person's financial intent about somebody's home, and only the people
 * who run the agency are told about one. Both answers come from `can()`; this
 * function turns the second into a WHERE clause rather than checking a role
 * itself, which is what keeps the rule in permissions.ts (#2).
 *
 * An actor without `lead:read_offer` does not see offers filtered out of their
 * counts — they see an inbox in which offers never existed. A visible "3
 * hidden" would tell an assistant that three offers arrived, which is most of
 * what the restriction exists to withhold.
 *
 * ## One statement
 *
 * The counts are window functions over the same scan, not a second SELECT —
 * the same reasoning as `listAgencyListingsPage`, and `query-count.test.ts`
 * holds it to one query. `filter (where ...)` evaluates before LIMIT, so the
 * tab counts stay inbox-wide however small the page is.
 */
export async function listAgencyLeads(
  db: Db,
  actor: Actor,
  opts: ListLeadsOptions = {},
): Promise<LeadPage> {
  if (!actor.agencyId) throw FORBIDDEN;

  const resource = { type: 'lead', agencyId: actor.agencyId };
  if (!can(actor, 'lead:read', resource)) throw FORBIDDEN;

  const maySeeOffers = can(actor, 'lead:read_offer', resource);
  const mayAssign = can(actor, 'lead:assign', resource);

  // Asking for the offers tab without the permission is a refusal, not an empty
  // list: an empty page would read as "no offers yet" to somebody who simply
  // may not see them, and they would stop looking.
  if (opts.kind === 'offer' && !maySeeOffers) throw FORBIDDEN;

  const filters = leadScopeFilters(db, actor);
  if (opts.kind) filters.push(eq(lead.kind, opts.kind));
  if (opts.contactId) filters.push(eq(lead.contactId, opts.contactId));
  // ADR 0078: what the AI understood, as filters (Leads: Buyers, Sellers, Urgent).
  if (opts.aiIntent) filters.push(eq(lead.aiIntent, opts.aiIntent));
  if (opts.aiUrgent) filters.push(eq(lead.aiUrgency, 'high'));

  const rows = await db
    .select({
      id: lead.id,
      kind: lead.kind,
      status: lead.status,
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      message: lead.message,
      offerAmount: lead.offerAmount,
      propertyId: lead.propertyId,
      listingId: lead.listingId,
      createdAt: lead.createdAt,
      threadId: mailThread.id,
      assignedTo: lead.assignedTo,
      assigneeName: assignee.name,
      source: lead.source,
      contactId: lead.contactId,
      auctionAt: sql<Date | string | null>`(select l.auction_date from listing l where l.id = ${lead.listingId})`,
      outcome: leadOutcomeSql,
      assigneeEmail: assignee.email,
      unit: property.unit,
      streetNumber: property.streetNumber,
      street: property.street,
      suburb: property.suburb,
      state: property.state,
      postcode: property.postcode,
      aiIntent: lead.aiIntent,
      aiUrgency: lead.aiUrgency,
      aiSummary: lead.aiSummary,
      aiQualification: lead.aiQualification,
      aiStatus: lead.aiStatus,
      totalCount: sql<number>`count(*) over()`,
      unreadCount: sql<number>`count(*) filter (where ${lead.status} = 'new') over()`,
      offerCount: sql<number>`count(*) filter (where ${lead.kind} = 'offer') over()`,
    })
    .from(lead)
    .innerJoin(property, eq(property.id, lead.propertyId))
    .leftJoin(assignee, eq(assignee.id, lead.assignedTo))
    // One row per lead: `mail_thread.lead_id` is unique.
    .leftJoin(mailThread, eq(mailThread.leadId, lead.id))
    .where(and(...filters))
    // Newest first, with a unique tiebreaker so a page boundary inside a group
    // sharing a timestamp does not repeat one row and skip another.
    .orderBy(desc(lead.createdAt), desc(lead.id))
    .limit(opts.limit ?? 50)
    .offset(opts.offset ?? 0);

  const first = rows[0];

  return {
    rows: rows.map((r) => ({
      id: r.id,
      kind: r.kind as LeadKind,
      status: r.status as LeadStatus,
      name: r.name,
      email: r.email,
      phone: r.phone,
      message: r.message,
      // numeric arrives from the driver as a string, and 0 is not the same as
      // "this lead is not an offer".
      offerAmount: r.offerAmount === null ? null : Number(r.offerAmount),
      propertyId: r.propertyId,
      address: formatAddress(r),
      suburb: r.suburb,
      state: r.state,
      postcode: r.postcode,
      listingId: r.listingId,
      createdAt: r.createdAt,
      threadId: r.threadId ?? null,
      assignedTo: r.assignedTo,
      assigneeName: r.assignedTo ? r.assigneeName || r.assigneeEmail : null,
      source: r.source,
      contactId: r.contactId,
      // A sub-select's timestamp arrives from the driver as a string.
      auctionAt: r.auctionAt ? new Date(r.auctionAt) : null,
      outcome: r.status === 'closed' ? toOutcome(r.outcome) : null,
      mayUpdate: can(actor, 'lead:update', {
        type: 'lead',
        id: r.id,
        agencyId: actor.agencyId as string,
        listingId: r.listingId,
        ...(r.assignedTo ? { ownerId: r.assignedTo } : {}),
      }),
      ai: aiView(r),
      aiStatus: r.aiStatus ?? null,
    })),
    counts: {
      /**
       * Number(), and it is not defensive padding. count() returns bigint and
       * the driver hands bigint back as a STRING — so these arrive as "3" while
       * the type says number, which is a lie TypeScript cannot catch. The
       * console header read "Live 31" the last time this was missed.
       *
       * A count is only present when a row is: window functions have nothing to
       * project over an empty result, so an empty inbox is zero, not undefined.
       */
      total: Number(first?.totalCount ?? 0),
      unread: Number(first?.unreadCount ?? 0),
      offers: Number(first?.offerCount ?? 0),
    },
    maySeeOffers,
    mayAssign,
  };
}

/** Somebody a lead can be given to. */
export type LeadAssignee = {
  userId: string;
  name: string;
  /**
   * Whether they may be given a private offer. Decided by can() against their
   * own membership, so the picker can grey them out on an offer row instead of
   * offering a choice `assignLead` would then refuse.
   */
  mayTakeOffers: boolean;
};

/**
 * The active members of the actor's agency, for the assign picker.
 *
 * Only for an actor who may assign at all — anybody else gets an empty list,
 * not a refusal, because the inbox renders for them too and simply draws no
 * picker. Invited and suspended members are left out: `assignLead` refuses
 * them, and a picker should not offer what the write will reject.
 */
export async function listLeadAssignees(db: Db, actor: Actor): Promise<LeadAssignee[]> {
  if (!actor.agencyId) return [];
  const resource = { type: 'lead', agencyId: actor.agencyId };
  if (!can(actor, 'lead:assign', resource)) return [];

  const rows = await db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      displayName: agentProfile.displayName,
      role: membership.role,
      memberKind: membership.memberKind,
    })
    .from(membership)
    .innerJoin(user, eq(user.id, membership.userId))
    .leftJoin(agentProfile, eq(agentProfile.userId, membership.userId))
    .where(and(eq(membership.agencyId, actor.agencyId), eq(membership.status, 'active')))
    .orderBy(asc(user.name), asc(user.id));

  // ADR 0140: staff are never given work by someone else, so they are offered only to themselves.
  return rows.filter((r) => r.memberKind === 'agent' || r.userId === actor.userId).map((r) => {
    const them: Actor = {
      userId: r.userId,
      agencyId: actor.agencyId,
      membershipRole: r.role as MembershipRole,
    };
    return {
      userId: r.userId,
      name: r.displayName || r.name || r.email,
      // ADR 0137: asked as if the offer were theirs, since assigning makes it so.
      mayTakeOffers: can(them, 'lead:read_offer', { ...resource, ownerId: r.userId }),
    };
  });
}

/** The AI's understanding as a screen shows it, or null when there is none to show. Pure. */
function aiView(r: { aiIntent: string | null; aiUrgency: string | null; aiSummary: string | null; aiQualification: unknown; aiStatus: string | null }): LeadAiView | null {
  if (!r.aiIntent || (r.aiStatus !== 'done' && r.aiStatus !== 'not_sure')) return null;
  const q = (r.aiQualification ?? {}) as Partial<StoredUnderstanding>;
  return {
    intent: r.aiIntent,
    urgency: r.aiUrgency,
    summary: r.aiSummary,
    intentWhy: q.intentWhy ?? null,
    urgencyWhy: q.urgencyWhy ?? null,
    facts: Array.isArray(q.facts) ? q.facts : [],
    dropped: Array.isArray(q.dropped) ? q.dropped : [],
  };
}
