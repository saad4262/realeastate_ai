import { sql } from 'drizzle-orm';
import { lead, type Db, type DbOrTx } from '@repo/db';
import { upsertProperty } from '../listings/property-resolver';
import { SUSPENDED_AGENCY_IDS } from '../platform/access';
import { atomically, emitWorkflowEvent } from '../workflows/events';
import { agentLeadInputSchema, type AgentLeadInput } from './lead-schema';

export class AgentLeadError extends Error {
  readonly field?: keyof AgentLeadInput;
  constructor(message: string, field?: keyof AgentLeadInput) {
    super(message);
    this.name = 'AgentLeadError';
    this.field = field;
  }
}

/** Whom the card's button sends to: an agent (their agency's inbox, assigned to them) or an agency. */
export type AgentLeadTarget = { agentUserId: string } | { agencyId: string };

/**
 * The agency that receives a lead for this target, and the agent it is assigned to; null when the target is not one
 * the public can see. The same rule the Find agents directory shows people by: an agent who is an active, not-removed
 * member of a not-suspended agency and is on a listing there that is public now or sold in the last 12 months; an
 * agency that is not suspended and has such a listing. One statement.
 */
export async function resolvePublicTarget(db: DbOrTx, target: AgentLeadTarget): Promise<{ agencyId: string; assignedTo: string | null } | null> {
  const visible = sql`(l.status in ('live', 'under_offer') or (l.status = 'sold' and l.sold_date > now() - interval '12 months'))
    and l.agency_id not in ${SUSPENDED_AGENCY_IDS}`;
  if ('agentUserId' in target) {
    if (!/^[0-9a-f-]{36}$/i.test(target.agentUserId)) return null;
    const rows = (await db.execute(sql`
      select l.agency_id from listing_agent la
      join listing l on l.id = la.listing_id
      join membership m on m.user_id = la.user_id and m.agency_id = l.agency_id and m.status = 'active' and m.removed_at is null
      where la.user_id = ${target.agentUserId} and ${visible}
      order by coalesce(l.sold_date, l.published_at) desc nulls last, l.id
      limit 1`)) as unknown as { agency_id: string }[];
    return rows[0] ? { agencyId: rows[0].agency_id, assignedTo: target.agentUserId } : null;
  }
  if (!/^[0-9a-f-]{36}$/i.test(target.agencyId)) return null;
  const rows = (await db.execute(sql`
    select l.agency_id from listing l where l.agency_id = ${target.agencyId} and ${visible} limit 1`)) as unknown as { agency_id: string }[];
  return rows[0] ? { agencyId: rows[0].agency_id, assignedTo: null } : null;
}

/**
 * Record an enquiry or an appraisal request from a Find agents card (DETAIL-PAGES-PLAN step 5).
 *
 * Like createEnquiry, there is no actor to ask can() about: the browser chooses only which card it pressed, and the
 * agency is resolved from that on the server. The visitor's address becomes (or finds) a property with no pin: no
 * network call, and a visitor's form never moves an agency's pin. The lead and its workflow event commit together.
 */
export async function createAgentLead(
  db: Db,
  target: AgentLeadTarget,
  input: unknown,
  who: { userId: string | null; visitorId?: string | null } = { userId: null },
): Promise<{ leadId: string; agencyId: string }> {
  const parsed = agentLeadInputSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new AgentLeadError(first?.message ?? 'Check the highlighted fields', first?.path[0] as keyof AgentLeadInput | undefined);
  }
  const resolved = await resolvePublicTarget(db, target);
  if (!resolved) throw new AgentLeadError('That agent or agency is not taking enquiries here');

  const d = parsed.data;
  const visitorId = !who.userId && who.visitorId && /^[0-9a-f-]{36}$/i.test(who.visitorId) ? who.visitorId : null;
  const made = await atomically(db, async (tx) => {
    const propertyId = await upsertProperty(
      tx,
      { unit: d.unit || undefined, streetNumber: d.streetNumber, street: d.street, suburb: d.suburb, state: d.state, postcode: d.postcode },
      null,
    );
    const [row] = await tx
      .insert(lead)
      .values({
        propertyId,
        listingId: null,
        agencyId: resolved.agencyId,
        name: d.name,
        email: d.email,
        phone: d.phone ?? null,
        message: d.message,
        userId: who.userId,
        visitorId: visitorId ? sql`(select sv.id from site_visitor sv where sv.id = ${visitorId}::uuid)` : null,
        // The server's, never the form's: which kind is the one thing the button says.
        kind: d.kind,
        status: 'new',
        assignedTo: resolved.assignedTo,
      })
      .returning({ id: lead.id, contactId: lead.contactId });
    if (row) {
      await emitWorkflowEvent(tx, { agencyId: resolved.agencyId, kind: 'lead.created', leadId: row.id, contactId: row.contactId, listingId: null, actor: null, data: { source: 'website' } });
    }
    return row;
  });
  if (!made) throw new AgentLeadError('Could not send that just now');
  return { leadId: made.id, agencyId: resolved.agencyId };
}
