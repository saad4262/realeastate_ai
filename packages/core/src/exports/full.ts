import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { activity, agency, appointment, appointmentParticipant, auditLog, contact, document, exportJob, lead, listing, listingPriceChange, mailMessage, mailThread, media, membership, notification, property, user, type Db, type DbOrTx } from '@repo/db';
import { can, type Actor, type Resource } from '../permissions';
import { auditSentence, recordAudit } from '../audit';
import { enqueueJob, type JobHandler, type JobRow } from '../jobs';
import { memberContext } from '../platform/member-actor';
import { visibleContactIdsSql } from '../contacts/visibility';
import { privateActivityVisibleSql } from '../contacts/notes';
import { numberScopeSql } from '../contacts/communications';
import { threadScopeFilters } from '../mail/threads';
import { documentScopeFilters } from '../documents/visibility';
import { deleteDocumentObject, downloadDocumentObject, putExportObject, signDocumentDownload } from '../documents/storage';
import { listingScopeFilters } from '../listings/scope';
import { visibleDealsSql } from '../deals/deals';
import { appointmentScopeFilters } from '../appointments/appointments';
import { mediaUrl } from '../media/media-url';
import { agencyTimeZone } from '../widgets/registry';
import { buildDataExportReadyEmail } from '../email/team-notices';
import type { ReminderDeps } from '../appointments/reminders';
import { requireExportWindow } from './verify';
import { VIEWER_HTML } from './viewer/viewer.generated';
import { BOM, datasetPages, day, exportPageFor, ExportError, EXPORT_PAGE, iso, line, type Page, type QuickDataset } from './quick';

/**
 * Full export (ADR 0104 phase 3): everything a member may see, as CSVs in `data.zip` plus the real photos and
 * documents in ~40 MB parts. Built by the job queue's bulk lane one step per job, each step enqueuing the next;
 * the member is re-checked at every step. Parts live under `exports/` in the private documents bucket for 24 hours.
 */

export const EXPORT_KEEP_HOURS = 24;
export const EXPORTS_PER_DAY = 5;
/** A zip part stops growing here: under Storage's default 50 MB upload and comfortable in a function's memory. */
export const PART_BYTES = 40 * 1024 * 1024;
/** A files step stops starting downloads here, so it ends well inside the tick and the job's lease. */
const STEP_BUDGET_MS = 25_000;
const FILES_PAGE = 200;
export const EXPORT_JOB_KIND = 'data.export';

/** Storage and the clock, injectable for tests; the defaults are the real ones. */
export type ExportDeps = {
  put: (key: string, bytes: Uint8Array, contentType: string) => Promise<void>;
  get: (key: string) => Promise<Uint8Array>;
  /** A listing photo from the public media bucket. */
  photo: (key: string) => Promise<Uint8Array>;
  remove: (key: string) => Promise<boolean>;
  now: () => Date;
  notice?: ReminderDeps['notice'];
};

