import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { contact, user, type Db, type DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';
import { CONTACT_LIKELIHOODS, missingDetails, type ContactLikelihood, type ContactRoleKind, type ContactSource, type MissingDetail } from './contact-schema';
import { CONTACT_NOT_FOUND, roleArray } from './list-contacts';
import {
  contactAccessColumns,
  contactResource,
  idArray,
  type ContactAccessFacts,
} from './visibility';

const assignee = alias(user, 'assignee');
const consentBy = alias(user, 'consent_by');

const UUID = /^[0-9a-f-]{36}$/i;

/** The contact row and the facts can() needs, in one statement. Agency in the WHERE. */
export async function loadContactHead(db: DbOrTx, actor: Actor, contactId: string) {
  if (!actor.agencyId || !UUID.test(contactId)) return null;
  const [row] = await db
    .select({
      id: contact.id,
      agencyId: contact.agencyId,
      name: contact.name,
      email: contact.email,
      phone: contact.phone,
      phoneKey: contact.phoneKey,
      addressLine: contact.addressLine,
      addressSuburb: contact.addressSuburb,
      addressState: contact.addressState,
      addressPostcode: contact.addressPostcode,
      addressLatitude: contact.addressLatitude,
      addressLongitude: contact.addressLongitude,
      source: contact.source,
      assignedTo: contact.assignedTo,
      assigneeName: assignee.name,
      assigneeEmail: assignee.email,
      nextAction: contact.nextAction,
      nextActionAt: contact.nextActionAt,
      marketingConsentAt: contact.marketingConsentAt,
      marketingConsentNote: contact.marketingConsentNote,
      adAudienceConsentAt: contact.adAudienceConsentAt,
      adAudienceConsentNote: contact.adAudienceConsentNote,
      consentByName: consentBy.name,
      consentByEmail: consentBy.email,
      emailOptOutAt: contact.emailOptOutAt,
      archivedAt: contact.archivedAt,
      mergedIntoId: contact.mergedIntoId,
      tags: contact.tags,
      // ADR 0135: read through to_jsonb, null on a database without migration 0127, so this deploys before it.
      likelihood: sql<string | null>`to_jsonb(${contact}) ->> 'likelihood'`,
      createdAt: contact.createdAt,
      updatedAt: contact.updatedAt,
      roles: sql<unknown>`(
        select array_agg(r.role order by r.role) from contact_role r where r.contact_id = ${contact.id}
      )`,
      inferredRoles: sql<unknown>`(
        select array_agg(r.role order by r.role) from contact_role r
        where r.contact_id = ${contact.id} and r.source = 'inferred'
      )`,
      ...contactAccessColumns(contact.id, contact.agencyId),
    })
    .from(contact)
    .leftJoin(assignee, eq(assignee.id, contact.assignedTo))
    .leftJoin(consentBy, eq(consentBy.id, contact.marketingConsentBy))
    .where(and(eq(contact.id, contactId), eq(contact.agencyId, actor.agencyId)))
    .limit(1);
  if (!row) return null;
  const facts: ContactAccessFacts = {
    id: row.id,
    agencyId: row.agencyId,
    assignedTo: row.assignedTo,
    leadAssigneeIds: idArray(row.leadAssigneeIds),
    listingAgentIds: idArray(row.listingAgentIds),
  };
  return { row, facts };
}

declare const readable: unique symbol;

/**
 * Proof that can() said this actor may read this contact. Only `getContact`
 * makes one, so the profile's other reads (timeline, properties, notes,
 * counts) can take it instead of re-checking — and cannot be called with a
 * bare id somebody typed.
 */
export type ReadableContact = { readonly id: string; readonly agencyId: string; readonly [readable]: true };

export type DuplicateSuggestion = { id: string; name: string; email: string | null; phone: string | null };

export type ContactView = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  /** Where they live (ADR 0079): the parts, and the pin when the address picker gave one. */
  address: {
    line: string | null;
    suburb: string | null;
    state: string | null;
    postcode: string | null;
    latitude: number | null;
    longitude: number | null;
  };
  /** Starting details the profile still lacks — shown as "missing", never refused. */
  missing: MissingDetail[];
  source: ContactSource;
  roles: ContactRoleKind[];
  /** ADR 0107: free tags, as typed. */
  tags: string[];
  /** Tags read off what the person did, not chosen by anyone — shown as such. */
  inferredRoles: ContactRoleKind[];
  /** ADR 0135: how likely they are to act, as a person judged it; null = nobody said. */
  likelihood: ContactLikelihood | null;
  assignedTo: string | null;
  assigneeName: string | null;
  nextAction: string | null;
  nextActionAt: Date | null;
  marketingConsent: { at: Date; note: string | null; byName: string | null } | null;
  /** ADR 0116: consent to match them, hashed, with the agency's ad accounts. */
  adAudienceConsent: { at: Date; note: string | null } | null;
  emailOptOutAt: Date | null;
  /** Put away; hidden from the directory's default view. */
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** Same phone, different person — for an admin to merge or leave (ADR 0018). */
  possibleDuplicates: DuplicateSuggestion[];
  /** Decided by can(); the screen draws from these, the actions re-check. */
  mayUpdate: boolean;
  mayArchive: boolean;
  mayAssign: boolean;
  mayMerge: boolean;
  mayNote: boolean;
  /** A new email to them (ADR 0035): `mail:compose`. Whether it can be SENT (address, opt-out) is the compose screen's. */
  mayEmail: boolean;
  /** For the profile's other reads. See `ReadableContact`. */
  ref: ReadableContact;
};

