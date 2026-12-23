import { z } from 'zod';
import type { AssistantToolName, PlannableTool } from './schema';
import { SKILL_OF_WORKFLOW_STEP, type SkillKey } from '../skill-switches/catalog';

/**
 * The kinds of console chat (ADR 0088). A chat's scope is written once, when it is made, and everything
 * here is enforced on the server: the prompt never is what keeps a chat to its job. Null is a chat from
 * before this ADR, with every tool.
 */
export const CHAT_SCOPES = [
  'general',
  'email',
  'sms',
  'listing_copy',
  'dashboards',
  'team_meetings',
  'team_management',
  'ai_skills',
  'social',
  'automation',
] as const;
export type ChatScope = (typeof CHAT_SCOPES)[number];
export const chatScopeSchema = z.enum(CHAT_SCOPES);

/** What a chat is called, to the model when it refuses and on screen. */
export const CHAT_SCOPE_LABELS: Readonly<Record<ChatScope, string>> = Object.freeze({
  general: 'Overview',
  email: 'Email',
  sms: 'SMS',
  listing_copy: 'Listing copy',
  dashboards: 'Dashboards',
  team_meetings: 'Team meetings',
  team_management: 'Team management',
  ai_skills: 'AI skills',
  social: 'Social Media Control',
  automation: 'Automation Agent',
});

/** The chats a person can open today. A scope leaves this list only by being built; the server refuses any other. */
export const OPEN_CHAT_SCOPES = ['email', 'sms', 'listing_copy', 'dashboards', 'team_meetings', 'team_management', 'ai_skills', 'social', 'automation'] as const satisfies readonly ChatScope[];
export type OpenChatScope = (typeof OPEN_CHAT_SCOPES)[number];

/** Chats that no longer exist on their own (ADR 0089). A chat saved under one carries on as what replaced it. */
export const LEGACY_CHAT_SCOPES: Readonly<Record<string, ChatScope>> = Object.freeze({
  // The Daily work chat did what Overview's AI Assistant now does (the user, 2026-11-10).
  daily_work: 'general',
  bulk_email: 'email',
  ai_email_drafts: 'email',
  email_automations: 'email',
  bulk_sms: 'sms',
  sms_automations: 'sms',
});

/** What can be opened, as it may be stored: a list of chats filtered on the column must find the old names too. */
export const STORED_OPEN_CHAT_SCOPES: readonly string[] = Object.freeze([...OPEN_CHAT_SCOPES, ...Object.keys(LEGACY_CHAT_SCOPES)]);

export function isOpenChatScope(raw: string | null | undefined): raw is OpenChatScope {
  return (OPEN_CHAT_SCOPES as readonly (string | null | undefined)[]).includes(raw);
}

/** One of the three things a skill chat offers when it opens: a click sends `prompt` as the person's first message. */
export type SkillChatOption = { icon: string; title: string; detail: string; prompt: string };