async function fetchPhoto(key: string): Promise<Uint8Array> {
  const url = mediaUrl(key);
  if (!url) throw new Error('Media storage is not configured');
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Photo not returned (HTTP ${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

export const realExportDeps = (notice?: ReminderDeps['notice']): ExportDeps => ({
  put: putExportObject,
  get: downloadDocumentObject,
  photo: fetchPhoto,
  remove: deleteDocumentObject,
  now: () => new Date(),
  ...(notice ? { notice } : {}),
});

// ── The CSV steps ────────────────────────────────────────────────────────────

type CsvStep = {
  file: string;
  /** Who gets this file at all, by the rule of the screen it comes from; everyone when absent. */
  may?: (actor: Actor) => boolean;
  /** `before`: the export's cut-off (ADR 0108, `backupCutoff`): every file keeps only rows created before it. */
  pages: (db: Db, actor: Actor, tz: string, before: Date) => { headers: readonly string[]; page: (after: string | null) => Promise<Page> };
};

const quick = (dataset: QuickDataset, query: Record<string, unknown> = {}): CsvStep['pages'] => (db, actor, tz, before) => datasetPages(db, actor, dataset, query, tz, before);
const res = (actor: Actor, type: Resource['type']): Resource => ({ type, agencyId: actor.agencyId as string });
/** The whole agency's records (the team, opt-outs): owners and admins, as the team screen. */
const seesAgency = (actor: Actor) => can(actor, 'contact:read_all', res(actor, 'contact'));
const upTo = (col: SQL, before: Date) => sql`${col} < ${before.toISOString()}::timestamptz`;
const author = alias(user, 'export_actor');

export const CSV_STEPS: CsvStep[] = [
  { file: 'customers.csv', pages: quick('contacts', { archived: 'all' }) },
  { file: 'listings.csv', pages: quick('listings') },
  { file: 'leads.csv', pages: quick('leads') },
  { file: 'appointments.csv', pages: quick('appointments') },
  { file: 'deals.csv', pages: quick('deals') },
  { file: 'notes.csv', pages: quick('notes') },
  {
    file: 'activity.csv',
    pages: (db, actor, _tz, before) => ({
      headers: ['contact_name', 'kind', 'by_email', 'detail', 'occurred_at', 'id', 'contact_id'],
      page: async (after) => {
        const where: SQL[] = [eq(activity.agencyId, actor.agencyId as string), sql`${activity.contactId} in (${visibleContactIdsSql(actor)})`, privateActivityVisibleSql(actor), lt(activity.createdAt, before)];
        if (after) where.push(gt(activity.id, after));
        const rows = await db
          .select({ id: activity.id, kind: activity.kind, payload: activity.payload, occurredAt: activity.occurredAt, contactId: activity.contactId, contactName: contact.name, by: author.email })
          .from(activity)
          .innerJoin(contact, eq(contact.id, activity.contactId))
          .leftJoin(author, eq(author.id, activity.actorId))
          .where(and(...where))
          .orderBy(asc(activity.id))
          .limit(EXPORT_PAGE);
        return rows.map((r) => ({ id: r.id, cells: line([r.contactName, r.kind, r.by, JSON.stringify(r.payload ?? {}), iso(r.occurredAt), r.id, r.contactId]) }));
      },
    }),
  },
  {
    file: 'sms.csv',
    // The texts screen's rule (ADR 0070): an agent's own number, an owner's every number.
    pages: (db, actor, _tz, before) => ({
      headers: ['direction', 'counterpart', 'our_number', 'number_of', 'contact_name', 'body', 'status', 'error', 'kind', 'sent_by', 'created_at', 'id', 'contact_id'],
      page: async (after) =>
        (await db.execute<Record<string, string | null>>(sql`
          select m.id, m.direction::text, m.counterpart, pn.e164, u.email as number_of, c.name as contact_name, m.body, m.status, m.error, m.kind,
            (select s.email from "user" s where s.id = m.sent_by) as sent_by, ${isoSql(sql`m.created_at`)} as created_at, m.contact_id
          from sms_message m
          join phone_number pn on pn.id = m.phone_number_id
          join "user" u on u.id = pn.user_id
          left join contact c on c.id = m.contact_id
          where m.agency_id = ${actor.agencyId} and ${numberScopeSql(actor, actor.agencyId as string)} and ${upTo(sql`m.created_at`, before)} ${after ? sql`and m.id > ${after}` : sql``}
          order by m.id limit ${EXPORT_PAGE}`)).map((r) => ({
          id: r.id!,
          cells: line([r.direction, r.counterpart, r.e164, r.number_of, r.contact_name, r.body, r.status, r.error, r.kind, r.sent_by, r.created_at, r.id, r.contact_id]),
        })),
    }),
  },
  {
    file: 'calls.csv',
    // Calls on the agency's numbers, the same rule; a call logged by hand is in activity.csv (`call_logged`).
    pages: (db, actor, _tz, before) => ({
      headers: ['kind', 'status', 'outcome', 'from', 'our_number', 'number_of', 'contact_name', 'handled_at', 'ai_call_back', 'ai_transcript', 'ai_recording_url', 'created_at', 'id', 'contact_id'],
      page: async (after) =>
        (await db.execute<Record<string, string | null>>(sql`
          select pc.id, pc.kind, pc.status, pc.outcome, pc.from_e164, pn.e164, u.email as number_of, c.name as contact_name,
            ${isoSql(sql`pc.handled_at`)} as handled_at, pc.ai_status, pc.ai_transcript, pc.ai_recording_url, ${isoSql(sql`pc.created_at`)} as created_at, pc.contact_id
          from phone_call pc
          join phone_number pn on pn.id = pc.phone_number_id
          join "user" u on u.id = pn.user_id
          left join contact c on c.id = pc.contact_id
          where pc.agency_id = ${actor.agencyId} and ${numberScopeSql(actor, actor.agencyId as string)} and ${upTo(sql`pc.created_at`, before)} ${after ? sql`and pc.id > ${after}` : sql``}
          order by pc.id limit ${EXPORT_PAGE}`)).map((r) => ({
          id: r.id!,
          cells: line([r.kind, r.status, r.outcome, r.from_e164, r.e164, r.number_of, r.contact_name, r.handled_at, r.ai_status, r.ai_transcript, r.ai_recording_url, r.created_at, r.id, r.contact_id]),
        })),
    }),
  },
  {
    file: 'emails.csv',
    // The inbox's rule (`threadScopeFilters`): offers only for whoever may read them.
    pages: (db, actor, _tz, before) => ({
      headers: ['subject', 'direction', 'status', 'from_email', 'from_name', 'to_emails', 'text', 'contact_email', 'sent_by', 'created_at', 'id', 'thread_id', 'lead_id'],
      page: async (after) => {
        const where: SQL[] = [...threadScopeFilters(db, actor), lt(mailMessage.createdAt, before)];
        if (after) where.push(gt(mailMessage.id, after));
        const rows = await db
          .select({
            id: mailMessage.id, subject: mailMessage.subject, direction: mailMessage.direction, status: mailMessage.status, fromEmail: mailMessage.fromEmail,
            fromName: mailMessage.fromName, toEmails: mailMessage.toEmails, text: mailMessage.text, contactEmail: mailThread.contactEmail,
            sentBy: author.email, createdAt: mailMessage.createdAt, threadId: mailMessage.threadId, leadId: mailThread.leadId,
          })
          .from(mailMessage)
          .innerJoin(mailThread, eq(mailThread.id, mailMessage.threadId))
          .leftJoin(lead, eq(lead.id, mailThread.leadId))
          .leftJoin(author, eq(author.id, mailMessage.sentBy))
          .where(and(...where))
          .orderBy(asc(mailMessage.id))
          .limit(EXPORT_PAGE);
        return rows.map((r) => ({
          id: r.id,
          cells: line([r.subject, r.direction, r.status, r.fromEmail, r.fromName, (r.toEmails ?? []).join(';'), r.text, r.contactEmail, r.sentBy, iso(r.createdAt), r.id, r.threadId, r.leadId]),
        }));
      },
    }),
  },
  {
    file: 'documents.csv',
    pages: (db, actor, _tz, before) => ({
      headers: ['title', 'kind', 'scope', 'file', 'mime_type', 'size_bytes', 'private', 'contact_id', 'listing_id', 'created_at', 'id'],
      page: async (after) => {
        const rows = await documentPage(db, actor, after, EXPORT_PAGE, before);
        return rows.map((r) => ({
          id: r.id,
          cells: line([r.title, r.kind, r.scope, documentPath(r), r.mimeType, r.sizeBytes, r.isPrivate ? 'yes' : '', r.contactId, r.listingId, iso(r.createdAt), r.id]),
        }));
      },
    }),
  },
  {
    file: 'photos.csv',
    pages: (db, actor, _tz, before) => ({
      headers: ['listing_id', 'kind', 'file', 'caption', 'main', 'order', 'id'],
      page: async (after) => (await photoPage(db, actor, after, EXPORT_PAGE, before)).map((r) => ({ id: r.id, cells: line([r.listingId, r.kind, photoPath(r), r.caption, r.isMain ? 'yes' : '', r.sortOrder, r.id]) })),
    }),
  },
  // ── ADR 0108: the rest of the agency's records, each by its own screen's rule ──
  {
    file: 'buyer_requirements.csv',
    // A buyer's brief is read only through a customer the member sees (ADR 0055).
    pages: (db, actor, _tz, before) => ({
      headers: ['contact_name', 'channel', 'status', 'price_min', 'price_max', 'min_bedrooms', 'min_bathrooms', 'suburbs', 'property_types', 'note', 'by_email', 'created_at', 'updated_at', 'id', 'contact_id'],
      page: async (after) =>
        (await db.execute<Record<string, string | null>>(sql`
          select br.id, c.name as contact_name, br.channel, br.status, br.price_min::text, br.price_max::text, br.min_bedrooms::text, br.min_bathrooms::text,
            array_to_string(br.suburbs, '; ') as suburbs, array_to_string(br.property_types, '; ') as property_types, br.note,
            (select u.email from "user" u where u.id = br.created_by) as by_email, ${isoSql(sql`br.created_at`)} as created_at, ${isoSql(sql`br.updated_at`)} as updated_at, br.contact_id
          from buyer_requirement br join contact c on c.id = br.contact_id
          where br.agency_id = ${actor.agencyId} and br.contact_id in (${visibleContactIdsSql(actor)}) and ${upTo(sql`br.created_at`, before)}
            ${after ? sql`and br.id > ${after}` : sql``}
          order by br.id limit ${EXPORT_PAGE}`)).map((r) => ({
          id: r.id!,
          cells: line([r.contact_name, r.channel, r.status, num(r.price_min), num(r.price_max), r.min_bedrooms, num(r.min_bathrooms), r.suburbs, r.property_types, r.note, r.by_email, r.created_at, r.updated_at, r.id, r.contact_id]),
        })),
    }),
  },
  {
    file: 'customer_properties.csv',
    // What a customer owns, sells or rents (not an enquiry: that is leads.csv), on customers the member sees.
    pages: (db, actor, _tz, before) => ({
      headers: ['contact_name', 'relation', 'address', 'suburb', 'state', 'postcode', 'note', 'created_at', 'id', 'contact_id', 'property_id'],
      page: async (after) =>
        (await db.execute<Record<string, string | null>>(sql`
          select cp.id, c.name as contact_name, cp.relation::text, p.unit, p.street_number, p.street, p.suburb, p.state, p.postcode, cp.note,
            ${isoSql(sql`cp.created_at`)} as created_at, cp.contact_id, cp.property_id
          from contact_property cp join contact c on c.id = cp.contact_id join property p on p.id = cp.property_id
          where c.agency_id = ${actor.agencyId} and cp.contact_id in (${visibleContactIdsSql(actor)}) and ${upTo(sql`cp.created_at`, before)}
            ${after ? sql`and cp.id > ${after}` : sql``}
          order by cp.id limit ${EXPORT_PAGE}`)).map((r) => ({
          id: r.id!,
          cells: line([r.contact_name, r.relation, address(r), r.suburb, r.state, r.postcode, r.note, r.created_at, r.id, r.contact_id, r.property_id]),
        })),
    }),
  },
  {
    file: 'price_history.csv',
    pages: (db, actor, _tz, before) => ({
      headers: ['address', 'old_display', 'old_from', 'old_to', 'new_display', 'new_from', 'new_to', 'changed_at', 'id', 'listing_id'],
      page: async (after) => {
        const where: SQL[] = [...listingScopeFilters(actor), lt(listingPriceChange.changedAt, before)];
        if (after) where.push(gt(listingPriceChange.id, after));
        const rows = await db
          .select({
            id: listingPriceChange.id, listingId: listingPriceChange.listingId, oldDisplay: listingPriceChange.oldDisplay, oldFrom: listingPriceChange.oldFrom, oldTo: listingPriceChange.oldTo,
            newDisplay: listingPriceChange.newDisplay, newFrom: listingPriceChange.newFrom, newTo: listingPriceChange.newTo, changedAt: listingPriceChange.changedAt,
            unit: property.unit, streetNumber: property.streetNumber, street: property.street, suburb: property.suburb,
          })
          .from(listingPriceChange)
          .innerJoin(listing, eq(listing.id, listingPriceChange.listingId))
          .innerJoin(property, eq(property.id, listing.propertyId))
          .where(and(...where))
          .orderBy(asc(listingPriceChange.id))
          .limit(EXPORT_PAGE);
        return rows.map((r) => ({
          id: r.id,
          cells: line([address({ unit: r.unit, street_number: r.streetNumber, street: r.street, suburb: r.suburb }), r.oldDisplay, num(r.oldFrom), num(r.oldTo), r.newDisplay, num(r.newFrom), num(r.newTo), iso(r.changedAt), r.id, r.listingId]),
        }));
      },
    }),
  },
  {
    file: 'deal_conditions.csv',
    // The deals the pipeline shows the member (`visibleDealsSql`), every stage and status.
    pages: (db, actor, _tz, before) => ({
      headers: ['deal_address', 'kind', 'label', 'due_on', 'done_at', 'order', 'id', 'deal_id'],
      page: async (after) =>
        (await db.execute<Record<string, string | null>>(sql`
          select dc.id, dc.deal_id, dc.kind, dc.label, dc.due_on::text, ${isoSql(sql`dc.done_at`)} as done_at, dc.sort::text, p.unit, p.street_number, p.street, p.suburb
          from deal_condition dc join deal d on d.id = dc.deal_id join property p on p.id = d.property_id
          where ${visibleDealsSql(actor)} and ${upTo(sql`dc.created_at`, before)} ${after ? sql`and dc.id > ${after}` : sql``}
          order by dc.id limit ${EXPORT_PAGE}`)).map((r) => ({
          id: r.id!,
          cells: line([address(r), r.kind, r.label, r.due_on, r.done_at, r.sort, r.id, r.deal_id]),
        })),
    }),
  },
  {
    file: 'deal_history.csv',
    pages: (db, actor, _tz, before) => ({
      headers: ['deal_address', 'kind', 'automatic', 'by_email', 'note', 'created_at', 'id', 'deal_id'],
      page: async (after) =>
        (await db.execute<Record<string, string | null | boolean>>(sql`
          select de.id, de.deal_id, de.kind, de.auto, (select u.email from "user" u where u.id = de.actor_id) as by_email, de.note,
            ${isoSql(sql`de.created_at`)} as created_at, p.unit, p.street_number, p.street, p.suburb
          from deal_event de join deal d on d.id = de.deal_id join property p on p.id = d.property_id
          where ${visibleDealsSql(actor)} and ${upTo(sql`de.created_at`, before)} ${after ? sql`and de.id > ${after}` : sql``}
          order by de.id limit ${EXPORT_PAGE}`)).map((r) => ({
          id: r.id as string,
          cells: line([address(r as Record<string, string | null>), r.kind as string, r.auto ? 'yes' : '', r.by_email as string | null, r.note as string | null, r.created_at as string, r.id as string, r.deal_id as string]),
        })),
    }),
  },
  {
    file: 'appointment_attendees.csv',
    // Colleagues on the appointments the member's calendar shows. No id of its own: the cursor is the pair.
    pages: (db, actor, _tz, before) => ({
      headers: ['appointment_title', 'starts_at', 'member_name', 'member_email', 'added_at', 'declined_at', 'appointment_id', 'user_id'],
      page: async (after) => {
        const key = sql`${appointmentParticipant.appointmentId}::text || ':' || ${appointmentParticipant.userId}::text`;
        const where: SQL[] = [...appointmentScopeFilters(actor), lt(appointment.createdAt, before), lt(appointmentParticipant.addedAt, before)];
        if (after) where.push(sql`${key} > ${after}`);
        const rows = await db
          .select({
            key: sql<string>`${key}`, appointmentId: appointmentParticipant.appointmentId, userId: appointmentParticipant.userId, addedAt: appointmentParticipant.addedAt,
            declinedAt: appointmentParticipant.declinedAt, title: appointment.title, startsAt: appointment.startsAt, name: user.name, email: user.email,
          })
          .from(appointmentParticipant)
          .innerJoin(appointment, eq(appointment.id, appointmentParticipant.appointmentId))
          .innerJoin(user, eq(user.id, appointmentParticipant.userId))
          .where(and(...where))
          .orderBy(asc(key))
          .limit(EXPORT_PAGE);
        return rows.map((r) => ({ id: r.key, cells: line([r.title, iso(r.startsAt), r.name, r.email, iso(r.addedAt), iso(r.declinedAt), r.appointmentId, r.userId]) }));
      },
    }),
  },
  {
    file: 'email_campaigns.csv',
    // The bulk email and SMS screens' rule: a member's own sends; an owner's or admin's, the agency's.
    may: (actor) => can(actor, 'email_batch:read', res(actor, 'email_batch')),
    pages: (db, actor, _tz, before) => ({
      headers: ['template_name', 'subject', 'body', 'audience', 'channel', 'status', 'by_email', 'prepared_at', 'approved_at', 'finished_at', 'cancelled_at', 'recipients', 'sent', 'skipped', 'failed', 'id', 'listing_id'],
      page: async (after) => {
        const admin = can(actor, 'email_template:manage', res(actor, 'email_template'));
        return (await db.execute<Record<string, string | null>>(sql`
          select b.id, b.template_snapshot->>'name' as template_name, b.template_snapshot->>'subject' as subject, b.template_snapshot->>'body' as body,
            b.filter_snapshot->>'name' as audience, b.channel, b.status, u.email as by_email,
            ${isoSql(sql`b.prepared_at`)} as prepared_at, ${isoSql(sql`b.approved_at`)} as approved_at, ${isoSql(sql`b.finished_at`)} as finished_at, ${isoSql(sql`b.cancelled_at`)} as cancelled_at,
            (select count(*) from email_batch_recipient r where r.batch_id = b.id)::text as recipients,
            (select count(*) from email_batch_recipient r where r.batch_id = b.id and r.sent_at is not null)::text as sent,
            (select count(*) from email_batch_recipient r where r.batch_id = b.id and (r.skip_reason is not null or r.skipped_at_send))::text as skipped,
            (select count(*) from email_batch_recipient r where r.batch_id = b.id and r.sent_at is null and r.error is not null)::text as failed,
            b.listing_id
          from email_batch b left join "user" u on u.id = b.user_id
          where b.agency_id = ${actor.agencyId} ${admin ? sql`` : sql`and b.user_id = ${actor.userId}`} and ${upTo(sql`b.created_at`, before)}
            ${after ? sql`and b.id > ${after}` : sql``}
          order by b.id limit ${EXPORT_PAGE}`)).map((r) => ({
          id: r.id!,
          cells: line([r.template_name, r.subject, r.body, r.audience, r.channel, r.status, r.by_email, r.prepared_at, r.approved_at, r.finished_at, r.cancelled_at, r.recipients, r.sent, r.skipped, r.failed, r.id, r.listing_id]),
        }));
      },
    }),
  },
  {
    file: 'email_campaign_recipients.csv',
    may: (actor) => can(actor, 'email_batch:read', res(actor, 'email_batch')),
    pages: (db, actor, _tz, before) => ({
      headers: ['name', 'email', 'phone', 'sent_at', 'skip_reason', 'error', 'campaign_id', 'contact_id', 'id'],
      page: async (after) => {
        const admin = can(actor, 'email_template:manage', res(actor, 'email_template'));
        return (await db.execute<Record<string, string | null>>(sql`
          select r.id, r.name, r.email, r.phone, ${isoSql(sql`r.sent_at`)} as sent_at, coalesce(r.skip_reason, case when r.skipped_at_send then 'skipped at send' end) as skip_reason,
            r.error, r.batch_id, r.contact_id
          from email_batch_recipient r join email_batch b on b.id = r.batch_id
          where b.agency_id = ${actor.agencyId} ${admin ? sql`` : sql`and b.user_id = ${actor.userId}`} and ${upTo(sql`b.created_at`, before)}
            ${after ? sql`and r.id > ${after}` : sql``}
          order by r.id limit ${EXPORT_PAGE}`)).map((r) => ({
          id: r.id!,
          cells: line([r.name, r.email, r.phone, r.sent_at, r.skip_reason, r.error, r.batch_id, r.contact_id, r.id]),
        }));
      },
    }),
  },
  {
    file: 'email_templates.csv',
    // The templates screen's rule (the agency's and the member's own; an admin's, all), retired ones too: history.
    may: (actor) => can(actor, 'email_template:read', res(actor, 'email_template')),
    pages: (db, actor, _tz, before) => ({
      headers: ['name', 'channel', 'subject', 'body', 'status', 'agency_wide', 'by_email', 'approved_at', 'retired_at', 'created_at', 'updated_at', 'id'],
      page: async (after) => {
        const admin = can(actor, 'email_template:manage', res(actor, 'email_template'));
        return (await db.execute<Record<string, string | null | boolean>>(sql`
          select t.id, t.name, t.channel, t.subject, t.body, t.status, t.agency_wide, (select u.email from "user" u where u.id = t.created_by) as by_email,
            ${isoSql(sql`t.approved_at`)} as approved_at, ${isoSql(sql`t.retired_at`)} as retired_at, ${isoSql(sql`t.created_at`)} as created_at, ${isoSql(sql`t.updated_at`)} as updated_at
          from email_template t
          where t.agency_id = ${actor.agencyId} ${admin ? sql`` : sql`and (t.agency_wide or t.created_by = ${actor.userId})`} and ${upTo(sql`t.created_at`, before)}
            ${after ? sql`and t.id > ${after}` : sql``}
          order by t.id limit ${EXPORT_PAGE}`)).map((r) => ({
          id: r.id as string,
          cells: line([r.name as string, r.channel as string, r.subject as string, r.body as string, r.status as string, r.agency_wide ? 'yes' : '', r.by_email as string | null, r.approved_at as string, r.retired_at as string, r.created_at as string, r.updated_at as string, r.id as string]),
        }));
      },
    }),
  },
  {
    file: 'team_messages.csv',
    // Team conversations the member is on, and only those: an owner does not read colleagues' own threads (ADR 0035).
    may: (actor) => can(actor, 'team_message:read', res(actor, 'team_thread')),
    pages: (db, actor, _tz, before) => ({
      headers: ['conversation', 'from_email', 'channel', 'text', 'created_at', 'id', 'thread_id'],
      page: async (after) =>
        (await db.execute<Record<string, string | null>>(sql`
          select m.id, t.subject, (select u.email from "user" u where u.id = m.sender_id) as from_email, m.channel, m.text, ${isoSql(sql`m.created_at`)} as created_at, m.thread_id
          from team_message m join team_thread t on t.id = m.thread_id
          where m.agency_id = ${actor.agencyId} and t.agency_id = ${actor.agencyId}
            and exists (select 1 from team_thread_member tm where tm.thread_id = m.thread_id and tm.user_id = ${actor.userId})
            and ${upTo(sql`m.created_at`, before)} ${after ? sql`and m.id > ${after}` : sql``}
          order by m.id limit ${EXPORT_PAGE}`)).map((r) => ({
          id: r.id!,
          cells: line([r.subject, r.from_email, r.channel, r.text, r.created_at, r.id, r.thread_id]),
        })),
    }),
  },
  {
    file: 'sms_opt_outs.csv',
    // Numbers that replied STOP: the agency's own list, for owners and admins. No id: the number is the cursor.
    may: seesAgency,
    pages: (db, actor, _tz, before) => ({
      headers: ['number', 'opted_out_at'],
      page: async (after) =>
        (await db.execute<Record<string, string | null>>(sql`
          select o.e164, ${isoSql(sql`o.created_at`)} as created_at from sms_opt_out o
          where o.agency_id = ${actor.agencyId} and ${upTo(sql`o.created_at`, before)} ${after ? sql`and o.e164 > ${after}` : sql``}
          order by o.e164 limit ${EXPORT_PAGE}`)).map((r) => ({ id: r.e164!, cells: line([r.e164, r.created_at]) })),
    }),
  },
  {
    file: 'audit_log.csv',
    // Who did what, as the audit page shows owners and admins.
    may: (actor) => can(actor, 'audit:read', res(actor, 'audit')),
    pages: (db, actor, _tz, before) => ({
      headers: ['when', 'what', 'action', 'by_email', 'about_email', 'detail', 'id'],
      page: async (after) => {
        const by = alias(user, 'export_audit_by');
        const about = alias(user, 'export_audit_about');
        const where: SQL[] = [eq(auditLog.agencyId, actor.agencyId as string), lt(auditLog.createdAt, before)];
        if (after) where.push(gt(auditLog.id, after));
        const rows = await db
          .select({ id: auditLog.id, action: auditLog.action, detail: auditLog.detail, createdAt: auditLog.createdAt, byEmail: by.email, aboutEmail: about.email, subjectName: about.name })
          .from(auditLog)
          .leftJoin(by, eq(by.id, auditLog.actorUserId))
          .leftJoin(about, eq(about.id, auditLog.subjectUserId))
          .where(and(...where))
          .orderBy(asc(auditLog.id))
          .limit(EXPORT_PAGE);
        return rows.map((r) => ({ id: r.id, cells: line([iso(r.createdAt), auditSentence(r), r.action, r.byEmail, r.aboutEmail, JSON.stringify(r.detail ?? {}), r.id]) }));
      },
    }),
  },
  {
    file: 'team.csv',
    may: seesAgency,
    pages: (db, actor, _tz, before) => ({
      headers: ['name', 'email', 'role', 'status', 'joined_at', 'removed_at', 'user_id'],
      page: async (after) => {
        const where: SQL[] = [eq(membership.agencyId, actor.agencyId as string), lt(membership.createdAt, before)];
        if (after) where.push(gt(membership.id, after));
        const rows = await db
          .select({ id: membership.id, userId: membership.userId, role: membership.role, status: membership.status, joinedAt: membership.joinedAt, removedAt: membership.removedAt, name: user.name, email: user.email })
          .from(membership)
          .innerJoin(user, eq(user.id, membership.userId))
          .where(and(...where))
          .orderBy(asc(membership.id))
          .limit(EXPORT_PAGE);
        return rows.map((r) => ({ id: r.id, cells: line([r.name, r.email, r.role, r.status, iso(r.joinedAt), iso(r.removedAt), r.userId]) }));
      },
    }),
  },
];

/**
 * ADR 0108: where each of the agency's tables goes in a member's backup (the file it is read into), or why it does
 * not. `exports/coverage.test.ts` holds every table with an `agency_id`, and every table hanging off one, to exactly
 * one of the two lists, so a new table cannot be left out without someone deciding it.
 */
export const MEMBER_EXPORT_TABLES: Record<string, string> = {
  contact: 'customers.csv',
  contact_role: 'customers.csv',
  contact_property: 'customer_properties.csv',
  buyer_requirement: 'buyer_requirements.csv',
  listing: 'listings.csv',
  listing_agent: 'listings.csv',
  inspection: 'listings.csv', // open-home times only; a buyer's bookings are theirs
  listing_price_change: 'price_history.csv',
  media: 'photos.csv',
  lead: 'leads.csv',
  appointment: 'appointments.csv',
  appointment_participant: 'appointment_attendees.csv',
  deal: 'deals.csv',
  deal_condition: 'deal_conditions.csv',
  deal_event: 'deal_history.csv',
  note: 'notes.csv',
  activity: 'activity.csv',
  phone_number: 'sms.csv',
  sms_message: 'sms.csv',
  sms_opt_out: 'sms_opt_outs.csv',
  phone_call: 'calls.csv',
  mail_thread: 'emails.csv',
  mail_message: 'emails.csv',
  email_batch: 'email_campaigns.csv',
  email_batch_recipient: 'email_campaign_recipients.csv',
  email_template: 'email_templates.csv',
  team_thread: 'team_messages.csv',
  team_thread_member: 'team_messages.csv',
  team_message: 'team_messages.csv',
  document: 'documents.csv',
  membership: 'team.csv',
  audit_log: 'audit_log.csv',
};

export const NOT_IN_MEMBER_EXPORT: Record<string, string> = {
  // ADR 0128.
  review: 'public reviews written by buyers, not the agency’s records; they stay on the site and on the Reviews page',
  review_report: 'reports go to the platform, not to the agency',
  // ADR 0139.
  listing_counter: 'a sequence the listing insert trigger bumps, not a record: nothing in it to keep or restore',
  member_counter: 'a sequence the membership insert trigger bumps, not a record: nothing in it to keep or restore',
  agent_target: "the agency's own planning numbers for a quarter, not a business record; re-entered on the Performance tab",
  member_task: 'short-lived to-dos between colleagues; the work they point at (listings, contacts, leads) is exported',
  member_hr: 'ADR 0145: personal and payroll details (encrypted) never leave the HR vault, not even in a backup',
  hr_document: 'ADR 0145: HR files never leave the HR vault, not even in a backup',
  office: 'agency structure, not records; members are in team.csv',
  team: 'agency structure, not records; members are in team.csv',
  team_member: 'agency structure, not records; members are in team.csv',
  agent_invite: 'invite tokens (secrets)',
  integration_account: 'connection tokens (secrets)',
  integration_choice: 'a setting: which connected mailbox is active',
  // ADR 0115. shortcut: social messages are not in the CSV yet — the agency's own Page keeps every one of them in
  // Facebook/Instagram; add social.csv when an agency asks for its inbox in the export.
  social_page: 'Page tokens (secrets)',
  social_identity: 'senders to the agency’s Pages; the messages stay in Facebook/Instagram',
  social_message: 'messages to the agency’s Pages; the originals stay in Facebook/Instagram',
  // ADR 0135: the agency's answers sit in the same Facebook/Instagram conversations as the messages above.
  social_reply: 'answers to the agency’s Pages’ senders; they stay in Facebook/Instagram',
  // ADR 0117. shortcut: posts are not in the CSV yet — each one is on the platforms it went to; add social_posts.csv
  // when an agency asks for it.
  social_post: 'social posts; each one is on the platforms it went to',
  social_post_target: 'where each social post went, and the platforms’ ids',
  ad_destination: 'an ad account’s token (secret)',
  ad_event: 'a send log: which lead went to the agency’s ad account',
  phone_account: 'Twilio keys (secrets)',
  missed_call_setting: 'a setting',
  agency_google_place: 'a setting',
  contact_filter: 'saved filters (settings)',
  skill: 'AI internals', agent_skill: 'AI internals', skill_run: 'AI internals', skill_switch: 'AI internals',
  ai_run: 'AI internals', ai_credit_grant: 'billing internals', ai_credit_hold: 'billing internals',
  assistant_conversation: 'AI internals', assistant_turn: 'AI internals', assistant_task: 'AI internals', proposed_action: 'AI internals',
  dashboard: 'AI internals', dashboard_gap_log: 'AI internals', ai_query_ticket: 'AI internals', ai_query_log: 'AI internals',
  search_embedding: 'derived (search index)', document_chunk: 'derived (search index)', media_embedding: 'derived (image index)',
  opportunity: 'derived suggestions, found again from the records',
  workflow: 'automation settings', workflow_event: 'automation internals', workflow_run: 'automation internals',
  automation: 'automation settings', automation_run: 'automation internals',
  listing_import: 'import logs; the listings themselves are in listings.csv', listing_import_row: 'import logs',
  notification: 'the bell', sms_read: 'read receipts', mail_read: 'read receipts', social_read: 'read receipts',
  job: 'platform', export_job: 'platform', export_code: 'platform', platform_view_log: 'platform', platform_action: 'platform', platform_email: 'platform',
  platform_email_recipient: 'platform',
  site_activity: 'listing viewers (ADR 0083: not until the privacy policy covers it)',
  mail_customer_read: "a buyer's", shortlist: "a buyer's", property_watch: "a buyer's", property_watch_event: "a buyer's", inspection_note: "a buyer's",
  automation_event: "a buyer's", guide_message: "a buyer's",
};

/** A timestamp as UTC ISO text, in SQL, so a raw select never depends on how the driver parses dates. */
const isoSql = (col: SQL) => sql`to_char(${col} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
/** A numeric column as the import writes it (`780000`, not `780000.00`); empty when null. */
const num = (v: string | number | null | undefined) => (v == null || v === '' ? '' : String(Number(v)));
/** `2/14 Henry Street, Pakenham` from a raw row's address columns. */
const address = (r: { unit?: string | null; street_number?: string | null; street?: string | null; suburb?: string | null }) =>
  [[r.unit ? `${r.unit}/` : '', [r.street_number, r.street].filter(Boolean).join(' ')].join('').trim(), r.suburb].filter(Boolean).join(', ');

// ── The files ────────────────────────────────────────────────────────────────

type PhotoRow = { id: string; listingId: string; kind: string; storageKey: string; caption: string | null; isMain: boolean; sortOrder: number };
type DocumentRow = { id: string; title: string; kind: string; scope: string; storageKey: string; mimeType: string; sizeBytes: number; isPrivate: boolean; contactId: string | null; listingId: string | null; createdAt: Date };

const ext = (key: string, fallback: string) => /\.([a-z0-9]{1,5})$/i.exec(key)?.[1]?.toLowerCase() ?? fallback;
/** A title as a file name: letters, digits, spaces and dashes; no dot or slash, so never a path. */
const safe = (s: string) => s.replace(/[^\w\- ]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'document';
export const photoPath = (r: Pick<PhotoRow, 'id' | 'listingId' | 'storageKey'>) => `photos/${r.listingId}/${r.id}.${ext(r.storageKey, 'jpg')}`;
export const documentPath = (r: Pick<DocumentRow, 'id' | 'title' | 'storageKey'>) => `documents/${r.id} ${safe(r.title.replace(/\.[a-z0-9]{1,5}$/i, ''))}.${ext(r.storageKey, 'bin')}`;

/** Photos and floorplans of the listings in the member's scope; videos and tours are links, in listings.csv. */
async function photoPage(db: Db, actor: Actor, after: string | null, limit: number, before: Date): Promise<PhotoRow[]> {
  const where: SQL[] = [...listingScopeFilters(actor), inArray(media.kind, ['photo', 'floorplan']), lt(media.createdAt, before), lt(listing.createdAt, before)];
  if (after) where.push(gt(media.id, after));
  return db
    .select({ id: media.id, listingId: media.listingId, kind: media.kind, storageKey: media.storageKey, caption: media.caption, isMain: media.isMain, sortOrder: media.sortOrder })
    .from(media)
    .innerJoin(listing, eq(listing.id, media.listingId))
    .where(and(...where))
    .orderBy(asc(media.id))
    .limit(limit);
}

/** The documents the member may open (`documentScopeFilters`, the one rule every list and download uses). */
async function documentPage(db: Db, actor: Actor, after: string | null, limit: number, before: Date): Promise<DocumentRow[]> {
  const where: SQL[] = [...documentScopeFilters(actor), lt(document.createdAt, before)];
  if (after) where.push(gt(document.id, after));
  return db
    .select({
      id: document.id, title: document.title, kind: document.kind, scope: document.scope, storageKey: document.storageKey, mimeType: document.mimeType,
      sizeBytes: document.sizeBytes, isPrivate: document.isPrivate, contactId: document.contactId, listingId: document.listingId, createdAt: document.createdAt,
    })
    .from(document)
    .where(and(...where))
    .orderBy(asc(document.id))
    .limit(limit);
}

// ── Steps ────────────────────────────────────────────────────────────────────

const PACK_STEP = CSV_STEPS.length;
const PHOTOS_STEP = PACK_STEP + 1;
const DOCUMENTS_STEP = PACK_STEP + 2;
const FINISH_STEP = PACK_STEP + 3;
export const EXPORT_STEPS = FINISH_STEP + 1;

type ExportRow = typeof exportJob.$inferSelect;
const prefix = (r: Pick<ExportRow, 'agencyId' | 'id'>) => `exports/${r.agencyId}/${r.id}`;

/** The backup's format (ADR 0108): `manifest.json`'s `format`. The viewer refuses a format newer than its own. */
export const BACKUP_FORMAT = 1;

/**
 * The one folder every part unpacks into, so extracting them all in one place makes one folder for a cloud drive:
 * `LocalAgentHub-backup-<agency>-<as-of day>`. Letters, digits and dashes only, so never a path.
 */
export const backupRoot = (slug: string, asOf: Date, tz: string) => `LocalAgentHub-backup-${slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'agency'}-${day(asOf, tz)}`;

type Manifest = {
  format: number;
  kind: 'localagenthub-backup';
  as_of: string;
  prepared_at: string;
  agency: { name: string; since: string };
  prepared_for: { name: string | null; email: string | null };
  scope: 'agency' | 'own';
  time_zone: string;
  files: Record<string, number>;
};

const README = (m: Manifest, root: string) =>
  [
    'LocalAgentHub backup',
    '====================',
    '',
    `Agency: ${m.agency.name}`,
    `Prepared for: ${m.prepared_for.name || m.prepared_for.email || 'you'}`,
    `Holds: ${m.scope === 'agency' ? 'everything the whole agency holds' : 'everything you could see in the console'}, from the first record`,
    `(the agency joined ${m.agency.since.slice(0, 10)}) up to ${m.as_of} (UTC), when the backup was asked for.`,
    '',
    'OPEN IT WITHOUT INTERNET',
    '  1. Extract this zip (Windows: right-click, Extract All. Mac: double-click).',
    '  2. Double-click viewer.html in the folder. It opens in your browser and never goes online.',
    '  3. Choose this zip (and the photos zips for pictures), or the extracted folder.',
    '  Read-only: customers and their whole history, listings, leads, deals, the calendar, emails, texts and calls.',
    '',
    'KEEP IT IN GOOGLE DRIVE, ONEDRIVE OR DROPBOX',
    `  Extract every part of this backup into the same place: they make one folder, ${root}.`,
    '  Drag that folder into your cloud drive. Google Sheets and Excel open every file in csv/.',
    '',
    'FILES (rows)',
    ...Object.entries(m.files).map(([f, n]) => `  csv/${f}: ${n}`),
    '',
    'NOTES',
    "  customers.csv and listings.csv use the import's own columns, so either file can be imported again.",
    "  photos.csv and documents.csv name each file's place in the photos and documents folders.",
    "  Times ending in Z are UTC. Listing dates are on the property's own clock; customer dates on the agency's.",
    '  Every file stops at the same moment (above). The files were read one after another, so a record edited',
    '  while this was prepared shows its newer value, and one deleted meanwhile is missing.',
    '  Records deleted before the backup are not in it.',
    '',
    'NOT INCLUDED',
    '  Passwords and connection keys, AI working data, automation settings, platform logs, and what belongs to buyers',
    '  on the public site (their shortlists and saved searches). Who viewed a listing is not included yet.',
    '',
    'KEEP IT SAFE',
    "  This holds your customers' details. Keep it on a computer with disk encryption (BitLocker or FileVault) or in",
    '  a private cloud folder, and delete copies you no longer need.',
    '',
  ].join('\r\n');

/**
 * The moment every file stops at: just after the export was asked for. Exclusive and one millisecond on, because the
 * database keeps microseconds and a JavaScript date only milliseconds: a row made in the same millisecond as the
 * request (every row, inside one test transaction) would otherwise fall out of a backup it belongs to.
 */
export const backupCutoff = (row: { createdAt: Date }) => new Date(row.createdAt.getTime() + 1);

/** The agency's name, its first day, and the backup's folder name (from its slug and the as-of day). */
async function rootOf(db: Db, row: ExportRow, tz: string) {
  const [a] = await db.select({ slug: agency.slug, name: agency.name, createdAt: agency.createdAt }).from(agency).where(eq(agency.id, row.agencyId)).limit(1);
  if (!a) throw new Error('The agency was not found');
  return { root: backupRoot(a.slug, row.createdAt, tz), agency: a };
}

/** One step of one export. Returns the next step and cursor, or null when the export is finished. */
async function runStep(db: Db, row: ExportRow, actor: Actor, deps: ExportDeps): Promise<{ step: number; cursor: string | null } | null> {
  const tz = await agencyTimeZone(db, row.agencyId);
  const all = can(actor, 'contact:read_all', { type: 'contact', agencyId: row.agencyId });
  const objects = [...row.objects];
  const parts = [...row.parts];
  const counts = { ...row.counts };
  const save = (patch: Partial<ExportRow>) =>
    db.update(exportJob).set({ objects, parts, counts, ...patch, updatedAt: deps.now() }).where(and(eq(exportJob.id, row.id), eq(exportJob.step, row.step)));

  if (row.step < PACK_STEP) {
    const s = CSV_STEPS[row.step]!;
    if (!s.may || s.may(actor)) {
      const { headers, page } = s.pages(db, actor, tz, backupCutoff(row));
      const chunks = [BOM + line(headers)];
      let after: string | null = null;
      let n = 0;
      for (;;) {
        const got: Page = await page(after);
        chunks.push(...got.map((r) => r.cells));
        n += got.length;
        if (got.length < EXPORT_PAGE) break;
        after = got[got.length - 1]!.id;
      }
      const key = `${prefix(row)}/csv/${s.file}`;
      await deps.put(key, strToU8(chunks.join('')), 'text/csv; charset=utf-8');
      if (!objects.includes(key)) objects.push(key);
      counts[s.file] = n;
    }
    await save({ step: row.step + 1, status: 'building' });
    return { step: row.step + 1, cursor: null };
  }

  if (row.step === PACK_STEP) {
    const csvKeys = objects.filter((k) => k.includes('/csv/'));
    const { root, agency: a } = await rootOf(db, row, tz);
    const files: Zippable = {};
    for (const k of csvKeys) files[`${root}/csv/${k.slice(k.lastIndexOf('/') + 1)}`] = [await deps.get(k), { level: 6 }];
    const [who] = await db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, row.userId)).limit(1);
    const manifest: Manifest = {
      format: BACKUP_FORMAT,
      kind: 'localagenthub-backup',
      as_of: iso(row.createdAt),
      prepared_at: iso(deps.now()),
      agency: { name: a.name, since: iso(a.createdAt) },
      prepared_for: { name: who?.name ?? null, email: who?.email ?? null },
      scope: all ? 'agency' : 'own',
      time_zone: tz,
      files: Object.fromEntries(Object.entries(counts).filter(([f]) => f.endsWith('.csv'))),
    };
    files[`${root}/README.txt`] = strToU8(README(manifest, root));
    files[`${root}/manifest.json`] = strToU8(`${JSON.stringify(manifest, null, 2)}\n`);
    files[`${root}/viewer.html`] = strToU8(VIEWER_HTML);
    const zip = zipSync(files);
    // shortcut: one backup zip for the CSVs; an agency whose CSVs pass ~40 MB compressed needs it split like the file parts.
    const name = `${root}.zip`;
    const key = `${prefix(row)}/${name}`;
    await deps.put(key, zip, 'application/zip');
    for (const k of csvKeys) await deps.remove(k);
    const kept = objects.filter((k) => !csvKeys.includes(k));
    objects.length = 0;
    objects.push(...kept, key);
    if (!parts.some((p) => p.key === key)) parts.push({ key, name, bytes: zip.length });
    await save({ step: PHOTOS_STEP });
    return { step: PHOTOS_STEP, cursor: null };
  }

  if (row.step === PHOTOS_STEP || row.step === DOCUMENTS_STEP) {
    const photos = row.step === PHOTOS_STEP;
    const { root } = await rootOf(db, row, tz);
    const started = deps.now().getTime();
    const files: Zippable = {};
    let bytes = 0;
    let last = row.cursor;
    let exhausted = false;
    outer: for (;;) {
      const batch: (PhotoRow | DocumentRow)[] = photos ? await photoPage(db, actor, last, FILES_PAGE, backupCutoff(row)) : await documentPage(db, actor, last, FILES_PAGE, backupCutoff(row));
      for (const r of batch) {
        if (bytes > 0 && (bytes >= PART_BYTES || deps.now().getTime() - started > STEP_BUDGET_MS)) break outer;
        try {
          const data = photos ? await deps.photo(r.storageKey) : await deps.get(r.storageKey);
          files[`${root}/${photos ? photoPath(r as PhotoRow) : documentPath(r as DocumentRow)}`] = [data, { level: 0 }];
          bytes += data.length;
        } catch {
          // A file storage no longer has is counted, not fatal: the rest of the export is still theirs.
          counts[photos ? 'photos_missing' : 'documents_missing'] = (counts[photos ? 'photos_missing' : 'documents_missing'] ?? 0) + 1;
        }
        last = r.id;
      }
      if (batch.length < FILES_PAGE) {
        exhausted = true;
        break;
      }
    }
    if (Object.keys(files).length) {
      const kind = photos ? 'photos' : 'documents';
      const name = `${root}-${kind}-${parts.filter((p) => p.name.startsWith(`${root}-${kind}-`)).length + 1}.zip`;
      const key = `${prefix(row)}/${name}`;
      const zip = zipSync(files);
      await deps.put(key, zip, 'application/zip');
      if (!objects.includes(key)) objects.push(key);
      if (!parts.some((p) => p.key === key)) parts.push({ key, name, bytes: zip.length });
      counts[photos ? 'photos' : 'documents'] = (counts[photos ? 'photos' : 'documents'] ?? 0) + Object.keys(files).length;
    }
    const next = exhausted ? { step: row.step + 1, cursor: null } : { step: row.step, cursor: last };
    // The same step again with a new cursor: guarded on the cursor too, so a re-run never adds a part twice.
    await db
      .update(exportJob)
      .set({ objects, parts, counts, step: next.step, cursor: next.cursor, updatedAt: deps.now() })
      .where(and(eq(exportJob.id, row.id), eq(exportJob.step, row.step), row.cursor ? eq(exportJob.cursor, row.cursor) : isNull(exportJob.cursor)));
    return next;
  }

  // Finish: ready for 24 hours; the request's audit row gets its count; a bell and an email to the member.
  const now = deps.now();
  await save({ step: FINISH_STEP + 1, status: 'ready', finishedAt: now, expiresAt: new Date(now.getTime() + EXPORT_KEEP_HOURS * 3_600_000) });
  const rows = Object.entries(counts).filter(([k]) => k.endsWith('.csv')).reduce((a, [, n]) => a + n, 0);
  await db
    .update(auditLog)
    .set({ detail: sql`${auditLog.detail} || ${JSON.stringify({ rows, complete: true })}::jsonb` })
    .where(and(eq(auditLog.refId, row.id), eq(auditLog.action, 'data_exported')));
  const href = exportPageFor(actor);
  const [told] = await db
    .insert(notification)
    .values({ userId: row.userId, agencyId: row.agencyId, kind: 'data_export_ready', title: 'Your data export is ready', body: `Download it within ${EXPORT_KEEP_HOURS} hours.`, href, dedupeKey: `data_export:${row.id}` })
    .onConflictDoNothing()
    .returning({ id: notification.id });
  const n = deps.notice;
  if (told && n) {
    const [to] = await db.select({ email: user.email, name: user.name }).from(user).where(eq(user.id, row.userId)).limit(1);
    if (to) {
      const base = href === '/my-data' ? n.urls.agentUrl : n.urls.agencyUrl;
      // Network after every write; a failed email leaves the bell, and the page, to tell them.
      await n.mailer.transport
        .send(buildDataExportReadyEmail({ to: { email: to.email, ...(to.name ? { name: to.name } : {}) }, from: n.mailer.sender.from, postalAddress: n.mailer.sender.postalAddress, pageUrl: `${base}${href}`, hours: EXPORT_KEEP_HOURS }))
        .catch((e: unknown) => console.error('[export] ready email failed', e instanceof Error ? e.message : e));
    }
  }
  return null;
}

async function failExport(db: Db, row: ExportRow, message: string, deps: ExportDeps): Promise<void> {
  for (const k of row.objects) await deps.remove(k);
  await db.update(exportJob).set({ status: 'failed', error: message.slice(0, 300), objects: [], parts: [], finishedAt: deps.now(), updatedAt: deps.now() }).where(eq(exportJob.id, row.id));
}

/**
 * The bulk lane's `data.export` handler: one step, then the next step's job. The member is loaded again every
 * step, so a member removed or suspended mid-export stops getting rows. On the job's last failed attempt the
 * export is marked failed and its files deleted.
 */
export function exportJobHandler(deps: ExportDeps): JobHandler {
  return async (db: Db, j: JobRow) => {
    const exportId = (j.payload as { exportId?: string }).exportId;
    if (!exportId) return;
    const [row] = await db.select().from(exportJob).where(eq(exportJob.id, exportId)).limit(1);
    if (!row || (row.status !== 'queued' && row.status !== 'building')) return;
    const { actor } = await memberContext(db, row.userId);
    if (actor.agencyId !== row.agencyId || !can(actor, 'data:export', { type: 'agency', agencyId: row.agencyId })) {
      await failExport(db, row, 'You are no longer a member of this agency', deps);
      return;
    }
    try {
      const next = await runStep(db, row, actor, deps);
      if (next) await enqueueJob(db, { kind: EXPORT_JOB_KIND, lane: 'bulk', agencyId: row.agencyId, payload: { exportId }, dedupeKey: `${exportId}:${next.step}:${next.cursor ?? ''}`, maxAttempts: 3 });
    } catch (err) {
      if (j.attempts >= j.maxAttempts) await failExport(db, row, err instanceof Error ? err.message : 'The export failed', deps);
      throw err;
    }
  };
}

// ── What the console calls ───────────────────────────────────────────────────

export type ExportView = Pick<ExportRow, 'id' | 'status' | 'error' | 'createdAt' | 'finishedAt' | 'expiresAt' | 'counts'> & {
  parts: { name: string; bytes: number }[];
  /** 0–100, from the step reached. */
  progress: number;
};

const toView = (r: ExportRow): ExportView => ({
  id: r.id, status: r.status, error: r.error, createdAt: r.createdAt, finishedAt: r.finishedAt, expiresAt: r.expiresAt, counts: r.counts,
  parts: r.parts.map((p) => ({ name: p.name, bytes: p.bytes })),
  progress: r.status === 'ready' ? 100 : Math.min(99, Math.round((r.step / EXPORT_STEPS) * 100)),
});

/**
 * Ask for a full export: one at a time per member, at most 5 a day. The row, its audit entry and the first job in
 * one transaction, so an export is never asked for without being on record, or recorded without being built.
 */
export async function requestFullExport(db: Db, actor: Actor, now = new Date()): Promise<ExportView> {
  const agencyId = actor.agencyId;
  if (!agencyId || !can(actor, 'data:export', { type: 'agency', agencyId })) throw new ExportError('You do not have permission to download this');
  await requireExportWindow(db, actor, now);
  return db.transaction(async (tx) => {
    // One request at a time per member: a second click while the first is being written waits for it.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`export:${actor.userId}`}))`);
    const recent = await tx
      .select()
      .from(exportJob)
      .where(and(eq(exportJob.agencyId, agencyId), eq(exportJob.userId, actor.userId), gte(exportJob.createdAt, new Date(now.getTime() - 86_400_000))))
      .orderBy(desc(exportJob.createdAt));
    const running = recent.find((r) => r.status === 'queued' || r.status === 'building');
    if (running) return toView(running);
    if (recent.length >= EXPORTS_PER_DAY) throw new ExportError(`You can prepare ${EXPORTS_PER_DAY} exports a day. Try again tomorrow.`);
    const [row] = await tx.insert(exportJob).values({ agencyId, userId: actor.userId }).returning();
    const all = can(actor, 'contact:read_all', { type: 'contact', agencyId });
    await recordAudit(tx, { agencyId, actorUserId: actor.userId, action: 'data_exported', refId: row!.id, detail: { dataset: 'all', scope: all ? 'agency' : 'own', filters: [], rows: null, verified: 'email' } });
    await enqueueJob(tx, { kind: EXPORT_JOB_KIND, lane: 'bulk', agencyId, payload: { exportId: row!.id }, dedupeKey: `${row!.id}:0:`, maxAttempts: 3 });
    return toView(row!);
  });
}

