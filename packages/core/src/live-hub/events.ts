import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { HUB_AGENTS, isHubAgentKey, type HubAgentKey } from './agents';

/**
 * Every piece of automatic work in a window of days, as one shape (ADR 0130): Your AI Workforce counts today's,
 * the Scheduled timeline lists a day, a week or a month of it. One statement over the rows the platform already
 * writes; `what` is a stored name (a card's title, a workflow's, an automation's, a skill's) or fixed words.
 */

export type HubEventState = 'done' | 'running' | 'wait' | 'todo' | 'bad' | 'cancelled';
export type HubEventSource = 'card' | 'workflow' | 'automation' | 'automation_next' | 'skill' | 'skill_next' | 'phone' | 'opportunity' | 'lead' | 'social' | 'batch';

export type HubEvent = {
  /** `source:id`, unique across the window. */
  key: string;
  source: HubEventSource;
  id: string;
  agent: HubAgentKey;
  state: HubEventState;
  at: Date;
  what: string;
  note: string | null;
  /** The person it is for, when the viewer sees the agency's. */
  owner: string | null;
  mine: boolean;
};

export type HubView = { agencyId: string; mineOnly: boolean };

/** Null: this person may not see automatic work. Your own, or the agency's for owners and admins (ADR 0091). */
export function hubViewOf(actor: Actor): HubView | null {
  if (!actor.agencyId || !can(actor, 'automation_status:read', { type: 'automation_status', agencyId: actor.agencyId })) return null;
  return { agencyId: actor.agencyId, mineOnly: !can(actor, 'automation_status:read_all', { type: 'automation_status', agencyId: actor.agencyId }) };
}

/** `case <col> when 'tool' then 'agent' … end` from the six agents' tool lists. */
function agentOfToolSql(column: SQL): SQL {
  const whens = HUB_AGENTS.flatMap((a) => a.tools.map((t) => sql`when ${t} then ${a.key}`));
  return sql`case ${column} ${sql.join(whens, sql` `)} else null end`;
}

/** An automation runs under a platform skill; its agent is the one that owns that skill, else Scheduling. */
function agentOfSkillSql(column: SQL): SQL {
  const whens = HUB_AGENTS.flatMap((a) => a.skills.map((s) => sql`when ${s} then ${a.key}`));
  return sql`coalesce(case ${column} ${sql.join(whens, sql` `)} else null end, 'scheduling')`;
}

/** A window: `days` days from local midnight of `date` (YYYY-MM-DD) in the agency's clock; null date = today. */
export type HubWindow = { date: string | null; days: number };