/** How a skill chat looks, so it is plainly not the Overview chat: who it is, what it does, three ways to start (the user, 2026-12-16). */
export const CHAT_SCOPE_FACE: Readonly<Record<OpenChatScope, { icon: string; intro: string; hint: string; options: readonly [SkillChatOption, SkillChatOption, SkillChatOption] }>> = Object.freeze({
  email: {
    icon: 'mail',
    intro: 'I write and send your emails: one at a time, to a whole list, or on a schedule. You see every email first, and nothing goes out until you approve it.',
    hint: 'This chat does your email: a send, a draft, or something that repeats. You approve it first.',
    options: [
      { icon: 'group', title: 'Email a list', detail: 'Send a template to one of your saved lists.', prompt: 'I want to email one of my saved lists. Show me my lists and email templates so I can pick.' },
      { icon: 'edit_note', title: 'Write an email', detail: 'A personal follow-up to a lead or contact.', prompt: 'Help me write a follow-up email to my newest lead.' },
      { icon: 'event_repeat', title: 'Repeat on a schedule', detail: 'An email that goes out every week or month.', prompt: 'I want an email that repeats on a schedule. Ask me which list, which template and when.' },
    ],
  },
  sms: {
    icon: 'sms',
    intro: 'I send your texts: to a saved list now, or on a schedule. Texts wait for sending hours, and nothing goes out until you approve it.',
    hint: 'This chat does your texts: a send now, or something that repeats. You approve it first.',
    options: [
      { icon: 'group', title: 'Text a list', detail: 'Send an SMS template to one of your saved lists.', prompt: 'I want to text one of my saved lists. Show me my lists and SMS templates so I can pick.' },
      { icon: 'description', title: 'My SMS templates', detail: 'See the texts you can send.', prompt: 'Which SMS templates do I have?' },
      { icon: 'event_repeat', title: 'Repeat on a schedule', detail: 'A text that goes out every week or month.', prompt: 'I want a text that repeats on a schedule. Ask me which list, which template and when.' },
    ],
  },
  listing_copy: {
    icon: 'description',
    intro: 'I draft and update your listings: headline, description and features. Everything stays a draft until it is approved; nothing goes live on its own.',
    hint: 'This chat only drafts and updates listings. Nothing goes live without approval.',
    options: [
      { icon: 'add_home', title: 'Draft a new listing', detail: 'Start from the property’s details.', prompt: 'I want to draft a new listing. Ask me for the property details you need.' },
      { icon: 'edit_document', title: 'Rewrite a listing', detail: 'Better copy for one you already have.', prompt: 'Show me my listings so I can pick one to rewrite.' },
      { icon: 'draft', title: 'My drafts', detail: 'Pick up where you left off.', prompt: 'Show me my draft listings.' },
    ],
  },
  dashboards: {
    icon: 'dashboard',
    intro: 'I build dashboards from your own data: leads, listings, enquiries and more. Tell me what you want to see. One chat makes one dashboard.',
    hint: 'This chat only builds dashboards. One chat, one dashboard.',
    options: [
      { icon: 'leaderboard', title: 'Leads by source', detail: 'Where this month’s leads came from.', prompt: 'Build a dashboard of leads by source this month.' },
      { icon: 'home_work', title: 'Listings and enquiries', detail: 'Your live listings and the enquiries on each.', prompt: 'Build a dashboard of my live listings and their enquiries.' },
      { icon: 'tune', title: 'Something else', detail: 'Say what to show; I ask the rest.', prompt: 'I want a dashboard. Ask me what it should show.' },
    ],
  },
  team_meetings: {
    icon: 'video_call',
    intro: 'I book meetings between you and your colleagues. I check who is free, and the invite goes out once you approve it.',
    hint: 'This chat only books meetings between colleagues.',
    options: [
      { icon: 'calendar_add_on', title: 'Book a meeting', detail: 'Pick the people and a time.', prompt: 'I want to book a team meeting. Ask me who, when and for how long.' },
      { icon: 'groups', title: 'Who is in my team?', detail: 'The colleagues you can invite.', prompt: 'Who is in my team?' },
      { icon: 'event_upcoming', title: 'My meetings', detail: 'What is already booked.', prompt: 'What meetings do I have coming up?' },
    ],
  },
  team_management: {
    icon: 'manage_accounts',
    intro: 'I look after your team: invite new agents, change their role or details, or remove someone. You approve each change.',
    hint: 'This chat only invites, changes and removes agents. You approve each change.',
    options: [
      { icon: 'groups', title: 'Show the team', detail: 'Everyone, with their role.', prompt: 'Show me the team.' },
      { icon: 'person_add', title: 'Invite an agent', detail: 'Send someone an invite to join.', prompt: 'I want to invite a new agent. Ask me for their details.' },
      { icon: 'manage_accounts', title: 'Change an agent', detail: 'A role, their details, or removing them.', prompt: 'I want to change something about an agent in my team. Ask me who and what.' },
    ],
  },
  ai_skills: {
    icon: 'auto_awesome',
    intro: 'I set up AI skills that run for you on a schedule, such as the Morning Brief, and change the ones you already have.',
    hint: 'This chat only sets up your scheduled AI skills, such as Morning Brief.',
    options: [
      { icon: 'checklist', title: 'My AI skills', detail: 'What is set up, and when it runs.', prompt: 'Which AI skills do I have?' },
      { icon: 'wb_sunny', title: 'Morning Brief', detail: 'Your day in one message, every weekday.', prompt: 'Send me a Morning Brief every weekday at 7am.' },
      { icon: 'edit_calendar', title: 'Change a schedule', detail: 'When one of your skills runs.', prompt: 'I want to change when one of my AI skills runs. Ask me which one.' },
    ],
  },
  social: {
    icon: 'campaign',
    intro: 'I post your listings to your social accounts. I ask what to post, where and when, then you approve one card before anything is published.',
    hint: 'This chat posts to your social accounts: it asks what, where and when, then you approve one card.',
    options: [
      { icon: 'campaign', title: 'Post a listing', detail: 'Your newest listing on Facebook and Instagram.', prompt: 'Post my newest listing to Facebook and Instagram.' },
      { icon: 'schedule', title: 'Schedule a post', detail: 'Pick a listing, the accounts and a time.', prompt: 'I want to schedule a post. Ask me which listing, which accounts and when.' },
      { icon: 'link', title: 'My accounts', detail: 'Where you can post.', prompt: 'Which accounts can I post to?' },
    ],
  },
  automation: {
    icon: 'autorenew',
    intro: 'I set up anything that runs by itself, with every skill: a task of up to 12 steps in your order, a routine on a clock, a reminder, or a workflow when something happens. You approve each one, and switch routines on and off.',
    hint: 'This chat only schedules: tasks, routines, reminders and workflows. You approve each one first.',
    options: [
      { icon: 'checklist', title: 'Plan a task', detail: 'Several steps, in the order you choose.', prompt: 'I want to set up a task with several steps in order. Ask me what each step is and when.' },
      { icon: 'autorenew', title: 'Start a routine', detail: 'An email, text or AI skill that repeats.', prompt: 'I want something to repeat on a schedule. Ask me what it is and when it runs.' },
      { icon: 'notifications', title: 'Remind me', detail: 'A reminder at a time you pick.', prompt: 'Set me a reminder. Ask me what and when.' },
    ],
  },
});

