import type { SkillKey } from '../skill-switches/catalog';
import type { OpportunityKind } from '../opportunities/detectors';
import type { OpenChatScope } from '../assistant/chat-scopes';
import type { IntegrationProvider } from '../integrations/providers';

/**
 * LIVE HUB's six "AI agents" (ADR 0130): names over groups of platform skills, not new actors. Each says which
 * switches are its own, which assistant tools its cards come from, and which kinds of automatic work count as its.
 * Pure data, no database: the pages, the queries and the tests read the same list.
 */

export const HUB_AGENT_KEYS = ['email', 'lead', 'listing', 'monitor', 'scheduling', 'marketing'] as const;
export type HubAgentKey = (typeof HUB_AGENT_KEYS)[number];

export type HubAgentDef = {
  key: HubAgentKey;
  name: string;
  /** Material Symbols name, the design's. */
  icon: string;
  /** What it does, in one line. Shown when it has done nothing yet. */
  job: string;
  /** The design's line under its name in the agent popup. */
  role: string;
  /** The assistant chat its popup talks in (ADR 0088); null is the everyday Overview chat. */
  chat: OpenChatScope | null;
  /** The accounts it works through, in the order its popup lists them (the first connected one shows). */
  connections: readonly IntegrationProvider[];
  /** Its switches; all off = Paused. */
  skills: readonly SkillKey[];
  /** The assistant / workflow tools whose cards are its work (`proposed_action.tool`). */
  tools: readonly string[];
};

export const HUB_AGENTS: readonly HubAgentDef[] = Object.freeze([
  {
    key: 'email',
    name: 'Email Assistant',
    icon: 'mail',
    job: 'Drafts and sends emails to your contacts, from your templates or written for you to approve.',
    role: 'Buyer & Vendor Communications',
    chat: 'email',
    connections: ['gmail', 'outlook_mail'],
    skills: ['bulk_email', 'ai_email_drafts', 'workflow_emails'],
    tools: ['send_email', 'draft_email', 'send_template_email', 'create_template'],
  },
  {
    key: 'lead',
    name: 'Lead Assistant',
    icon: 'group',
    job: 'Reads new enquiries, matches buyers to listings and keeps leads and contacts up to date.',
    role: 'Enquiries & Buyer Matching',
    chat: null,
    connections: [],
    skills: ['ai_understand_enquiries', 'buyer_matching', 'ai_workflow_decisions', 'ai_import'],
    tools: ['create_lead', 'set_lead_status', 'assign_lead', 'create_contact', 'update_contact', 'assign_contacts', 'add_note', 'set_next_action', 'propose_ai_brief', 'set_contact_archived', 'record_marketing_consent', 'withdraw_marketing_consent'],
  },
  {
    key: 'listing',
    name: 'Listing Assistant',
    icon: 'home',
    job: 'Writes first drafts of listings and their descriptions, and summarises properties.',
    role: 'Listing Copy & Property Summaries',
    chat: 'listing_copy',
    connections: [],
    skills: ['ai_listing_copy', 'property_summaries'],
    tools: ['create_listing_draft', 'update_listing', 'submit_listing', 'withdraw_listing'],
  },
  {
    key: 'monitor',
    name: 'Property Monitor',
    icon: 'analytics',
    job: 'Scans your contacts, emails and sales every hour for people worth a call.',
    role: 'Client Signals & Opportunities',
    chat: null,
    connections: [],
    skills: ['sale_anniversaries', 'cold_contacts', 'unanswered_emails', 'appraisal_follow_ups', 'repeat_interest'],
    tools: [],
  },
  {
    key: 'scheduling',
    name: 'Scheduling Agent',
    icon: 'calendar_today',
    job: 'Runs your workflows and automations and books appointments, meetings and reminders.',
    role: 'Appointments, Callbacks & Workflows',
    chat: null,
    connections: ['google_calendar', 'outlook_calendar'],
    skills: ['missed_call_text', 'ai_callback', 'team_meetings'],
    tools: ['schedule_appointment', 'reschedule_appointment', 'cancel_appointment', 'schedule_team_meeting', 'remind', 'create_reminder', 'plan_task', 'cancel_task', 'create_workflow', 'change_workflow', 'create_automation'],
  },
  {
    key: 'marketing',
    name: 'Marketing Agent',
    icon: 'campaign',
    job: 'Prepares social posts and bulk texts for your listings. Nothing goes out until you approve it.',
    role: 'Social Posts & Bulk Texts',
    chat: 'social',
    connections: ['meta_pages', 'instagram', 'linkedin'],
    skills: ['social_media', 'bulk_sms', 'workflow_texts'],
    tools: ['draft_social_post', 'schedule_social_post', 'send_template_sms'],
  },
] satisfies HubAgentDef[]);

const BY_KEY = new Map(HUB_AGENTS.map((a) => [a.key, a]));
export function hubAgent(key: HubAgentKey): HubAgentDef {
  return BY_KEY.get(key)!;
}

export function isHubAgentKey(v: unknown): v is HubAgentKey {
  return typeof v === 'string' && BY_KEY.has(v as HubAgentKey);
}

const BY_TOOL = new Map(HUB_AGENTS.flatMap((a) => a.tools.map((t) => [t, a.key] as const)));

/** The agent whose work a card is; null for a card none of the six makes (team, skills, dashboards: the assistant's own). */
export function agentOfTool(tool: string): HubAgentKey | null {
  return BY_TOOL.get(tool) ?? null;
}

/** Shown for a card that belongs to none of the six. */
export const ASSISTANT_AGENT = { name: 'Assistant', icon: 'smart_toy' } as const;

/**
 * Recommendations' priority (the design's High / Medium / Low), by how soon the chance goes cold. A fixed
 * rule over the kind, never a model's opinion.
 */
export type HubPriority = 'high' | 'medium' | 'low';
const PRIORITY: Record<OpportunityKind, HubPriority> = {
  unanswered_mail: 'high',
  appraisal_follow_up: 'high',
  buyer_match: 'high',
  repeat_interest: 'medium',
  cold_contact: 'low',
  sale_anniversary: 'low',
};
export function priorityOf(kind: string): HubPriority {
  return PRIORITY[kind as OpportunityKind] ?? 'low';
}
export const PRIORITY_ORDER: Record<HubPriority, number> = { high: 0, medium: 1, low: 2 };

/** The agent a recommendation comes from: matching a buyer is the Lead Assistant's, the rest the monitor's scan. */
export function agentOfOpportunity(kind: string): HubAgentKey {
  return kind === 'buyer_match' ? 'lead' : 'monitor';
}