function eventsSql(view: HubView, me: string, w: HubWindow): SQL {
  const { agencyId, mineOnly } = view;
  const mine = (column: SQL) => (mineOnly ? sql`and ${column} = ${me}::uuid` : sql``);
  const date = w.date && /^\d{4}-\d{2}-\d{2}$/.test(w.date) ? w.date : null;
  const days = Math.min(Math.max(Math.trunc(w.days), 1), 42);
  return sql`
    with tz as (
      select coalesce(nullif(a.time_zone, ''), 'Australia/Sydney') as tz from agency a where a.id = ${agencyId}::uuid
    ), win as (
      select tz.tz,
        (coalesce(${date}::date, (now() at time zone tz.tz)::date)::timestamp at time zone tz.tz) as start,
        ((coalesce(${date}::date, (now() at time zone tz.tz)::date) + ${days}::int)::timestamp at time zone tz.tz) as stop
      from tz
    ), ev as (
      select 'card' as source, p.id, p.user_id as owner_id, ${agentOfToolSql(sql`p.tool`)} as agent,
        case when p.status = 'done' then 'done'
             when p.status = 'failed' then 'bad'
             when p.status in ('rejected', 'cancelled', 'expired') then 'cancelled'
             when p.status = 'proposed' and p.expires_at <= now() then 'cancelled'
             when p.status = 'proposed' then 'wait'
             when p.status in ('running', 'approved') then 'running'
             else 'todo' end as state,
        (case when p.status = 'scheduled' and p.run_at is not null then p.run_at else coalesce(p.finished_at, p.decided_at, p.run_at, p.created_at) end) as at,
        coalesce(p.card->>'title', p.tool) as what, p.error as note
      from proposed_action p, win
      where p.agency_id = ${agencyId}::uuid ${mine(sql`p.user_id`)}
        and (
          (case when p.status = 'scheduled' and p.run_at is not null then p.run_at else coalesce(p.finished_at, p.decided_at, p.run_at, p.created_at) end) >= win.start and (case when p.status = 'scheduled' and p.run_at is not null then p.run_at else coalesce(p.finished_at, p.decided_at, p.run_at, p.created_at) end) < win.stop
          or (p.status = 'proposed' and p.expires_at > now() and now() >= win.start and now() < win.stop)
          or (p.status in ('running', 'approved', 'blocked') and now() >= win.start and now() < win.stop)
        )

      union all
      select 'workflow', r.id, w.owner_id, 'scheduling',
        case when r.status = 'failed' then 'bad' else 'done' end,
        r.created_at, 'Started “' || w.name || '”', r.error
      from workflow_run r join workflow w on w.id = r.workflow_id, win
      where r.agency_id = ${agencyId}::uuid and r.created_at >= win.start and r.created_at < win.stop and r.status <> 'skipped' ${mine(sql`w.owner_id`)}

      union all
      select 'automation', r.id, r.user_id, ${agentOfSkillSql(sql`au.skill_key`)},
        case when r.status = 'running' then 'running' when r.status = 'failed' or r.failed > 0 then 'bad' else 'done' end,
        coalesce(r.finished_at, r.created_at), au.name, r.detail
      from automation_run r join automation au on au.id = r.automation_id, win
      where r.agency_id = ${agencyId}::uuid and r.created_at >= win.start and r.created_at < win.stop and r.status not in ('stopped', 'skipped') ${mine(sql`r.user_id`)}

      union all
      select 'automation_next', au.id, au.user_id, ${agentOfSkillSql(sql`au.skill_key`)}, 'todo', au.next_run_at, au.name, null
      from automation au, win
      where au.agency_id = ${agencyId}::uuid and au.status = 'active' and au.next_run_at >= greatest(now(), win.start) and au.next_run_at < win.stop ${mine(sql`au.user_id`)}

      union all
      select 'skill', r.id, r.user_id, 'scheduling',
        case r.status when 'failed' then 'bad' when 'running' then 'running' else 'done' end,
        coalesce(r.finished_at, r.started_at, r.created_at), sk.name, r.error
      from skill_run r join agent_skill ag on ag.id = r.agent_skill_id join skill sk on sk.id = ag.skill_id, win
      where r.agency_id = ${agencyId}::uuid and r.created_at >= win.start and r.created_at < win.stop and r.status <> 'skipped' ${mine(sql`r.user_id`)}

      union all
      select 'skill_next', ag.id, ag.user_id, 'scheduling', 'todo', ag.next_run_at, sk.name, null
      from agent_skill ag join skill sk on sk.id = ag.skill_id, win
      where ag.agency_id = ${agencyId}::uuid and ag.enabled and ag.archived_at is null
        and ag.next_run_at >= greatest(now(), win.start) and ag.next_run_at < win.stop ${mine(sql`ag.user_id`)}

      union all
      select 'phone', pc.id, pn.user_id, 'scheduling',
        case when pc.outcome = 'text_failed' or pc.ai_status = 'failed' then 'bad'
             when pc.ai_status in ('scheduled', 'calling') then 'running' else 'done' end,
        pc.created_at,
        case when pc.ai_status is not null and pc.ai_status <> 'skipped' then 'Called back a missed caller' else 'Answered a missed call by text' end,
        null
      from phone_call pc join phone_number pn on pn.id = pc.phone_number_id, win
      where pc.agency_id = ${agencyId}::uuid and pc.kind = 'missed' and pc.created_at >= win.start and pc.created_at < win.stop
        and (pc.outcome in ('texted', 'text_failed') or (pc.ai_status is not null and pc.ai_status <> 'skipped')) ${mine(sql`pn.user_id`)}

      union all
      select 'opportunity', o.id, o.user_id, case when o.kind = 'buyer_match' then 'lead' else 'monitor' end, 'done', o.created_at,
        case o.kind
          when 'unanswered_mail' then 'Found an email waiting for a reply'
          when 'appraisal_follow_up' then 'Found an appraisal to follow up'
          when 'repeat_interest' then 'Found someone enquiring again'
          when 'cold_contact' then 'Found a contact gone quiet'
          when 'sale_anniversary' then 'Found a sale anniversary'
          when 'buyer_match' then 'Matched a buyer to a listing'
          else 'Found an opportunity' end,
        null
      from opportunity o, win
      where o.kind <> 'site_interest' and o.agency_id = ${agencyId}::uuid and o.created_at >= win.start and o.created_at < win.stop ${mine(sql`o.user_id`)}

      union all
      select 'lead', l.id, coalesce(l.assigned_to, l.user_id), 'lead', case when l.ai_status = 'failed' then 'bad' else 'done' end,
        l.ai_understood_at, 'Read a new enquiry', null
      from lead l, win
      where l.agency_id = ${agencyId}::uuid and l.ai_understood_at >= win.start and l.ai_understood_at < win.stop
        and l.ai_status in ('done', 'not_sure', 'failed') ${mine(sql`coalesce(l.assigned_to, l.user_id)`)}

      union all
      select 'social', sp.id, sp.created_by, 'marketing',
        case when sp.status = 'failed' then 'bad'
             when sp.status = 'published' then 'done'
             when sp.status = 'draft' then 'wait'
             when sp.status = 'publishing' then 'running'
             else 'todo' end,
        coalesce(sp.published_at, sp.scheduled_for, sp.created_at),
        case when sp.status = 'published' then 'Published a social post'
             when sp.status = 'failed' then 'A social post failed'
             when sp.status = 'draft' then 'A social post waiting to be published'
             else 'Publish a social post' end,
        null
      from social_post sp, win
      where sp.agency_id = ${agencyId}::uuid ${mine(sql`sp.created_by`)}
        and coalesce(sp.published_at, sp.scheduled_for, sp.created_at) >= win.start
        and coalesce(sp.published_at, sp.scheduled_for, sp.created_at) < win.stop

      union all
      select 'batch', b.id, b.user_id, case when b.channel = 'sms' then 'marketing' else 'email' end,
        case when b.finished_at is not null then 'done' else 'running' end,
        coalesce(b.finished_at, b.approved_at),
        case when b.channel = 'sms' then 'Sent a bulk text' else 'Sent a bulk email' end, null
      from email_batch b, win
      where b.agency_id = ${agencyId}::uuid and b.approved_at is not null and b.cancelled_at is null ${mine(sql`b.user_id`)}
        and coalesce(b.finished_at, b.approved_at) >= win.start and coalesce(b.finished_at, b.approved_at) < win.stop
    )
    select ev.source, ev.id, ev.agent, ev.state, ev.at, ev.what, ev.note, ev.owner_id, u.name as owner, win.tz, win.start
    from win left join ev on true left join "user" u on u.id = ev.owner_id
    where ev.source is null or (ev.agent is not null and ev.at is not null)
    order by ev.at desc nulls last
    limit 1500`;
}