/** How Overview's AI Assistant presents itself. */
export const OVERVIEW_FACE = Object.freeze({
  hint: 'Finds things, does everyday work, and sets up and runs your automations. For a skill’s other jobs, it opens that skill’s assistant.',
  suggestions: ['Which leads came in this week?', 'What’s on my calendar tomorrow?', 'When a new lead comes in, email them, then text them 2 hours later', 'How are my automations doing?'],
});

/** What each chat is called, in Recents and at its top. */
export const CHAT_ASSISTANT_NAMES: Readonly<Record<ChatScope, string>> = Object.freeze({
  general: 'AI Assistant',
  email: 'Email Assistant',
  sms: 'SMS Assistant',
  listing_copy: 'Listing Assistant',
  dashboards: 'Dashboard Assistant',
  team_meetings: 'Meetings Assistant',
  team_management: 'Team Assistant',
  ai_skills: 'AI Skills Assistant',
  social: 'Social Media Control',
  automation: 'Automation Agent',
});

/** A chat's assistant, from what is stored. A chat from before skills had chats is the AI Assistant. */
export function chatAssistantName(raw: string | null | undefined): string {
  return CHAT_ASSISTANT_NAMES[(raw ? parseChatScope(raw) : null) ?? 'general'];
}

/** The platform skill a chat belongs to: the reverse of the chat a card opens. */
export function skillKeyOfChatScope(raw: string | null): string | null {
  const scope = raw ? (LEGACY_CHAT_SCOPES[raw] ?? raw) : null;
  if (scope === 'email' || scope === 'sms') return scope;
  if (scope === 'general') return null;
  return Object.entries(CHAT_OF_SKILL).find(([, chat]) => chat === scope)?.[0] ?? null;
}

