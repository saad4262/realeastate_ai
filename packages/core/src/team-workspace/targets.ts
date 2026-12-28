import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { TARGET_METRICS } from './member-tabs';

/** ADR 0144: set (or clear) an agent's target for THIS quarter, in the agency's time zone. team:manage. */
export const agentTargetSchema = z
  .object({
    metric: z.enum(TARGET_METRICS),
    /** null clears it. */
    target: z.coerce.number().min(0).max(1_000_000_000).nullable(),
  })
  .strict();

export async function setAgentTarget(
  db: Db,
  actor: Actor,
  userId: string,
  raw: unknown,
): Promise<void> {
  const a = actor.agencyId;
  if (!a || !can(actor, 'team:manage', { type: 'team', agencyId: a }))
    throw new Error('Only an owner or admin can set targets');
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error('Choose an agent');
  const p = agentTargetSchema.safeParse(raw);
  if (!p.success) throw new Error(p.error.issues[0]?.message ?? 'That target is not valid');
  const q = sql`(select date_trunc('quarter', now() at time zone ag.time_zone)::date from agency ag where ag.id = ${a})`;
  if (p.data.target === null) {
    await db.execute(
      sql`delete from agent_target where agency_id = ${a} and user_id = ${userId} and metric = ${p.data.metric} and quarter_start = ${q}`,
    );
    return;
  }
  // Only a member of this agency with an agent profile: the insert selects them, so anyone else inserts nothing.
  const done = await db.execute(sql`
    insert into agent_target (agency_id, user_id, quarter_start, metric, target, set_by)
    select ${a}, m.user_id, ${q}, ${p.data.metric}, ${p.data.target}, ${actor.userId}
    from membership m join agent_profile ap on ap.user_id = m.user_id
    where m.agency_id = ${a} and m.user_id = ${userId} and m.removed_at is null and m.member_kind = 'agent'
    on conflict (agency_id, user_id, quarter_start, metric) do update set target = excluded.target, set_by = excluded.set_by, updated_at = now()
    returning id`);
  if (![...done].length) throw new Error('Targets are for agents in this agency');
}