type EventRow = {
  source: HubEventSource; id: string; agent: string; state: HubEventState; at: unknown; what: string; note: string | null;
  owner_id: string | null; owner: string | null; tz: string; start: unknown;
};

export type HubEvents = { events: HubEvent[]; timeZone: string; start: Date };

/** The window's events, newest first. Null: this person may not see automatic work. */
export async function hubEvents(db: Db, actor: Actor, w: HubWindow): Promise<HubEvents | null> {
  const view = hubViewOf(actor);
  if (!view) return null;
  const rows = [...(await db.execute<EventRow>(eventsSql(view, actor.userId, w)))];
  return {
    timeZone: rows[0]?.tz ?? 'Australia/Sydney',
    start: rows[0]?.start ? new Date(rows[0].start as string) : new Date(),
    events: rows
      .filter((r): r is EventRow & { agent: HubAgentKey } => r.source != null && isHubAgentKey(r.agent))
      .map((r) => ({
        key: `${r.source}:${r.id}`,
        source: r.source,
        id: r.id,
        agent: r.agent,
        state: r.state,
        at: new Date(r.at as string),
        what: r.what,
        note: r.note,
        owner: r.owner_id && r.owner_id !== actor.userId ? r.owner ?? null : null,
        mine: r.owner_id === actor.userId,
      })),
  };
}
