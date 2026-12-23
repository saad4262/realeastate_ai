import { and, desc, eq, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { contact, contactProperty, contactRole, contactSearchText, lead, mailThread, user, type Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import {
  CONTACT_PAGE_SIZE,
  CONTACT_ROLES,
  type ContactListQuery,
  type ContactRoleKind,
  type ContactSource,
  type MissingDetail,
  missingDetails,
} from './contact-schema';
import { leadScopeFilters } from '../leads/list-leads';
import { threadScopeFilters } from '../mail/threads';
import { auPhoneKey } from './phone';
import { visibleContactIdsSql } from './visibility';

const assignee = alias(user, 'assignee');

export class ContactError extends Error {
  readonly code: 'forbidden' | 'not_found' | 'invalid' | 'duplicate' | 'conflict';
  /** On `duplicate`: the contact that already has this email. */
  readonly existingId?: string;
  constructor(code: ContactError['code'], message: string, existingId?: string) {
    super(message);
    this.name = 'ContactError';
    this.code = code;
    if (existingId) this.existingId = existingId;
  }
}

/** One wording for "no such contact" and "not yours", so ids cannot be probed. */
export const CONTACT_NOT_FOUND = () => new ContactError('not_found', 'That contact was not found');

export type ContactRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  /** "Bondi Beach NSW 2026" — the place only; the street is on the profile. */
  place: string | null;
  /** Starting details still to get (ADR 0079). */
  missing: MissingDetail[];
  roles: ContactRoleKind[];
  /** ADR 0107. */
  tags: string[];
  source: ContactSource;
  assignedTo: string | null;
  assigneeName: string | null;
  archived: boolean;
  createdAt: Date;
  /** The CRM directory's columns, each under the scope of its own screen (leads and inbox), so no row says more than they open. */
  properties: number;
  openLeads: number;
  /** The newest lead's stage (new … closed), or null without one. */
  stage: string | null;
  lastActivity: { at: Date; channel: 'enquiry' | 'email' } | null;
  nextActionAt: Date | null;
};

export type ContactPage = {
  rows: ContactRow[];
  total: number;
  page: number;
  pageSize: number;
  /** Decided by can(), so the screen never compares roles (#2). */
  mayCreate: boolean;
  /** Whether this directory is the whole agency's, and so may filter by any member. */
  seesAll: boolean;
};

/** `%`, `_` and `\` are LIKE syntax; a search for "50%" means the characters. */
function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

/** Parses `{buyer,seller}` or an array — what array_agg of an enum comes back as. */
function roleArray(value: unknown): ContactRoleKind[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.replace(/^\{|\}$/g, '').split(',')
      : [];
  return raw.filter((r): r is ContactRoleKind => (CONTACT_ROLES as readonly string[]).includes(r));
}

/**
 * The directory's WHERE clauses for a query, as this actor sees it — the
 * visibility rule plus every filter. Shared with the template email's
 * Prepare (ADR 0022), so a saved filter resolves to exactly the people the
 * directory would list.
 */
export function contactQueryFilters(actor: Actor, query: Partial<ContactListQuery>, seesAll: boolean): SQL[] {
  const filters: SQL[] = [
    eq(contact.agencyId, actor.agencyId as string),
    isNull(contact.mergedIntoId),
    sql`${contact.id} in (${visibleContactIdsSql(actor)})`,
  ];

  const q = query.q?.trim();
  if (q) {
    const pattern = likePattern(q);
    const key = auPhoneKey(q);
    filters.push(
      or(
        // Name, email, phone, and (ADR 0079) suburb and street: "Parramatta" finds the people who live there. Trigram-indexed.
        sql`${contactSearchText(contact)} ilike ${pattern}`,
        ...(key ? [eq(contact.phoneKey, key)] : []),
      )!,
    );
  }
  if (query.role) {
    filters.push(
      sql`exists (select 1 from contact_role r where r.contact_id = ${contact.id} and r.role = ${query.role})`,
    );
  }
  // ADR 0107: whatever its case — "cold" finds "Cold". Within one agency's visible contacts, so no index of its own.
  if (query.tag) filters.push(sql`exists (select 1 from unnest(${contact.tags}) x where lower(x) = lower(${query.tag}))`);
  if (query.source) filters.push(eq(contact.source, query.source));
  if (query.assigned === 'me') filters.push(eq(contact.assignedTo, actor.userId));
  else if (query.assigned === 'none') filters.push(isNull(contact.assignedTo));
  // Somebody else's book is a filter only on a directory that already holds it.
  else if (query.assigned && seesAll) filters.push(eq(contact.assignedTo, query.assigned));
  // Archived people are out of the way unless asked for (ADR 0018).
  if (query.archived === 'archived') filters.push(isNotNull(contact.archivedAt));
  else if (query.archived !== 'all') filters.push(isNull(contact.archivedAt));

  return filters;
}

/**
 * One page of the contacts this actor may see, newest first, with the total.
 *
 * One statement: the total is a window function and the roles a sub-select,
 * so `query-count.test.ts` holds it to one query. Who is visible is
 * `visibleContactIdsSql` — the same rule can() applies to one contact.
 */
export async function listContacts(
  db: Db,
  actor: Actor,
  query: Partial<ContactListQuery> = {},
): Promise<ContactPage> {
  if (!actor.agencyId) throw new ContactError('forbidden', 'You do not have permission to view contacts');
  const directory = { type: 'contact', agencyId: actor.agencyId };
  if (!can(actor, 'contact:read', directory)) {
    throw new ContactError('forbidden', 'You do not have permission to view contacts');
  }
  const seesAll = can(actor, 'contact:read_all', directory);
  const page = Math.max(1, query.page ?? 1);

  const filters = contactQueryFilters(actor, query, seesAll);
  const leads = leadScopeFilters(db, actor);

  const rows = await db
    .select({
      id: contact.id,
      name: contact.name,
      email: contact.email,
      phone: contact.phone,
      addressLine: contact.addressLine,
      addressSuburb: contact.addressSuburb,
      addressState: contact.addressState,
      addressPostcode: contact.addressPostcode,
      source: contact.source,
      assignedTo: contact.assignedTo,
      assigneeName: assignee.name,
      assigneeEmail: assignee.email,
      createdAt: contact.createdAt,
      archivedAt: contact.archivedAt,
      tags: contact.tags,
      roles: sql<unknown>`(
        select array_agg(r.role order by r.role) from contact_role r where r.contact_id = ${contact.id}
      )`,
      nextActionAt: contact.nextActionAt,
      properties: sql<number>`(${db.select({ n: sql`count(distinct ${contactProperty.propertyId})` }).from(contactProperty).where(eq(contactProperty.contactId, contact.id))})`,
      openLeads: sql<number>`(${db.select({ n: sql`count(*)` }).from(lead).where(and(eq(lead.contactId, contact.id), sql`${lead.status} <> 'closed'`, ...leads))})`,
      stage: sql<string | null>`(${db.select({ s: sql`${lead.status}::text` }).from(lead).where(and(eq(lead.contactId, contact.id), ...leads)).orderBy(desc(lead.createdAt)).limit(1)})`,
      lastLeadAt: sql<string | null>`(${db.select({ at: sql`max(${lead.createdAt})` }).from(lead).where(and(eq(lead.contactId, contact.id), ...leads))})`,
      lastMailAt: sql<string | null>`(${db
        .select({ at: sql`max(${mailThread.lastMessageAt})` })
        .from(mailThread)
        .leftJoin(lead, eq(lead.id, mailThread.leadId))
        .where(and(eq(mailThread.contactId, contact.id), ...threadScopeFilters(db, actor)))})`,
      total: sql<number>`count(*) over()`,
    })
    .from(contact)
    .leftJoin(assignee, eq(assignee.id, contact.assignedTo))
    .where(and(...filters))
    .orderBy(desc(contact.createdAt), desc(contact.id))
    .limit(CONTACT_PAGE_SIZE)
    .offset((page - 1) * CONTACT_PAGE_SIZE);

  return {
    rows: rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      phone: r.phone,
      place: [r.addressSuburb, r.addressState, r.addressPostcode].filter(Boolean).join(' ') || null,
      missing: missingDetails(r),
      roles: roleArray(r.roles),
      tags: r.tags ?? [],
      source: r.source as ContactSource,
      assignedTo: r.assignedTo,
      assigneeName: r.assignedTo ? r.assigneeName || r.assigneeEmail || null : null,
      archived: Boolean(r.archivedAt),
      createdAt: new Date(r.createdAt),
      properties: Number(r.properties ?? 0),
      openLeads: Number(r.openLeads ?? 0),
      stage: r.stage ?? null,
      lastActivity: lastActivity(r.lastLeadAt, r.lastMailAt),
      nextActionAt: r.nextActionAt ? new Date(r.nextActionAt) : null,
    })),
    // bigint arrives as a string (ARCHITECTURE § 5).
    total: Number(rows[0]?.total ?? 0),
    page,
    pageSize: CONTACT_PAGE_SIZE,
    mayCreate: can(actor, 'contact:create', directory),
    seesAll,
  };
}

