import { describe, expect, it } from 'vitest';
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import * as schema from '@repo/db/schema';

/**
 * Tenant isolation, layer 0 (ADR 0030 §1): every table in the schema is in
 * exactly one of five groups, and the group is checked against the table.
 *
 * A new table fails this test until someone puts it in a group — and putting
 * it there is the review: "whose is this row, and how does a query keep it in
 * its agency?" must have an answer before the table ships.
 */

/** Carries `agency_id` itself. Every read of it filters by agency. */
const OWN_AGENCY = [
  // ADR 0128: a review always names its agency; the console reads only its own (consoleReviews filters by it), the
  // public site reads the visible ones of the agent or agency on the page.
  'review',
  // ADR 0092: an agency's own credits and holds.
  'ai_credit_grant',
  'ai_credit_hold',
  // PLATFORM-PLAN 1.20: the agency's own audit log, read by its owners and admins.
  'audit_log',
  // ADR 0104 phase 3: a member's full data export — the agency's row, read only by the member who asked.
  'export_job',
  // ADR 0108: the email code before an export — the member's own, never read by anyone else.
  'export_code',
  // ADR 0139: the agency's last listing number, bumped only by the listing insert trigger; no app read or write.
  'listing_counter',
  // ADR 0144: the agency's last member number, bumped only by the membership insert trigger; no app read or write.
  'member_counter',
  // ADR 0144: quarterly targets the agency sets for its agents, read and written only within the agency.
  'agent_target',
  // ADR 0145: the HR vault, read only by the owner (or an admin they allow) of the same agency.
  // ADR 0144: a responsibility given to a member, read and written within the agency.
  'member_task',
  'member_hr',
  'hr_document',
  'office',
  'team',
  'membership',
  'agent_invite',
  'listing',
  'lead',
  'mail_thread',
  'mail_message',
  'contact',
  'note',
  'activity',
  'appointment',
  'integration_account',
  // ADR 0076: which of an owner's connected mailboxes / calendars is active — the owner's agency's row.
  'integration_choice',
  // ADR 0115: the agency's own Pages, who wrote to them, and what they wrote.
  'social_page',
  'social_identity',
  'social_message',
  // ADR 0135: what the agency answered a sender, and who read which sender's conversation.
  'social_reply',
  'social_read',
  // ADR 0117: the agency's and its people's social posts, and where each went.
  'social_post',
  'social_post_target',
  // ADR 0116: the agency's own ad destinations and what was sent to them.
  'ad_destination',
  'ad_event',
  'ai_run',
  'skill',
  'agent_skill',
  'skill_run',
  'skill_switch',
  // ADR 0080 C2: a listing's price changes — the listing's agency's row; the public reads only its own listing's.
  'listing_price_change',
  // ADR 0070: Phone & SMS — the agency's Twilio, its agents' numbers, their texts, reads, opt-outs and calls.
  'phone_account',
  'phone_number',
  'sms_message',
  'sms_read',
  'sms_opt_out',
  'phone_call',
  // ADR 0071: the agency's missed-call settings (greeting, text, ceilings).
  'missed_call_setting',
  'deal',
  'deal_condition',
  'deal_event',
  'contact_filter',
  'email_template',
  'email_batch',
  'assistant_conversation',
  'proposed_action',
  'dashboard',
  'listing_import',
  'agency_google_place',
  'search_embedding',
  'notification',
  // ADR 0035: members' conversations with each other; read only by the people on them.
  'team_thread',
  'team_message',
  // ADR 0038: the colleagues on a team meeting; carries its own agency_id like notification.
  'appointment_participant',
  // ADR 0036 Q2: figures the catalog could not make; written by the assistant, read by the platform team.
  'dashboard_gap_log',
  // ADR 0040: an assistant task — its steps are proposed_action rows, which carry agency_id too.
  'assistant_task',
  // ADR 0041: a workflow, the events it reacts to (an outbox of ids), and its runs — each carries agency_id.
  'workflow',
  'workflow_event',
  'workflow_run',
  'automation',
  'automation_run',
  // ADR 0042: an open query's ticket (never committed — inserted and rolled back inside the query's own
  // transaction) and the log of open queries; both carry agency_id, and neither has a grant or a policy.
  'ai_query_ticket',
  'ai_query_log',
  // ADR 0053: a document and its searchable chunks — each carries agency_id; reads go through documentScopeFilters.
  'document',
  'document_chunk',
  // ADR 0054: an opportunity found for one member; carries agency_id and is read only by its recipient.
  'opportunity',
  // ADR 0055: a buyer's brief on a contact; carries agency_id and is read only through a readable contact.
  'buyer_requirement',
] as const;

/** Reaches an agency through a parent row: table → [foreign-key column, parent table]. */
const THROUGH_PARENT: Record<string, [string, string]> = {
  team_member: ['team_id', 'team'],
  listing_agent: ['listing_id', 'listing'],
  media: ['listing_id', 'listing'],
  // A listing photo's image vector (ADR 0080 C9, Visual Search).
  media_embedding: ['listing_id', 'listing'],
  inspection: ['listing_id', 'listing'],
  mail_read: ['thread_id', 'mail_thread'],
  // A buyer's read mark on a conversation of theirs (ADR 0035 §2).
  mail_customer_read: ['thread_id', 'mail_thread'],
  team_thread_member: ['thread_id', 'team_thread'],
  contact_role: ['contact_id', 'contact'],
  contact_property: ['contact_id', 'contact'],
  email_batch_recipient: ['batch_id', 'email_batch'],
  assistant_turn: ['conversation_id', 'assistant_conversation'],
  agent_profile: ['user_id', 'user'],
  listing_import_row: ['import_id', 'listing_import'],
};