/**
 * One contact, if this actor may see it. Two statements at most: the contact,
 * then — only for somebody who may merge — others sharing its phone key.
 * A merged contact answers with where it went, so an old link still lands.
 */
export async function getContact(
  db: Db,
  actor: Actor,
  contactId: string,
): Promise<ContactView | { mergedInto: string }> {
  const head = await loadContactHead(db, actor, contactId);
  if (!head) throw CONTACT_NOT_FOUND();
  const { row, facts } = head;
  const resource = contactResource(facts);
  if (!can(actor, 'contact:read', resource)) throw CONTACT_NOT_FOUND();
  if (row.mergedIntoId) return { mergedInto: row.mergedIntoId };

  const mayMerge = can(actor, 'contact:merge', resource);
  const possibleDuplicates =
    mayMerge && row.phoneKey
      ? await db
          .select({ id: contact.id, name: contact.name, email: contact.email, phone: contact.phone })
          .from(contact)
          .where(
            and(
              eq(contact.agencyId, row.agencyId),
              eq(contact.phoneKey, row.phoneKey),
              ne(contact.id, row.id),
              isNull(contact.mergedIntoId),
            ),
          )
          .limit(10)
      : [];

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    address: {
      line: row.addressLine,
      suburb: row.addressSuburb,
      state: row.addressState,
      postcode: row.addressPostcode,
      latitude: row.addressLatitude === null ? null : Number(row.addressLatitude),
      longitude: row.addressLongitude === null ? null : Number(row.addressLongitude),
    },
    missing: missingDetails(row),
    source: row.source as ContactSource,
    roles: roleArray(row.roles),
    tags: row.tags ?? [],
    inferredRoles: roleArray(row.inferredRoles),
    likelihood: (CONTACT_LIKELIHOODS as readonly string[]).includes(row.likelihood ?? '') ? (row.likelihood as ContactLikelihood) : null,
    assignedTo: row.assignedTo,
    assigneeName: row.assignedTo ? row.assigneeName || row.assigneeEmail || null : null,
    nextAction: row.nextAction,
    nextActionAt: row.nextActionAt ? new Date(row.nextActionAt) : null,
    adAudienceConsent: row.adAudienceConsentAt ? { at: new Date(row.adAudienceConsentAt), note: row.adAudienceConsentNote } : null,
    marketingConsent: row.marketingConsentAt
      ? {
          at: new Date(row.marketingConsentAt),
          note: row.marketingConsentNote,
          byName: row.consentByName || row.consentByEmail || null,
        }
      : null,
    emailOptOutAt: row.emailOptOutAt ? new Date(row.emailOptOutAt) : null,
    archivedAt: row.archivedAt ? new Date(row.archivedAt) : null,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
    possibleDuplicates,
    mayUpdate: can(actor, 'contact:update', resource),
    mayArchive: can(actor, 'contact:archive', resource),
    mayAssign: can(actor, 'contact:assign', resource),
    mayMerge,
    mayNote: can(actor, 'note:create', resource),
    mayEmail: can(actor, 'mail:compose', resource),
    ref: { id: row.id, agencyId: row.agencyId } as ReadableContact,
  };
}
