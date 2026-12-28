import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';
import { can, isAgencyAdminRole, type Actor, type MembershipRole } from '../permissions';
import { ONLINE_MINUTES } from '../platform/presence';
import type { MemberKind } from '../team/kinds';

/** ADR 0144: one member as the Stitch directory tables show them. Every count is SQL. */
export type RosterRow = {
  userId: string;
  name: string;
  email: string;
  memberKind: MemberKind;
  role: MembershipRole;
  status: string;
  /** "AG-00104" / "ST-00019"; null before migration 0133 numbered them. */
  memberNumber: string | null;
  positionTitle: string | null;
  department: string | null;
  teams: string[];
  photoKey: string | null;
  photoUrl: string | null;
  licenceNumber: string | null;
  /** ISO date-time of the licence expiry, if recorded. */
  licenceExpiry: string | null;
  /** ISO; null = never seen since presence was recorded. */
  lastSeenAt: string | null;
  online: boolean;
  /** Listings they are an agent on that are not sold or withdrawn. */
  activeListings: number;
  /** Leads assigned to them that are not closed. */
  openLeads: number;
  /** Responsibilities (member_task) open or in progress. */
  openTasks: number;
  isAgencyAdmin: boolean;
};

/** AG- for agents, ST- for staff, five digits: the design's member ID. */
export function memberNumberLabel(kind: MemberKind, n: number | null): string | null {
  return n === null ? null : `${kind === 'staff' ? 'ST' : 'AG'}-${String(n).padStart(5, '0')}`;
}

/**
 * The agency's members (removed ones, with removed_at set, are on /team/removed) with their workload. One statement:
 * the counts are correlated subqueries over indexed columns, fine for an agency's tens of members. team:manage.
 */
export async function loadRoster(db: DbOrTx, actor: Actor): Promise<RosterRow[]> {
  if (!actor.agencyId || !can(actor, 'team:manage', { type: 'team', agencyId: actor.agencyId }))
    throw new Error('Forbidden');
  const a = actor.agencyId;
  const rows = await db.execute<{
    user_id: string;
    name: string | null;
    display_name: string | null;
    email: string;
    member_kind: MemberKind;
    role: MembershipRole;
    status: string;
    member_number: number | null;
    position_title: string | null;
    department: string | null;
    teams: string[] | null;
    photo_key: string | null;
    photo_url: string | null;
    licence_number: string | null;
    licence_expiry: string | Date | null;
    last_seen_at: string | Date | null;
    online: boolean;
    active_listings: number;
    open_leads: number;
    open_tasks: number;
  }>(sql`
    select u.id as user_id, u.name, ap.display_name, u.email, m.member_kind, m.role, m.status, m.member_number,
      m.position_title, m.department, ap.photo_key, ap.photo_url, ap.licence_number, ap.licence_expiry, u.last_seen_at,
      coalesce(u.last_seen_at > now() - make_interval(mins => ${ONLINE_MINUTES}), false) as online,
      (select array_agg(t.name order by t.name) from team_member tm join team t on t.id = tm.team_id
         where tm.user_id = m.user_id and t.agency_id = ${a}) as teams,
      (select count(*)::int from listing_agent la join listing l on l.id = la.listing_id
         where la.user_id = m.user_id and l.agency_id = ${a} and l.status not in ('sold', 'withdrawn')) as active_listings,
      (select count(*)::int from lead where lead.agency_id = ${a} and lead.assigned_to = m.user_id and lead.status <> 'closed') as open_leads,
      (select count(*)::int from member_task mt where mt.agency_id = ${a} and mt.assigned_to = m.user_id
         and mt.status in ('open', 'in_progress')) as open_tasks
    from membership m
    join "user" u on u.id = m.user_id
    left join agent_profile ap on ap.user_id = m.user_id
    where m.agency_id = ${a} and m.removed_at is null
    order by coalesce(ap.display_name, u.name, u.email)`);
  return [...rows].map((r) => ({
    userId: r.user_id,
    name: r.display_name || r.name || r.email,
    email: r.email,
    memberKind: r.member_kind,
    role: r.role,
    status: r.status,
    memberNumber: memberNumberLabel(r.member_kind, r.member_number),
    positionTitle: r.position_title,
    department: r.department,
    teams: r.teams ?? [],
    photoKey: r.photo_key,
    photoUrl: r.photo_url,
    licenceNumber: r.licence_number,
    licenceExpiry: r.licence_expiry ? new Date(r.licence_expiry).toISOString() : null,
    lastSeenAt: r.last_seen_at ? new Date(r.last_seen_at).toISOString() : null,
    online: Boolean(r.online),
    activeListings: Number(r.active_listings ?? 0),
    openLeads: Number(r.open_leads ?? 0),
    openTasks: Number(r.open_tasks ?? 0),
    isAgencyAdmin: isAgencyAdminRole(r.role),
  }));
}

/** The figures on the Dashboard, Agents and Staff stat cards, from the roster and the pending invites. Pure. */
export function rosterStats(rows: RosterRow[], pendingInvites: { memberKind: MemberKind }[]) {
  const active = rows.filter((r) => r.status === 'active');
  const agents = active.filter((r) => r.memberKind === 'agent');
  const staff = active.filter((r) => r.memberKind === 'staff');
  const tally = (xs: RosterRow[], key: (r: RosterRow) => string | null) => {
    const m = new Map<string, number>();
    for (const r of xs) {
      const k = key(r);
      if (k) m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()]
      .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
      .map(([label, count]) => ({ label, count }));
  };
  return {
    totalUsers: active.length,
    online: active.filter((r) => r.online).length,
    pending: pendingInvites.length,
    agents: agents.length,
    agentsOnline: agents.filter((r) => r.online).length,
    agentsPending: pendingInvites.filter((i) => i.memberKind === 'agent').length,
    staff: staff.length,
    staffPending: pendingInvites.filter((i) => i.memberKind === 'staff').length,
    agentsByPosition: tally(agents, (r) => r.positionTitle),
    agentsByTeam: tally(agents, (r) => r.teams[0] ?? null),
    staffByDepartment: tally(staff, (r) => r.department),
  };
}
