import { chatScopeOfSkill, type OpenChatScope } from '../assistant/chat-scopes';
import type { IntegrationProvider } from '../integrations/providers';
import { HUB_AGENTS, type HubAgentKey } from '../live-hub/agents';
import type { OpportunityKind } from '../opportunities/detectors';
import { platformSkill, SKILL_COMBOS, SKILL_KEYS, SKILL_OF_OPPORTUNITY, SKILL_OF_TOOL, SKILL_OF_WORKFLOW_STEP, type SkillGroup, type SkillKey } from '../skill-switches/catalog';

/**
 * AI Agents (ADR 0132): every Skills card is an agent with a name. The card's key is the agent's key — a platform
 * skill's, or Email / SMS for their combined cards — so its switch, group, words and who may see it all stay the
 * skill's. Pure data, no database: the pages, the queries and the tests read the same list.
 */

type Named = {
  name: string;
  /** One line under the name: what kind of worker it is. */
  role: string;
  /** Accounts it works through, in the order its chat lists them. */
  connections?: readonly IntegrationProvider[];
  /** Cards it makes beyond the skill gates' own tools (`proposed_action.tool`). */
  extraTools?: readonly string[];
  /** Three ways to start, for an agent without an ADR 0088 chat of its own (that chat brings its own). */
  asks?: readonly { title: string; prompt: string }[];
};