/** The chat a Skills card opens, by the skill's key. */
export function chatScopeOfSkill(key: string): OpenChatScope | null {
  return CHAT_OF_SKILL[key] ?? null;
}

const CHAT_OF_SKILL: Readonly<Record<string, OpenChatScope>> = Object.freeze({
  email: 'email',
  bulk_email: 'email',
  ai_email_drafts: 'email',
  workflow_emails: 'email',
  sms: 'sms',
  bulk_sms: 'sms',
  workflow_texts: 'sms',
  ai_listing_copy: 'listing_copy',
  dashboards: 'dashboards',
  team_meetings: 'team_meetings',
  team_management: 'team_management',
  social_media: 'social',
});

type WorkflowStep = 'send_template_email' | 'send_template_sms' | 'draft_email';

type ScopeRule = {
  tools: readonly AssistantToolName[];
  /** The switch in Skills this chat's actions need on: asked when a chat starts, at each action, and at Approve. */
  skill?: SkillKey;
  /** In a chat made of several skills: the switch each action answers to, and any one of which lets it start. */
  toolSkills?: Readonly<Partial<Record<string, SkillKey>>>;
  openSkills?: readonly SkillKey[];
  /** Owners and admins only, whatever the URL says: an agent would have a chat with no tools in it. */
  adminOnly?: true;
  /** A card this chat can make that is none of its tools: a long bulk email becomes a plan. */
  cards?: readonly string[];
  /** The templates this chat lists. Set here, never by the model. */
  channel?: 'email' | 'sms';
  /** The only steps a `plan_task` here may hold. */
  planSteps?: readonly PlannableTool[];
  /** Workflow steps that reach someone by the OTHER channel. */
  refusedWorkflowSteps?: readonly WorkflowStep[];
};

const EVERY_CHAT = ['check_cards', 'report_missing_data'] as const satisfies readonly AssistantToolName[];

/** Everyday work: Overview's AI Assistant's, and no skill's. */
const EVERYDAY_ACTIONS = ['add_note', 'set_next_action', 'schedule_appointment', 'reschedule_appointment', 'cancel_appointment', 'set_lead_status', 'assign_lead', 'create_lead', 'create_contact', 'update_contact', 'set_contact_archived', 'record_marketing_consent', 'withdraw_marketing_consent', 'assign_contacts', 'create_reminder', 'plan_task', 'cancel_task', 'message_colleagues'] as const satisfies readonly AssistantToolName[];

const EVERYDAY_STEPS = ['add_note', 'set_next_action', 'schedule_appointment', 'reschedule_appointment', 'cancel_appointment', 'message_colleagues', 'record_marketing_consent', 'withdraw_marketing_consent', 'update_contact', 'set_contact_archived', 'assign_contacts', 'set_lead_status', 'assign_lead', 'create_lead', 'create_contact', 'remind'] as const satisfies readonly PlannableTool[];

const SEND_READS = ['find_contacts', 'find_leads', 'find_saved_lists', 'list_templates', 'check_connections', 'find_workflows', 'find_listings', 'find_team_members', 'find_colleagues'] as const satisfies readonly AssistantToolName[];

const BUILD_TOOLS = ['create_workflow', 'change_workflow'] as const satisfies readonly AssistantToolName[];

/** ADR 0131: what puts work on a clock or an event, whichever skill it is. The Automation Agent holds these and no other action. */
export const SCHEDULING_TOOLS = ['plan_task', 'cancel_task', 'create_reminder', 'create_automation', ...BUILD_TOOLS, 'set_up_skill', 'change_skill', 'schedule_social_post'] as const satisfies readonly AssistantToolName[];

