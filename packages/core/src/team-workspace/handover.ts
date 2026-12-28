import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { activity, contact, lead, listingAgent, membership, type Db, type DbOrTx } from '@repo/db';
import { recordAudit } from '../audit';
import { can, isAgencyAdminRole, type Actor, type MembershipRole } from '../permissions';

/**
 * ADR 0144, "Handover Records": give an agent's work to another agent while both stay in the agency (cover for
 * leave, a change of patch). Contacts assigned to them, their open leads, and their place on listings move in one
 * transaction. A private offer goes only to an owner or admin receiver (the lead rules), so to an agent it stays.
 * Appointments do not move here: they carry calendar and Zoom bookings — Remove from the agency handles those.
 */
export class HandoverError extends Error {
  constructor(
    readonly code: 'forbidden' | 'invalid',
    message: string,
  ) {
    super(message);
  }
}

export const handoverSchema = z
  .object({
    to: z.string().uuid('Choose who receives the work'),
    contacts: z.boolean(),
    leads: z.boolean(),
    listings: z.boolean(),
  })
  .strict()
  .refine((v) => v.contacts || v.leads || v.listings, 'Choose at least one kind of work');

export type HandoverPreview = { contacts: number; leads: number; offers: number; listings: number };
export type HandoverReport = {
  contacts: number;
  leads: number;
  offersKept: number;
  listings: number;
  listingIds: string[];
};

const WRITE: ReadonlySet<string> = new Set([
  'owner',
  'admin',
  'agent',
  'property_manager',
  'assistant',
]);

function gate(actor: Actor): string {
  const a = actor.agencyId;
  if (!a || !can(actor, 'team:manage', { type: 'team', agencyId: a }))
    throw new HandoverError('forbidden', 'Only an owner or admin can hand work over');
  return a;
}

/** What they hold now. One statement. */
export async function handoverPreview(
  db: DbOrTx,
  actor: Actor,
  fromUserId: string,
): Promise<HandoverPreview> {
  const a = gate(actor);
  const [r] = await db.execute<Record<string, number>>(sql`
    select (select count(*)::int from contact where agency_id = ${a} and assigned_to = ${fromUserId}) as contacts,
      (select count(*)::int from lead where agency_id = ${a} and assigned_to = ${fromUserId} and status <> 'closed' and kind <> 'offer') as leads,
      (select count(*)::int from lead where agency_id = ${a} and assigned_to = ${fromUserId} and status <> 'closed' and kind = 'offer') as offers,
      (select count(*)::int from listing_agent la join listing l on l.id = la.listing_id where la.user_id = ${fromUserId} and l.agency_id = ${a}
         and l.status not in ('sold', 'withdrawn')) as listings`);
  return {
    contacts: Number(r?.contacts ?? 0),
    leads: Number(r?.leads ?? 0),
    offers: Number(r?.offers ?? 0),
    listings: Number(r?.listings ?? 0),
  };
}