/** The names, by card key. Every Skills card has one; the test holds that to the catalog. */
const NAMED: Readonly<Record<string, Named>> = Object.freeze({
  email: { name: 'Email AI', role: 'Buyer & vendor emails', connections: ['gmail', 'outlook_mail'], extraTools: ['create_template'] },
  sms: { name: 'SMS AI', role: 'Texts to lists and contacts' },
  social_media: { name: 'Social Media AI', role: 'Posts for your accounts', connections: ['meta_pages', 'instagram', 'linkedin'] },
  ai_listing_copy: { name: 'Listing Writer AI', role: 'Listing drafts & descriptions', extraTools: ['update_listing', 'submit_listing', 'withdraw_listing'] },
  property_summaries: {
    name: 'Property Summary AI',
    role: 'One-page property briefs',
    asks: [
      { title: 'Summarise a property', prompt: 'Summarise one of my properties for me. Show me my properties so I can pick.' },
      { title: 'What changed?', prompt: 'Which of my properties changed this week?' },
      { title: 'Busiest listing', prompt: 'Which of my listings has the most enquiries?' },
    ],
  },
  buyer_matching: {
    name: 'Buyer Match AI',
    role: 'Buyers matched to listings',
    asks: [
      { title: 'New matches', prompt: 'Which buyers matched my listings this week?' },
      { title: 'Buyers for a listing', prompt: 'Which buyers fit one of my live listings? Show me my listings so I can pick.' },
      { title: 'Briefs without a match', prompt: 'Which buyer briefs have no matching listing yet?' },
    ],
  },
  ai_import: {
    name: 'Import AI',
    role: 'Clean contact imports',
    asks: [
      { title: 'Import contacts', prompt: 'How do I import my contacts from a spreadsheet?' },
      { title: 'Recent imports', prompt: 'How many contacts were added this month?' },
      { title: 'Duplicates', prompt: 'Do I have contacts with the same email address?' },
    ],
  },
  ai_workflow_decisions: {
    name: 'Workflow Decision AI',
    role: 'Picks the right path in workflows',
    asks: [
      { title: 'My workflows', prompt: 'Which of my workflows are on right now?' },
      { title: 'Last decisions', prompt: 'What did my workflows do today?' },
      { title: 'Not sure cases', prompt: 'Which enquiries could the AI not sort this week?' },
    ],
  },
  ai_understand_enquiries: {
    name: 'Enquiry AI',
    role: 'Reads every new enquiry',
    asks: [
      { title: 'Today’s enquiries', prompt: 'Summarise the new enquiries from today.' },
      { title: 'Most urgent', prompt: 'Which new leads look most urgent?' },
      { title: 'Sellers', prompt: 'Which recent enquiries are from people who want to sell?' },
    ],
  },
  sale_anniversaries: {
    name: 'Anniversary AI',
    role: 'Past sales worth a call',
    asks: [
      { title: 'This month', prompt: 'Which homes I sold have a sale anniversary this month?' },
      { title: 'Who to call', prompt: 'Who should I call about a sale anniversary first?' },
      { title: 'Write a note', prompt: 'Help me write a short note to a past client on their sale anniversary.' },
    ],
  },
  cold_contacts: {
    name: 'Cold Contact AI',
    role: 'Clients who went quiet',
    asks: [
      { title: 'Gone quiet', prompt: 'Which of my buyers and sellers have gone quiet?' },
      { title: 'Warm one up', prompt: 'Help me write a check-in email to a contact who has gone quiet.' },
      { title: 'Longest quiet', prompt: 'Which contact has gone longest without hearing from me?' },
    ],
  },
  unanswered_emails: {
    name: 'Inbox Follow-up AI',
    role: 'Emails still waiting for you',
    asks: [
      { title: 'Waiting on me', prompt: 'Which client emails are still waiting for my reply?' },
      { title: 'Oldest first', prompt: 'Which unanswered email is the oldest?' },
      { title: 'Draft a reply', prompt: 'Help me reply to my oldest unanswered client email.' },
    ],
  },
  appraisal_follow_ups: {
    name: 'Appraisal Follow-up AI',
    role: 'Appraisals to follow up',
    asks: [
      { title: 'To follow up', prompt: 'Which appraisals need a follow-up?' },
      { title: 'Write the follow-up', prompt: 'Help me write a follow-up after an appraisal.' },
      { title: 'This month', prompt: 'How many appraisals did I do this month?' },
    ],
  },
  repeat_interest: {
    name: 'Repeat Interest AI',
    role: 'People who keep enquiring',
    asks: [
      { title: 'Keen buyers', prompt: 'Who keeps enquiring on my listings?' },
      { title: 'What they like', prompt: 'What kind of homes are my repeat enquirers looking at?' },
      { title: 'Reach out', prompt: 'Help me write to someone who keeps enquiring.' },
    ],
  },
  dashboards: { name: 'Dashboard AI', role: 'Dashboards from your data' },
  agency_performance: {
    name: 'Performance AI',
    role: 'How the agency is doing',
    asks: [
      { title: 'This quarter', prompt: 'How did we do this quarter?' },
      { title: 'Top agents', prompt: 'Which agents had the most sales this year?' },
      { title: 'Leads by source', prompt: 'Where did this month’s leads come from?' },
    ],
  },
  team_activity: {
    name: 'Team Activity AI',
    role: 'What every agent is doing',
    asks: [
      { title: 'Today', prompt: 'What has the team done today?' },
      { title: 'Emails this week', prompt: 'How many emails did each agent send this week?' },
      { title: 'Who is busiest', prompt: 'Which agent has the most open leads?' },
    ],
  },
  knowledge_answers: {
    name: 'Knowledge AI',
    role: 'Answers from your documents',
    asks: [
      { title: 'Ask a procedure', prompt: 'What is our procedure for an open home?' },
      { title: 'Find a document', prompt: 'Find the latest contract documents on my listings.' },
      { title: 'What is in there', prompt: 'Which documents does the knowledge base hold?' },
    ],
  },
  team_meetings: { name: 'Meeting AI', role: 'Meetings with colleagues', connections: ['google_calendar', 'outlook_calendar'] },
  team_management: { name: 'Team Manager AI', role: 'Invites and roles' },
  missed_call_text: {
    name: 'Missed Call AI',
    role: 'Texts back missed callers',
    asks: [
      { title: 'Missed today', prompt: 'Which calls did I miss today?' },
      { title: 'Who got a text', prompt: 'Which missed callers got a text back this week?' },
      { title: 'My number', prompt: 'Is my phone number set up for missed call texts?' },
    ],
  },
  ai_callback: {
    name: 'Callback AI',
    role: 'Calls back missed callers',
    asks: [
      { title: 'Callbacks', prompt: 'Which missed callers did the AI call back this week?' },
      { title: 'What they wanted', prompt: 'What did the people the AI called back need?' },
      { title: 'Calling hours', prompt: 'When does the AI call people back?' },
    ],
  },
});