export const CHAT_SCOPE_RULES: Readonly<Record<ChatScope, ScopeRule>> = Object.freeze({
  // The AI Assistant on Overview (the user, 2026-11-10): looks things up and does everyday work. A skill's job is its own assistant's,
  // except workflows (ADR 0105, the user 2026-11-27): Overview builds and manages them, email and text steps in one; each step's switch is asked.
  general: {
    tools: [...EVERY_CHAT, 'find_contacts', 'find_leads', 'find_appointments', 'find_listings', 'find_buyers', 'find_deals', 'find_team_members', 'find_agents', 'find_colleagues', 'find_saved_lists', 'find_skills', 'find_workflows', 'list_templates', 'check_connections', 'show_widget', 'search_notes_and_emails', 'describe_data', 'query_data', 'search_documents', 'read_document', 'start_import', ...EVERYDAY_ACTIONS, 'update_agent', 'remove_agent', 'invite_agent', 'schedule_team_meeting', ...BUILD_TOOLS, 'open_chat'],
    planSteps: EVERYDAY_STEPS,
    toolSkills: { update_agent: 'team_management', remove_agent: 'team_management', invite_agent: 'team_management', schedule_team_meeting: 'team_meetings' },
  },
  email: {
    tools: [...EVERY_CHAT, ...SEND_READS, 'search_notes_and_emails', 'send_template_email', 'send_email', 'create_template', 'create_automation', ...BUILD_TOOLS],
    skill: 'bulk_email',
    openSkills: ['bulk_email', 'ai_email_drafts', 'workflow_emails'],
    toolSkills: { send_email: 'ai_email_drafts', create_workflow: 'workflow_emails', change_workflow: 'workflow_emails' },
    // A long send becomes a plan (ADR 0040); a repeating one is stored as a create_workflow card (ADR 0089).
    cards: ['plan_task'],
    channel: 'email',
    refusedWorkflowSteps: ['send_template_sms'],
  },
  sms: {
    tools: [...EVERY_CHAT, ...SEND_READS, 'send_template_sms', 'create_automation', ...BUILD_TOOLS],
    skill: 'bulk_sms',
    openSkills: ['bulk_sms', 'workflow_texts'],
    toolSkills: { create_workflow: 'workflow_texts', change_workflow: 'workflow_texts' },
    channel: 'sms',
    refusedWorkflowSteps: ['send_template_email', 'draft_email'],
  },
  listing_copy: {
    tools: [...EVERY_CHAT, 'find_listings', 'find_contacts', 'create_listing_draft', 'update_listing', 'withdraw_listing', 'submit_listing', 'draft_social_post'],
    skill: 'ai_listing_copy',
  },
  dashboards: {
    tools: [...EVERY_CHAT, 'describe_data', 'query_data', 'show_widget', 'create_dashboard', 'update_dashboard'],
    skill: 'dashboards',
  },
  team_meetings: {
    tools: [...EVERY_CHAT, 'find_colleagues', 'find_appointments', 'check_connections', 'schedule_team_meeting'],
    skill: 'team_meetings',
  },
  team_management: {
    tools: [...EVERY_CHAT, 'find_agents', 'find_team_members', 'update_agent', 'remove_agent', 'invite_agent'],
    skill: 'team_management',
    adminOnly: true,
  },
  ai_skills: {
    tools: [...EVERY_CHAT, 'find_skills', 'check_connections', 'set_up_skill', 'change_skill'],
  },
  // ADR 0119: asks what, where and when, then one card publishes or schedules it.
  social: {
    tools: [...EVERY_CHAT, 'find_listings', 'social_post_options', 'schedule_social_post'],
    skill: 'social_media',
  },
  // ADR 0131: every skill's scheduling and nothing else. No switch of its own: each action asks its skill's switch (tools.ts, actions.ts).
  automation: {
    tools: [...EVERY_CHAT, ...SEND_READS, 'find_appointments', 'find_skills', 'social_post_options', ...SCHEDULING_TOOLS],
    planSteps: EVERYDAY_STEPS,
    toolSkills: { schedule_social_post: 'social_media' },
    refusedWorkflowSteps: [],
  },
});

/** The action tools more than one chat holds. Each is limited by its input or its channel, and says so above. */
export const SHARED_ACTION_TOOLS = ['create_workflow', 'change_workflow', 'create_automation'] as const satisfies readonly AssistantToolName[];
/** The action tools no scoped chat holds: a chat must not switch another skill on or off. */
export const UNSCOPED_ACTION_TOOLS = ['switch_skill'] as const satisfies readonly AssistantToolName[];

