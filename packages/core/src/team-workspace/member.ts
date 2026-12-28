import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';
import { can, isAgencyAdminRole, type Actor, type MembershipRole } from '../permissions';
import { ONLINE_MINUTES } from '../platform/presence';
import type { MemberKind } from '../team/kinds';
import { memberNumberLabel } from './roster';

export class MemberNotFound extends Error {
  constructor() {
    super('That person is not in this agency');
  }
}

export type MemberProfile = {
  userId: string;
  kind: MemberKind;
  role: MembershipRole;
  isAgencyAdmin: boolean;
  /** ADR 0145: an admin the owner allowed into the HR vault. */
  hrAccess: boolean;
  status: string;
  memberNumber: string | null;
  name: string;
  email: string;
  phone: string | null;
  photoKey: string | null;
  photoUrl: string | null;
  online: boolean;
  lastSeenAt: string | null;
  joinedAt: string | null;
  job: {
    positionTitle: string | null;
    department: string | null;
    employmentType: string | null;
    reportsTo: { userId: string; name: string } | null;
    officeExtension: string | null;
    workingHours: string | null;
    preferredChannel: string | null;
    mandate: string | null;
    approvalAuthority: string[];
  };
  office: { name: string; address: string | null } | null;
  teams: {
    id: string;
    name: string;
    roleInTeam: string | null;
    memberCount: number;
    leadName: string | null;
  }[];
  profile: {
    exists: boolean;
    firstName: string | null;
    lastName: string | null;
    displayName: string | null;
    bio: string | null;
    licenceNumber: string | null;
    licenceClass: string | null;
    licenceExpiry: string | null;
    reivMembership: string | null;
    cpdPoints: number | null;
    cpdRequired: number | null;
    cpdYear: number | null;
    territorySuburbs: string[];
    territoryRadiusKm: number | null;
    languages: string[];
    specialties: string[];
    commissionTier: string | null;
    commissionSplitAgent: number | null;
    commissionSplitAgency: number | null;
    public: boolean;
  };
  figures: {
    activeListings: number;
    underOffer: number;
    soldLast90: number;
    openLeads: number;
    hotLeads: number;
    contacts: number;
    openTasks: number;
    /** Sold price of their listings sold this quarter (agency time zone). SQL, never a model. */
    quarterVolume: number;
  };
  security: { mfaEnabled: boolean; sessions: number; lastSignInAt: string | null };
  directReports: { userId: string; name: string; positionTitle: string | null; online: boolean }[];
};

const n = (v: unknown) => Number(v ?? 0);
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

/**
 * ADR 0144: one member as their workspace header, Details and Overview show them. One statement (subqueries for the
 * figures, teams and direct reports). team:manage; a person outside the actor's agency is "not found".
 */
