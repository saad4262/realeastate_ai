import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';

export type OrgOffice = { id: string; name: string; address: string | null; phone: string | null };
export type OrgTeam = {
  id: string;
  name: string;
  memberCount: number;
  leadUserId: string | null;
  leadName: string | null;
  memberIds: string[];
};

/** "Team lead" is a team_member row whose role_in_team is this (ADR 0144). */
export const TEAM_LEAD = 'lead';

/**
 * ADR 0144: the agency's offices and teams (Teams & Office, the tab chip, the Dashboard tile). Two statements, run
 * together. team:manage.
 */
export async function loadOrg(
  db: DbOrTx,
  actor: Actor,
): Promise<{ offices: OrgOffice[]; teams: OrgTeam[] }> {
  if (!actor.agencyId || !can(actor, 'team:manage', { type: 'team', agencyId: actor.agencyId }))
    throw new Error('Forbidden');
  const a = actor.agencyId;
  const [offices, teams] = await Promise.all([
    db.execute<{ id: string; name: string; address: string | null; phone: string | null }>(
      sql`select id, name, address, phone from office where agency_id = ${a} order by created_at, name`,
    ),
    db.execute<{
      id: string;
      name: string;
      member_ids: string[] | null;
      lead_user_id: string | null;
      lead_name: string | null;
    }>(sql`
      select t.id, t.name,
        (select array_agg(tm.user_id) from team_member tm join membership m on m.user_id = tm.user_id and m.agency_id = ${a}
           where tm.team_id = t.id and m.removed_at is null) as member_ids,
        lead.user_id as lead_user_id, coalesce(ap.display_name, u.name) as lead_name
      from team t
      left join lateral (select tm.user_id from team_member tm where tm.team_id = t.id and tm.role_in_team = ${TEAM_LEAD} limit 1) lead on true
      left join "user" u on u.id = lead.user_id
      left join agent_profile ap on ap.user_id = lead.user_id
      where t.agency_id = ${a}
      order by t.name`),
  ]);
  return {
    offices: [...offices].map((o) => ({
      id: o.id,
      name: o.name,
      address: o.address,
      phone: o.phone,
    })),
    teams: [...teams].map((t) => ({
      id: t.id,
      name: t.name,
      memberIds: t.member_ids ?? [],
      memberCount: (t.member_ids ?? []).length,
      leadUserId: t.lead_user_id,
      leadName: t.lead_name,
    })),
  };
}
