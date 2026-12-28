import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';
import { auditSentence, listAuditLog } from '../audit';
import { isPaidPlan, planNumbers } from '../billing/plans';
import { can, type Actor } from '../permissions';

export type AgencySettingsSummary = {
  name: string;
  abn: string | null;
  status: string;
  plan: string | null;
  billingStatus: string | null;
  trialEndsAt: string | null;
  currentPeriodEnd: string | null;
  timeZone: string;
  seatsUsed: number;
  /** null = the plan has no seat limit. */
  seatLimit: number | null;
  members: number;
  mfaMembers: number;
  sendsPaused: boolean;
  office: { name: string; address: string | null } | null;
  audit: { at: string; who: string | null; text: string }[];
};

/** ADR 0144: the Agency Settings tab — a summary of what the settings pages hold. Two statements, run together. team:manage. */
export async function loadAgencySettingsSummary(
  db: DbOrTx,
  actor: Actor,
): Promise<AgencySettingsSummary> {
  const a = actor.agencyId;
  if (!a || !can(actor, 'team:manage', { type: 'team', agencyId: a })) throw new Error('Forbidden');
  const [[r], audit] = await Promise.all([
    db.execute<Record<string, unknown>>(sql`
      select ag.name, ag.abn, ag.status, ag.plan, ag.billing_status, ag.trial_ends_at, ag.current_period_end, ag.time_zone,
        ag.sends_paused_at is not null as sends_paused,
        (select count(*)::int from membership m where m.agency_id = ag.id and m.status = 'active' and m.removed_at is null) as members,
        (select count(distinct m.user_id)::int from membership m join auth.mfa_factors fa on fa.user_id = m.user_id and fa.status = 'verified'
           where m.agency_id = ag.id and m.status = 'active' and m.removed_at is null) as mfa_members,
        (select json_build_object('name', o.name, 'address', o.address) from office o where o.agency_id = ag.id order by o.created_at limit 1) as office
      from agency ag where ag.id = ${a}`),
    listAuditLog(db, actor, { limit: 6 }),
  ]);
  const plan = (r?.plan as string) ?? null;
  const members = Number(r?.members ?? 0);
  return {
    name: (r?.name as string) ?? '',
    abn: (r?.abn as string) ?? null,
    status: (r?.status as string) ?? 'active',
    plan,
    billingStatus: (r?.billing_status as string) ?? null,
    trialEndsAt: r?.trial_ends_at ? new Date(r.trial_ends_at as string).toISOString() : null,
    currentPeriodEnd: r?.current_period_end
      ? new Date(r.current_period_end as string).toISOString()
      : null,
    timeZone: (r?.time_zone as string) ?? 'Australia/Sydney',
    seatsUsed: members,
    seatLimit: isPaidPlan(plan) ? planNumbers(plan).seats : null,
    members,
    mfaMembers: Number(r?.mfa_members ?? 0),
    sendsPaused: Boolean(r?.sends_paused),
    office: (r?.office as { name: string; address: string | null }) ?? null,
    audit: audit.map((x) => ({
      at: new Date(x.createdAt).toISOString(),
      who: x.actorName,
      text: auditSentence(x),
    })),
  };
}