export async function loadMember(db: DbOrTx, actor: Actor, userId: string): Promise<MemberProfile> {
  if (!actor.agencyId || !can(actor, 'team:manage', { type: 'team', agencyId: actor.agencyId }))
    throw new Error('Forbidden');
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new MemberNotFound();
  const a = actor.agencyId;
  const [r] = await db.execute<Record<string, unknown>>(sql`
    select u.id as user_id, m.member_kind, m.role, m.status, m.hr_access, m.member_number, u.name, u.email, u.phone, u.last_seen_at, m.joined_at,
      coalesce(u.last_seen_at > now() - make_interval(mins => ${ONLINE_MINUTES}), false) as online,
      m.position_title, m.department, m.employment_type, m.office_extension, m.working_hours, m.preferred_channel, m.mandate,
      m.approval_authority, m.reports_to, coalesce(rap.display_name, ru.name) as reports_to_name,
      o.name as office_name, o.address as office_address,
      ap.id as profile_id, ap.first_name, ap.last_name, ap.display_name, ap.bio, ap.photo_key, ap.photo_url, ap.licence_number,
      ap.licence_class, ap.licence_expiry, ap.reiv_membership, ap.cpd_points, ap.cpd_required, ap.cpd_year, ap.territory_suburbs,
      ap.territory_radius_km, ap.languages, ap.specialties, ap.commission_tier, ap.commission_split_agent,
      ap.commission_split_agency, ap.public,
      (select count(*)::int from listing_agent la join listing l on l.id = la.listing_id
         where la.user_id = m.user_id and l.agency_id = ${a} and l.status not in ('sold', 'withdrawn')) as active_listings,
      (select count(*)::int from listing_agent la join listing l on l.id = la.listing_id
         where la.user_id = m.user_id and l.agency_id = ${a} and l.status = 'under_offer') as under_offer,
      (select count(*)::int from listing_agent la join listing l on l.id = la.listing_id
         where la.user_id = m.user_id and l.agency_id = ${a} and l.status = 'sold' and l.sold_date > now() - interval '90 days') as sold_last_90,
      (select count(*)::int from lead where lead.agency_id = ${a} and lead.assigned_to = m.user_id and lead.status <> 'closed') as open_leads,
      (select count(*)::int from lead where lead.agency_id = ${a} and lead.assigned_to = m.user_id and lead.status <> 'closed'
         and (lead.kind = 'offer' or lead.status = 'qualified')) as hot_leads,
      (select count(*)::int from contact c where c.agency_id = ${a} and c.assigned_to = m.user_id) as contacts,
      (select count(*)::int from member_task mt where mt.agency_id = ${a} and mt.assigned_to = m.user_id
         and mt.status in ('open', 'in_progress')) as open_tasks,
      (select coalesce(sum(l.sold_price), 0) from listing_agent la join listing l on l.id = la.listing_id
         where la.user_id = m.user_id and l.agency_id = ${a} and l.status = 'sold'
           and (l.sold_date at time zone ag.time_zone) >= date_trunc('quarter', now() at time zone ag.time_zone)) as quarter_volume,
      exists (select 1 from auth.mfa_factors f where f.user_id = m.user_id and f.status = 'verified') as mfa_enabled,
      (select count(*)::int from auth.sessions s where s.user_id = m.user_id and (s.not_after is null or s.not_after > now())) as sessions,
      (select max(coalesce(s.refreshed_at, s.updated_at, s.created_at)) from auth.sessions s where s.user_id = m.user_id) as last_sign_in_at,
      (select coalesce(json_agg(json_build_object('id', t.id, 'name', t.name, 'roleInTeam', tm.role_in_team,
           'memberCount', (select count(*) from team_member x where x.team_id = t.id),
           'leadName', (select coalesce(lap.display_name, lu.name) from team_member lt join "user" lu on lu.id = lt.user_id
                          left join agent_profile lap on lap.user_id = lt.user_id where lt.team_id = t.id and lt.role_in_team = 'lead' limit 1))
         order by t.name), '[]'::json)
         from team_member tm join team t on t.id = tm.team_id where tm.user_id = m.user_id and t.agency_id = ${a}) as teams,
      (select coalesce(json_agg(json_build_object('userId', d.user_id, 'name', coalesce(dap.display_name, du.name, du.email),
           'positionTitle', d.position_title,
           'online', coalesce(du.last_seen_at > now() - make_interval(mins => ${ONLINE_MINUTES}), false)) order by du.name), '[]'::json)
         from membership d join "user" du on du.id = d.user_id left join agent_profile dap on dap.user_id = d.user_id
         where d.agency_id = ${a} and d.reports_to = m.user_id and d.removed_at is null) as direct_reports
    from membership m
    join agency ag on ag.id = m.agency_id
    join "user" u on u.id = m.user_id
    left join agent_profile ap on ap.user_id = m.user_id
    left join office o on o.id = m.office_id
    left join "user" ru on ru.id = m.reports_to
    left join agent_profile rap on rap.user_id = m.reports_to
    where m.agency_id = ${a} and m.user_id = ${userId} and m.removed_at is null`);
  if (!r) throw new MemberNotFound();
  const kind = r.member_kind as MemberKind;
  const role = r.role as MembershipRole;
  return {
    userId: r.user_id as string,
    kind,
    role,
    isAgencyAdmin: isAgencyAdminRole(role),
    hrAccess: Boolean(r.hr_access),
    status: r.status as string,
    memberNumber: memberNumberLabel(kind, r.member_number === null ? null : n(r.member_number)),
    name: (r.display_name as string) || (r.name as string) || (r.email as string),
    email: r.email as string,
    phone: (r.phone as string) ?? null,
    photoKey: (r.photo_key as string) ?? null,
    photoUrl: (r.photo_url as string) ?? null,
    online: Boolean(r.online),
    lastSeenAt: iso(r.last_seen_at),
    joinedAt: iso(r.joined_at),
    job: {
      positionTitle: (r.position_title as string) ?? null,
      department: (r.department as string) ?? null,
      employmentType: (r.employment_type as string) ?? null,
      reportsTo: r.reports_to
        ? { userId: r.reports_to as string, name: (r.reports_to_name as string) ?? '' }
        : null,
      officeExtension: (r.office_extension as string) ?? null,
      workingHours: (r.working_hours as string) ?? null,
      preferredChannel: (r.preferred_channel as string) ?? null,
      mandate: (r.mandate as string) ?? null,
      approvalAuthority: (r.approval_authority as string[]) ?? [],
    },
    office: r.office_name
      ? { name: r.office_name as string, address: (r.office_address as string) ?? null }
      : null,
    teams: ((r.teams as MemberProfile['teams']) ?? []).map((t) => ({
      ...t,
      memberCount: n(t.memberCount),
    })),
    profile: {
      exists: Boolean(r.profile_id),
      firstName: (r.first_name as string) ?? null,
      lastName: (r.last_name as string) ?? null,
      displayName: (r.display_name as string) ?? null,
      bio: (r.bio as string) ?? null,
      licenceNumber: (r.licence_number as string) ?? null,
      licenceClass: (r.licence_class as string) ?? null,
      licenceExpiry: iso(r.licence_expiry),
      reivMembership: (r.reiv_membership as string) ?? null,
      cpdPoints: r.cpd_points === null || r.cpd_points === undefined ? null : n(r.cpd_points),
      cpdRequired:
        r.cpd_required === null || r.cpd_required === undefined ? null : n(r.cpd_required),
      cpdYear: r.cpd_year === null || r.cpd_year === undefined ? null : n(r.cpd_year),
      territorySuburbs: (r.territory_suburbs as string[]) ?? [],
      territoryRadiusKm:
        r.territory_radius_km === null || r.territory_radius_km === undefined
          ? null
          : n(r.territory_radius_km),
      languages: (r.languages as string[]) ?? [],
      specialties: (r.specialties as string[]) ?? [],
      commissionTier: (r.commission_tier as string) ?? null,
      commissionSplitAgent:
        r.commission_split_agent === null || r.commission_split_agent === undefined
          ? null
          : n(r.commission_split_agent),
      commissionSplitAgency:
        r.commission_split_agency === null || r.commission_split_agency === undefined
          ? null
          : n(r.commission_split_agency),
      public: Boolean(r.public),
    },
    figures: {
      activeListings: n(r.active_listings),
      underOffer: n(r.under_offer),
      soldLast90: n(r.sold_last_90),
      openLeads: n(r.open_leads),
      hotLeads: n(r.hot_leads),
      contacts: n(r.contacts),
      openTasks: n(r.open_tasks),
      quarterVolume: n(r.quarter_volume),
    },
    security: {
      mfaEnabled: Boolean(r.mfa_enabled),
      sessions: n(r.sessions),
      lastSignInAt: iso(r.last_sign_in_at),
    },
    directReports: ((r.direct_reports as MemberProfile['directReports']) ?? []).map((d) => ({
      ...d,
      online: Boolean(d.online),
    })),
  };
}