/** Tools only a skill chat has: a chat from before ADR 0088 is never given one, in its list or at run time. */
export const SCOPE_ONLY_TOOLS = ['send_template_sms', 'open_chat', 'create_automation', 'social_post_options', 'schedule_social_post'] as const satisfies readonly AssistantToolName[];

/** A stored value. One this code does not know gets the fewest tools, never every tool. */
export function parseChatScope(raw: string | null | undefined): ChatScope | null {
  if (raw === null || raw === undefined) return null;
  const name = LEGACY_CHAT_SCOPES[raw] ?? raw;
  return (CHAT_SCOPES as readonly string[]).includes(name) ? (name as ChatScope) : 'general';
}

/** Which templates to list: the chat's channel when it has one, whatever the model asked for. */
export function templateChannel(scope: ChatScope | null, asked: 'email' | 'sms' | undefined): 'email' | 'sms' {
  return (scope ? CHAT_SCOPE_RULES[scope].channel : undefined) ?? asked ?? 'email';
}

function workflowStepTypes(input: unknown): string[] {
  const i = (input ?? {}) as { actions?: { type?: string }[]; decide?: { choices?: { actions?: { type?: string }[] }[] } };
  const all = [...(i.actions ?? []), ...(i.decide?.choices ?? []).flatMap((c) => c.actions ?? [])];
  return all.map((a) => a.type ?? '');
}

/** ADR 0105: the switch each step of a proposed workflow needs on, whichever chat builds it — the ones its run will ask. */
export function workflowStepSkills(input: unknown): SkillKey[] {
  return [...new Set(workflowStepTypes(input).map((t) => SKILL_OF_WORKFLOW_STEP[t]).filter((k): k is SkillKey => k !== undefined))];
}

/** The switch this chat's action answers to. */
export function chatScopeSkillFor(scope: ChatScope, tool: string): SkillKey | undefined {
  const rule = CHAT_SCOPE_RULES[scope];
  return rule.toolSkills?.[tool] ?? rule.skill;
}

/** Why this chat may not make this call, or null when it may. `input` has already passed the tool's schema. */
export function chatScopeRefusal(scope: ChatScope | null, tool: AssistantToolName, input: unknown): string | null {
  if (!scope) return (SCOPE_ONLY_TOOLS as readonly string[]).includes(tool) ? 'That is only available in its own chat, from Skills. Nothing was done.' : null;
  const rule = CHAT_SCOPE_RULES[scope];
  const name = CHAT_SCOPE_LABELS[scope];
  const outside = `This is the ${name} chat, and that is not part of it. Nothing was done. Tell the person it belongs in another chat.`;
  if (!rule.tools.includes(tool)) return outside;
  if (tool === 'plan_task') {
    const steps = ((input ?? {}) as { steps?: { tool?: string }[] }).steps ?? [];
    if (steps.some((s) => !(rule.planSteps as readonly (string | undefined)[] | undefined)?.includes(s.tool))) return outside;
  }
  if (tool === 'create_workflow' && workflowStepTypes(input).some((t) => (rule.refusedWorkflowSteps as readonly string[] | undefined)?.includes(t))) return outside;
  return null;
}

/** May a card with this tool be approved in this chat? `remind` is a step of a plan, never a tool of its own. */
export function chatScopeAllowsCard(scope: ChatScope | null, tool: string): boolean {
  if (!scope) return true;
  const tools = CHAT_SCOPE_RULES[scope].tools as readonly string[];
  if (CHAT_SCOPE_RULES[scope].cards?.includes(tool)) return true;
  return tool === 'remind' ? tools.includes('plan_task') : tools.includes(tool);
}

/** May this chat see or change a stored workflow, which holds these step types? */
export function workflowFitsChat(scope: ChatScope | null, stepTypes: readonly string[]): boolean {
  const refused = scope ? (CHAT_SCOPE_RULES[scope].refusedWorkflowSteps as readonly string[] | undefined) : undefined;
  return !stepTypes.some((t) => refused?.includes(t));
}