/**
 * Shared on purpose, with the reason. These hold no agency's private data.
 * - property / place_cache: one address is one property across agencies
 *   (ADR 0013); agency data lives on the listing, never here.
 * - user: a person; which agency they act for is `membership`.
 * - agency: the tenant itself.
 */
// suburb_census (ADR 0080 C5): ABS public reference data — no agency, no person.
// planning_zone (ADR 0080 C9): a state's published planning zones — public reference data, no agency, no person.
// building_footprint, footprint_check (ADR 0149): Microsoft's public building outlines, and which property's map point
// the loader looked around — keyed by the shared `property`, no agency, no person.
const SHARED = ['property', 'place_cache', 'user', 'agency', 'suburb_census', 'planning_zone', 'building_footprint', 'footprint_check'] as const;

/** A public-site visitor's own data (ADR 0011): owned by a person, never an agency. */
// consumer_skill_switch (ADR 0080): a buyer's own skill switches. consumer_skill_favourite: the agents they hearted. property_watch(_event) (C4): addresses they follow.
// inspection_note / inspection_photo (C6): a buyer's private inspection notebook.
// discovery_hidden (C7): the addresses a buyer asked Discovery not to suggest again.
// buyer_automation / automation_event / guide_message (C8): a buyer's automations, what they did, and the messages
// they sent after the guide drafted them.
const PUBLIC_SITE_USER = ['search_schedule', 'schedule_run', 'chat_thread', 'chat_message', 'shortlist', 'event', 'consumer_skill_switch', 'consumer_skill_favourite', 'property_watch', 'property_watch_event', 'buyer_profile', 'inspection_note', 'inspection_photo', 'discovery_hidden', 'buyer_automation', 'automation_event', 'guide_message'] as const;

/**
 * The platform's own (ADR 0049): who is a platform admin, and every page one opened. Read and
 * written only by the admin console and its script — never by an agency's console, never by the
 * public site. The view log names an agency (nullable: the agencies list names none), but no
 * agency reads it.
 */
// site_activity (ADR 0051): public-site searches and listing views, read by the admin console, and (ADR 0083) by an
// agency only through activity/scope.ts: rows on its own listings, and searches in the suburbs of its live listings.
// platform_email + its recipients (ADR 0052): what platform admins emailed, and to whom.
// site_visitor (ADR 0111): an anonymous visitor's cookie id, hashed IP and guide-question count; admin console only.
// review_report (ADR 0128): who reported which review and why; the admin console only.
// site_ad (ADR 0147): the three ads, written by a platform admin; the public site reads the live ones, no agency's data.
const PLATFORM = ['site_ad', 'review_report', 'job', 'stripe_event', 'platform_admin', 'platform_view_log', 'platform_action', 'site_activity', 'site_visitor', 'platform_email', 'platform_email_recipient'] as const;

function tables() {
  return (Object.values(schema) as unknown[])
    .filter((v): v is PgTable => is(v, PgTable))
    .map((t) => {
      const cfg = getTableConfig(t);
      return {
        name: cfg.name,
        columns: cfg.columns.map((c) => c.name),
        fks: cfg.foreignKeys.map((fk) => {
          const ref = fk.reference();
          return { columns: ref.columns.map((c) => c.name), to: getTableConfig(ref.foreignTable).name };
        }),
      };
    });
}

describe('tenant isolation — every table is classified', () => {
  const all = tables();
  const names = all.map((t) => t.name);

  it('every table is in exactly one group', () => {
    const groups = [...OWN_AGENCY, ...Object.keys(THROUGH_PARENT), ...SHARED, ...PUBLIC_SITE_USER, ...PLATFORM];
    const unclassified = names.filter((n) => !groups.includes(n as never));
    expect(unclassified, 'add the new table to a group in this file, with its reason').toEqual([]);
    const twice = groups.filter((g, i) => groups.indexOf(g) !== i);
    expect(twice).toEqual([]);
    const gone = groups.filter((g) => !names.includes(g));
    expect(gone, 'a group names a table that no longer exists').toEqual([]);
  });

  it('every "own agency" table really has a non-null agency_id referencing agency', () => {
    for (const name of OWN_AGENCY) {
      const t = all.find((x) => x.name === name)!;
      expect(t.columns, name).toContain('agency_id');
      // skill's agency_id is nullable on purpose: null = the platform's own library (ADR 0021).
      const fk = t.fks.find((f) => f.columns.includes('agency_id'));
      expect(fk?.to, `${name}.agency_id must reference agency`).toBe('agency');
    }
  });

  it('every "through a parent" table has that foreign key to that parent', () => {
    for (const [name, [column, parent]] of Object.entries(THROUGH_PARENT)) {
      const t = all.find((x) => x.name === name)!;
      const fk = t.fks.find((f) => f.columns.includes(column));
      expect(fk?.to, `${name}.${column} → ${parent}`).toBe(parent);
      expect(t.columns, `${name} would be simpler with its own agency_id — move it`).not.toContain('agency_id');
    }
  });

  it('shared and public-site tables carry no agency_id (if they gain one, they changed group)', () => {
    for (const name of [...SHARED.filter((n) => n !== 'agency'), ...PUBLIC_SITE_USER]) {
      const t = all.find((x) => x.name === name)!;
      expect(t.columns, name).not.toContain('agency_id');
    }
  });
});