/** The newer of the last enquiry and the last email. Pure. */
export function lastActivity(leadAt: unknown, mailAt: unknown): ContactRow['lastActivity'] {
  const l = leadAt ? new Date(leadAt as string) : null;
  const m = mailAt ? new Date(mailAt as string) : null;
  if (!l && !m) return null;
  return m && (!l || m > l) ? { at: m, channel: 'email' } : { at: l as Date, channel: 'enquiry' };
}

export type ContactDirectoryStats = {
  total: number;
  /** Added since the first of this month, and in the whole of last month (Sydney time). */
  newThisMonth: number;
  newLastMonth: number;
  /** People with an open lead this actor can see. */
  active: number;
  /** A next action due by the end of tomorrow, or overdue. */
  followUpsDue: number;
  /** People added in each of the last six months, oldest first — the cards' sparklines. */
  monthly: number[];
  /** How many hold each role, for the segment chips. */
  byRole: Partial<Record<ContactRoleKind, number>>;
};

/**
 * The CRM directory's cards and chips, in one statement over exactly the people the directory lists (archived left
 * out, as the default view does). Every figure is SQL's (#4).
 * shortcut: months are cut on Sydney time, not the agency's own zone; upgrade when an agency outside AEST/AEDT signs up.
 */
export async function contactDirectoryStats(db: Db, actor: Actor): Promise<ContactDirectoryStats> {
  const empty: ContactDirectoryStats = { total: 0, newThisMonth: 0, newLastMonth: 0, active: 0, followUpsDue: 0, monthly: [0, 0, 0, 0, 0, 0], byRole: {} };
  if (!actor.agencyId || !can(actor, 'contact:read', { type: 'contact', agencyId: actor.agencyId })) return empty;
  const seesAll = can(actor, 'contact:read_all', { type: 'contact', agencyId: actor.agencyId });
  const visible = db.select({ id: contact.id, createdAt: contact.createdAt, nextActionAt: contact.nextActionAt }).from(contact).where(and(...contactQueryFilters(actor, {}, seesAll)));
  const openLead = db
    .select({ one: sql`1` })
    .from(lead)
    .where(and(sql`${lead.contactId} = v.id`, sql`${lead.status} <> 'closed'`, ...leadScopeFilters(db, actor)));
  const month = sql`date_trunc('month', now() at time zone 'Australia/Sydney')`;
  const [r] = await db.execute<Record<string, unknown>>(sql`
    with v as (${visible}), m as (select generate_series(${month} - interval '5 months', ${month}, interval '1 month') as start)
    select
      (select count(*) from v) as total,
      (select count(*) from v where (v.created_at at time zone 'Australia/Sydney') >= ${month}) as this_month,
      (select count(*) from v where (v.created_at at time zone 'Australia/Sydney') >= ${month} - interval '1 month'
        and (v.created_at at time zone 'Australia/Sydney') < ${month}) as last_month,
      (select count(*) from v where exists (${openLead})) as active,
      (select count(*) from v where (v.next_action_at at time zone 'Australia/Sydney') < date_trunc('day', now() at time zone 'Australia/Sydney') + interval '2 days') as due,
      (select array_agg((select count(*) from v where date_trunc('month', v.created_at at time zone 'Australia/Sydney') = m.start) order by m.start) from m) as monthly,
      (select json_object_agg(x.role, x.n) from (select r.role, count(*) as n from ${contactRole} r where r.contact_id in (select id from v) group by r.role) x) as by_role
  `);
  const n = (x: unknown) => Number(x ?? 0);
  const monthly = Array.isArray(r?.monthly) ? r.monthly.map(n) : String(r?.monthly ?? '').replace(/[{}]/g, '').split(',').filter(Boolean).map(n);
  const byRole: ContactDirectoryStats['byRole'] = {};
  for (const [role, count] of Object.entries((r?.by_role as Record<string, unknown> | null) ?? {})) {
    if ((CONTACT_ROLES as readonly string[]).includes(role)) byRole[role as ContactRoleKind] = n(count);
  }
  return {
    total: n(r?.total),
    newThisMonth: n(r?.this_month),
    newLastMonth: n(r?.last_month),
    active: n(r?.active),
    followUpsDue: n(r?.due),
    monthly: monthly.length === 6 ? monthly : empty.monthly,
    byRole,
  };
}

/** ADR 0107: every tag on the people this actor may see, A–Z, for the directory's filter. One statement. */
export async function listContactTags(db: Db, actor: Actor): Promise<string[]> {
  if (!actor.agencyId || !can(actor, 'contact:read', { type: 'contact', agencyId: actor.agencyId })) return [];
  const seesAll = can(actor, 'contact:read_all', { type: 'contact', agencyId: actor.agencyId });
  const rows = await db
    .selectDistinct({ tag: sql<string>`unnest(${contact.tags})` })
    .from(contact)
    .where(and(...contactQueryFilters(actor, { archived: 'all' }, seesAll)))
    .orderBy(sql`1`)
    .limit(200);
  return rows.map((r) => r.tag);
}

export { roleArray };