/** The member's own exports, newest first. Never anyone else's: an owner's whole-agency file is theirs alone. */
export async function listMyExports(db: DbOrTx, actor: Actor): Promise<ExportView[]> {
  if (!actor.agencyId) return [];
  const rows = await db
    .select()
    .from(exportJob)
    .where(and(eq(exportJob.agencyId, actor.agencyId), eq(exportJob.userId, actor.userId)))
    .orderBy(desc(exportJob.createdAt))
    .limit(10);
  return rows.map(toView);
}

/** A 60-second link to one part, for the member who asked, while it is kept. Network after the read. */
export async function signExportPart(db: DbOrTx, actor: Actor, exportId: string, name: string, now = new Date()): Promise<string> {
  const gone = new ExportError('That download was not found');
  if (!actor.agencyId || !/^[0-9a-f-]{36}$/i.test(exportId) || !can(actor, 'data:export', { type: 'agency', agencyId: actor.agencyId })) throw gone;
  const [row] = await db
    .select()
    .from(exportJob)
    .where(and(eq(exportJob.id, exportId), eq(exportJob.agencyId, actor.agencyId), eq(exportJob.userId, actor.userId)))
    .limit(1);
  const part = row?.parts.find((p) => p.name === name);
  if (!row || row.status !== 'ready' || !row.expiresAt || row.expiresAt <= now || !part) throw gone;
  return signDocumentDownload(part.key, part.name, 60);
}

