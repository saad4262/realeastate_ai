import { z } from 'zod';
import { and, asc, eq } from 'drizzle-orm';
import { agency, office, type Db, type DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';
import { slugifyAgency } from './register-schema';

/**
 * ADR 0129: the agency's address, as shown on its listings' agency card. It is the address of the agency's first
 * office (the one registration made); a listing tied to another office shows that office's instead.
 */

export class AgencyProfileError extends Error {
  constructor(public readonly code: 'forbidden' | 'invalid', message: string) {
    super(message);
  }
}

/** Blank clears it. */
export const agencyAddressSchema = z
  .string()
  .trim()
  .max(200, 'Keep the address under 200 characters')
  .transform((s) => (s ? s.replace(/\s+/g, ' ') : null));

function mayEdit(actor: Actor): actor is Actor & { agencyId: string } {
  return Boolean(actor.agencyId) && can(actor, 'agency:profile', { type: 'agency', agencyId: actor.agencyId });
}

const firstOffice = (db: DbOrTx, agencyId: string) =>
  db.select({ id: office.id, address: office.address }).from(office).where(eq(office.agencyId, agencyId)).orderBy(asc(office.createdAt), asc(office.id)).limit(1);

/** The address and whether this actor may change it. Any member may read it; it is public on every listing. */
export async function agencyProfile(db: DbOrTx, actor: Actor): Promise<{ address: string | null; mayEdit: boolean }> {
  if (!actor.agencyId) return { address: null, mayEdit: false };
  const [row] = await firstOffice(db, actor.agencyId);
  return { address: row?.address ?? null, mayEdit: mayEdit(actor) };
}

/** Owner or admin. Updates the first office, or makes one named after the agency when it has none. */
export async function setAgencyAddress(db: Db, actor: Actor, raw: unknown): Promise<string | null> {
  if (!mayEdit(actor)) throw new AgencyProfileError('forbidden', 'Only an owner or admin can change the agency’s address');
  const parsed = agencyAddressSchema.safeParse(raw ?? '');
  if (!parsed.success) throw new AgencyProfileError('invalid', parsed.error.issues[0]?.message ?? 'Check the address');
  const address = parsed.data;
  const agencyId = actor.agencyId;
  return db.transaction(async (tx) => {
    const [row] = await firstOffice(tx, agencyId);
    if (row) {
      await tx.update(office).set({ address, updatedAt: new Date() }).where(and(eq(office.id, row.id), eq(office.agencyId, agencyId)));
    } else {
      const [ag] = await tx.select({ name: agency.name }).from(agency).where(eq(agency.id, agencyId)).limit(1);
      if (!ag) throw new AgencyProfileError('forbidden', 'Agency not found');
      await tx.insert(office).values({ agencyId, name: ag.name, slug: slugifyAgency(ag.name), address });
    }
    return address;
  });
}