export type AiAgentDef = {
  /** The Skills card's key: a platform skill's, or `email` / `sms`. */
  key: string;
  /** In the URL: the key with dashes. */
  slug: string;
  name: string;
  role: string;
  /** The Skills card's own: its icon (Material Symbols), group and one line. */
  icon: string;
  group: SkillGroup;
  description: string;
  /** `agency`: reads the whole agency — owners and admins only, as the skill. */
  scope: 'both' | 'agency';
  /** The switches it is made of (one, or a combined card's parts). */
  skills: readonly SkillKey[];
  /** Its ADR 0088 chat; null talks in the everyday chat. */
  chat: OpenChatScope | null;
  /** The assistant / workflow tools whose cards are its work. */
  tools: readonly string[];
  /** The opportunity kinds its skills find. */
  opportunities: readonly OpportunityKind[];
  /** The Live Hub agent its skills belong to, for that agent's tips; null when none of the six holds them. */
  hub: HubAgentKey | null;
  connections: readonly IntegrationProvider[];
  asks: readonly { title: string; prompt: string }[];
};

const COMBO_MEMBERS = new Set<string>(SKILL_COMBOS.flatMap((c) => c.members));

function define(key: string, skills: readonly SkillKey[]): AiAgentDef {
  const named = NAMED[key];
  if (!named) throw new Error(`AI agent ${key} has no name`);
  const has = (skill: string) => (skills as readonly string[]).includes(skill);
  const tools = [
    ...Object.entries(SKILL_OF_TOOL).filter(([, s]) => has(s)).map(([t]) => t),
    ...Object.entries(SKILL_OF_WORKFLOW_STEP).filter(([, s]) => has(s)).map(([t]) => t),
    ...(named.extraTools ?? []),
  ];
  const combo = SKILL_COMBOS.find((c) => c.key === key);
  const first = platformSkill(skills[0]!);
  return {
    key,
    slug: key.replace(/_/g, '-'),
    name: named.name,
    role: named.role,
    icon: combo?.icon ?? first.icon,
    group: first.group,
    description: combo?.description ?? first.description,
    scope: skills.every((s) => platformSkill(s).scope === 'agency') ? 'agency' : 'both',
    skills,
    chat: chatScopeOfSkill(key),
    tools: [...new Set(tools)],
    opportunities: (Object.entries(SKILL_OF_OPPORTUNITY) as [OpportunityKind, SkillKey][]).filter(([, s]) => has(s)).map(([k]) => k),
    hub: HUB_AGENTS.find((a) => skills.some((s) => (a.skills as readonly string[]).includes(s)))?.key ?? null,
    connections: named.connections ?? [],
    asks: named.asks ?? [],
  };
}

/** Every agent, in the Skills page's own order: each combined card where its first part stands, then the rest. */
export const AI_AGENTS: readonly AiAgentDef[] = Object.freeze(
  SKILL_KEYS.flatMap((skill) => {
    const combo = SKILL_COMBOS.find((c) => (c.members as readonly string[])[0] === skill);
    if (combo) return [define(combo.key, combo.members)];
    return COMBO_MEMBERS.has(skill) ? [] : [define(skill, [skill])];
  }),
);

const BY_KEY = new Map(AI_AGENTS.map((a) => [a.key, a]));
const BY_SLUG = new Map(AI_AGENTS.map((a) => [a.slug, a]));

export function aiAgent(key: string): AiAgentDef | null {
  return BY_KEY.get(key) ?? null;
}

export function aiAgentBySlug(slug: string): AiAgentDef | null {
  return BY_SLUG.get(slug) ?? null;
}

/** The agent whose cards a tool makes, if any. */
export function aiAgentOfTool(tool: string): AiAgentDef | null {
  return AI_AGENTS.find((a) => a.tools.includes(tool)) ?? null;
}

/** The agents a holder of the agency's switches, or of their own, has: an agent never sees an Agency-only skill. */
export function aiAgentsFor(holder: 'agency' | 'personal'): readonly AiAgentDef[] {
  return holder === 'agency' ? AI_AGENTS : AI_AGENTS.filter((a) => a.scope !== 'agency');
}

// ── Favourites (ADR 0132): a display choice in one browser, never a permission. ──

export const AI_AGENT_FAVS_COOKIE = 'ai_agent_favs';

/** The cookie's keys: known agents only, no repeats, in the order hearted. Anything else is dropped. */
export function parseAgentFavourites(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const keys = raw.split(',').map((v) => v.trim()).filter((k) => BY_KEY.has(k));
  return [...new Set(keys)];
}

/** The list after one heart: added at the end, or taken out. */
export function toggleAgentFavourite(current: readonly string[], key: string, favourite: boolean): string[] {
  if (!BY_KEY.has(key)) return [...current];
  const rest = current.filter((k) => k !== key);
  return favourite ? [...rest, key] : rest;
}

/** The sidebar shows this many, then "Show more". */
export const MY_AGENTS_SHOWN = 3;