/** The hourly sweep: exports past their 24 hours lose their files. A file that will not delete is tried next hour. */
export async function expireExports(db: Db, deps: Pick<ExportDeps, 'remove' | 'now'>, limit = 20): Promise<{ expired: number }> {
  const due = await db
    .select()
    .from(exportJob)
    .where(and(eq(exportJob.status, 'ready'), isNotNull(exportJob.expiresAt), lt(exportJob.expiresAt, deps.now())))
    .limit(limit);
  let expired = 0;
  for (const r of due) {
    const left: string[] = [];
    for (const k of r.objects) if (!(await deps.remove(k))) left.push(k);
    await db
      .update(exportJob)
      .set(left.length ? { objects: left, updatedAt: deps.now() } : { status: 'expired', objects: [], parts: [], updatedAt: deps.now() })
      .where(eq(exportJob.id, r.id));
    if (!left.length) expired += 1;
  }
  return { expired };
}

/**
 * ADR 0108: the offline viewer on its own, for a backup the member already has. It holds no data, but it is a
 * member's tool, so it is `data:export`'s like the rest (a platform view or a stranger gets nothing).
 */
export function viewerDownload(actor: Actor): { filename: string; html: string } {
  if (!actor.agencyId || !can(actor, 'data:export', { type: 'agency', agencyId: actor.agencyId })) throw new ExportError('You do not have permission to download this');
  return { filename: 'LocalAgentHub-offline-viewer.html', html: VIEWER_HTML };
}