export async function handoverWork(
  db: Db,
  actor: Actor,
  fromUserId: string,
  raw: unknown,
): Promise<HandoverReport> {
  const a = gate(actor);
  const p = handoverSchema.safeParse(raw);
  if (!p.success)
    throw new HandoverError(
      'invalid',
      p.error.issues[0]?.message ?? 'Choose who receives the work',
    );
  const { to } = p.data;
  if (to === fromUserId)
    throw new HandoverError('invalid', 'Choose someone else to receive the work');
  const people = await db
    .select({
      userId: membership.userId,
      role: membership.role,
      kind: membership.memberKind,
      status: membership.status,
    })
    .from(membership)
    .where(
      and(
        eq(membership.agencyId, a),
        inArray(membership.userId, [fromUserId, to]),
        isNull(membership.removedAt),
      ),
    );
  const from = people.find((x) => x.userId === fromUserId);
  const receiver = people.find((x) => x.userId === to);
  if (!from) throw new HandoverError('invalid', 'That person is not in this agency');
  // ADR 0140: never staff, and never someone who may not write.
  if (
    !receiver ||
    receiver.status !== 'active' ||
    receiver.kind === 'staff' ||
    !WRITE.has(receiver.role)
  ) {
    throw new HandoverError('invalid', 'That person cannot receive work in this agency');
  }
  const receiverIsAdmin = isAgencyAdminRole(receiver.role as MembershipRole);
  const now = new Date();

  return db.transaction(async (tx) => {
    const report: HandoverReport = {
      contacts: 0,
      leads: 0,
      offersKept: 0,
      listings: 0,
      listingIds: [],
    };
    if (p.data.contacts) {
      const moved = await tx
        .update(contact)
        .set({ assignedTo: to, updatedAt: sql`now()` })
        .where(and(eq(contact.agencyId, a), eq(contact.assignedTo, fromUserId)))
        .returning({ id: contact.id });
      if (moved.length) {
        await tx
          .insert(activity)
          .values(
            moved.map((c) => ({
              agencyId: a,
              contactId: c.id,
              kind: 'contact_assigned',
              actorId: actor.userId,
              payload: { from: fromUserId, to, handover: true },
              occurredAt: now,
            })),
          );
      }
      report.contacts = moved.length;
    }
    if (p.data.leads) {
      const moved = await tx
        .update(lead)
        .set({ assignedTo: to, updatedAt: sql`now()` })
        .where(
          and(
            eq(lead.agencyId, a),
            eq(lead.assignedTo, fromUserId),
            ne(lead.status, 'closed'),
            receiverIsAdmin ? sql`true` : ne(lead.kind, 'offer'),
          ),
        )
        .returning({ id: lead.id });
      report.leads = moved.length;
      if (!receiverIsAdmin) {
        const [o] = await tx.execute<{ n: number }>(
          sql`select count(*)::int as n from lead where agency_id = ${a} and assigned_to = ${fromUserId} and status <> 'closed' and kind = 'offer'`,
        );
        report.offersKept = Number(o?.n ?? 0);
      }
    }
    if (p.data.listings) {
      // Their place on each live listing: the receiver takes it (same role), unless already on it — then theirs goes.
      const rows = await tx.execute<{ listing_id: string }>(sql`
        select la.listing_id from listing_agent la join listing l on l.id = la.listing_id
        where la.user_id = ${fromUserId} and l.agency_id = ${a} and l.status not in ('sold', 'withdrawn')`);
      const ids = [...rows].map((r) => r.listing_id);
      if (ids.length) {
        // The public ad shows the snapshot, so it becomes the receiver's (as listing-agents.ts writes it).
        await tx.execute(sql`
          update listing_agent la set user_id = ${to}, snapshot_name = r.name, snapshot_phone = r.phone, snapshot_email = r.email
          from (select coalesce(ap.display_name, u.name, u.email) as name, coalesce(u.phone, '') as phone, u.email
                from "user" u left join agent_profile ap on ap.user_id = u.id where u.id = ${to}) r
          where la.user_id = ${fromUserId} and la.listing_id in (${sql.join(
            ids.map((x) => sql`${x}`),
            sql`, `,
          )})
            and not exists (select 1 from listing_agent o where o.listing_id = la.listing_id and o.user_id = ${to})`);
        await tx
          .delete(listingAgent)
          .where(and(eq(listingAgent.userId, fromUserId), inArray(listingAgent.listingId, ids)));
      }
      report.listings = ids.length;
      report.listingIds = ids;
    }
    await recordAudit(tx, {
      agencyId: a,
      actorUserId: actor.userId,
      action: 'work_handed_over',
      subjectUserId: fromUserId,
      detail: {
        to,
        contacts: report.contacts,
        leads: report.leads,
        offersKept: report.offersKept,
        listings: report.listings,
      },
    });
    return report;
  });
}
