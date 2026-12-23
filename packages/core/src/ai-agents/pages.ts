import type { Db } from '@repo/db';
import { LEGACY_CHAT_SCOPES } from '../assistant/chat-scopes';
import { listAssistantConversations } from '../assistant/conversations';
import { listIntegrationSlots } from '../integrations/accounts';
import { hubConnections, type HubConnection } from '../live-hub/workforce';
import { can, type Actor } from '../permissions';
import type { SwitchHolder } from '../skill-switches/catalog';
import { combineSkillViews, listSkillSwitches, skillIsUsable, SkillSwitchError } from '../skill-switches/switches';
import { agencyTimeZone } from '../widgets/registry';
import { aiAgentsFor, type AiAgentDef } from './catalog';
import { agentIntelligence, agentReminders, agentRoutines, agentScheduledCards, agentUpcoming, mergeScheduled, type AgentIntelligence } from './intelligence';

/** An agent as its card shows it: the catalog's, with its switch as this person holds it. */
export type AgentCard = AiAgentDef & {
  on: boolean;
  /** On, and — an agent's `pair` skill — the agency has it on too: it really runs. */
  usable: boolean;
  /** An agent's `pair` skill: is the agency's switch on? */
  agencyOn: boolean | null;
  level: 'auto' | 'approval';
  needs: string | null;
};

export type AgentCards = { holder: SwitchHolder; mayManage: boolean; agents: AgentCard[] };

/**
 * The directory (ADR 0132): every agent this person may see — Skills' own list and switches, so an agent never sees an
 * Agency-only skill. Null: no access to Skills. One read of the switches.
 */
export async function listAgentCards(db: Db, actor: Actor): Promise<AgentCards | null> {
  const switches = await listSkillSwitches(db, actor).catch((err: unknown) => {
    if (err instanceof SkillSwitchError) return null;
    throw err;
  });
  if (!switches) return null;
  const cards = new Map(combineSkillViews(switches.skills).map((c) => [c.key, c]));
  const resource = { type: 'skill_switch', agencyId: actor.agencyId as string, ...(switches.holder === 'personal' ? { ownerId: actor.userId } : {}) };
  return {
    holder: switches.holder,
    mayManage: can(actor, 'skill_switch:manage', resource),
    agents: aiAgentsFor(switches.holder).flatMap((a) => {
      const c = cards.get(a.key);
      if (!c) return [];
      return [{ ...a, on: c.on, usable: skillIsUsable(c, switches.holder), agencyOn: c.pair && switches.holder === 'personal' ? Boolean(c.agencyOn) : null, level: c.level, needs: c.needs ?? null }];
    }),
  };
}

export type AgentWorkspace = {
  agent: AgentCard;
  mayManage: boolean;
  connections: HubConnection[];
  /** This person's newest chat in the agent's ADR 0088 chat, to reopen; null for the everyday chat's agents. */
  latestChatId: string | null;
  intelligence: AgentIntelligence;
  /** The agency's clock, for every time shown. */
  timeZone: string;
};

/** One agent's page: its card, its accounts, its last chat and its four sections, side by side. Null: not theirs to see. */
export async function agentWorkspace(db: Db, actor: Actor, slug: string, now = new Date()): Promise<AgentWorkspace | null> {
  const list = await listAgentCards(db, actor);
  const agent = list?.agents.find((a) => a.slug === slug);
  if (!list || !agent) return null;
  const scopes = agent.chat ? [agent.chat, ...Object.entries(LEGACY_CHAT_SCOPES).filter(([, to]) => to === agent.chat).map(([from]) => from)] : [];
  const [slots, chats, intelligence, timeZone] = await Promise.all([
    agent.connections.length ? listIntegrationSlots(db, actor, now).catch(() => []) : Promise.resolve([]),
    scopes.length ? listAssistantConversations(db, actor, now, 1, { chatScopes: scopes }).catch(() => []) : Promise.resolve([]),
    agentIntelligence(db, actor, agent, { now }),
    agencyTimeZone(db, actor.agencyId as string),
  ]);
  return { agent, mayManage: list.mayManage, connections: hubConnections(agent.connections, slots), latestChatId: chats[0]?.id ?? null, intelligence, timeZone };
}

export const AGENT_SECTIONS = ['upcoming', 'scheduled', 'reminders', 'routines'] as const;
export type AgentSection = (typeof AGENT_SECTIONS)[number];

export type AgentSectionView = { agent: AgentCard; mayManage: boolean; timeZone: string } & Partial<AgentIntelligence>;

/** One section's View All page: only that section's readers (Scheduled also reads the routines, for their next runs). */
export async function agentSectionView(db: Db, actor: Actor, slug: string, section: AgentSection, now = new Date()): Promise<AgentSectionView | null> {
  const list = await listAgentCards(db, actor);
  const agent = list?.agents.find((a) => a.slug === slug);
  if (!list || !agent) return null;
  const base = { agent, mayManage: list.mayManage };
  const tz = agencyTimeZone(db, actor.agencyId as string);
  if (section === 'upcoming') {
    const [upcoming, timeZone] = await Promise.all([agentUpcoming(db, actor, { limit: 100, now }), tz]);
    return { ...base, timeZone, upcoming };
  }
  if (section === 'reminders') {
    const [reminders, timeZone] = await Promise.all([agentReminders(db, actor, agent, { now }), tz]);
    return { ...base, timeZone, reminders };
  }
  if (section === 'routines') {
    const [routines, timeZone] = await Promise.all([agentRoutines(db, actor, agent), tz]);
    return { ...base, timeZone, routines };
  }
  const [cards, routines, timeZone] = await Promise.all([agentScheduledCards(db, actor, agent, { now, limit: 100 }), agentRoutines(db, actor, agent), tz]);
  return { ...base, timeZone, scheduled: mergeScheduled(cards, routines), routines };
}
