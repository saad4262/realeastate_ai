import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import type { HubRecommendation } from '../live-hub/recommendations';
import type { AutomationRow } from '../recurring/list';
import { isOpenChatScope } from '../assistant/chat-scopes';
import { PLATFORM_SKILLS, SKILL_COMBOS, SKILL_OF_OPPORTUNITY, SKILL_OF_TOOL } from '../skill-switches/catalog';
import { combineSkillViews } from '../skill-switches/switches';
import { AI_AGENTS, aiAgent, aiAgentBySlug, aiAgentOfTool, aiAgentsFor, parseAgentFavourites, toggleAgentFavourite } from './catalog';
import { agentScheduledCards, mergeScheduled, remindersFor, routinesFor, scheduledStateOf, sortScheduled, type AgentScheduled } from './intelligence';

const NOW = new Date('2026-12-23T03:00:00Z');
const AG = '11111111-1111-1111-1111-111111111111';
const ME = '22222222-2222-2222-2222-222222222222';

describe('AI agents are the Skills cards (ADR 0132)', () => {
  it('one agent per Skills card, same keys, same order, each with its own name and slug', () => {
    const cards = combineSkillViews(PLATFORM_SKILLS.map((s) => ({ ...s, on: false, changedBy: null, changedAt: null })));
    expect(AI_AGENTS.map((a) => a.key)).toEqual(cards.map((c) => c.key));
    expect(new Set(AI_AGENTS.map((a) => a.name)).size).toBe(AI_AGENTS.length);
    expect(new Set(AI_AGENTS.map((a) => a.slug)).size).toBe(AI_AGENTS.length);
    for (const a of AI_AGENTS) {
      expect(a.slug).toMatch(/^[a-z-]+$/);
      expect(aiAgentBySlug(a.slug)).toBe(a);
      expect(aiAgent(a.key)).toBe(a);
    }
  });

  it('every skill is in exactly one agent; a combined card holds all its parts', () => {
    const skills = AI_AGENTS.flatMap((a) => a.skills);
    expect([...skills].sort()).toEqual(PLATFORM_SKILLS.map((s) => s.key).sort());
    for (const combo of SKILL_COMBOS) expect(aiAgent(combo.key)?.skills).toEqual(combo.members);
  });

  it('a gated tool belongs to the agent of its skill, and no tool to two agents', () => {
    for (const [tool, skill] of Object.entries(SKILL_OF_TOOL)) expect(aiAgentOfTool(tool)?.skills).toContain(skill);
    const tools = AI_AGENTS.flatMap((a) => a.tools);
    expect(new Set(tools).size).toBe(tools.length);
    expect(aiAgent('email')?.tools).toEqual(expect.arrayContaining(['send_email', 'send_template_email', 'draft_email']));
    expect(aiAgent('sms')?.tools).toContain('send_template_sms');
  });

  it('each opportunity kind is one agent’s; a chat is a real ADR 0088 chat; an agent without one brings three asks', () => {
    for (const [kind, skill] of Object.entries(SKILL_OF_OPPORTUNITY)) {
      expect(AI_AGENTS.filter((a) => (a.opportunities as string[]).includes(kind)).map((a) => a.skills)).toEqual([[skill]]);
    }
    for (const a of AI_AGENTS) {
      if (a.chat) expect(isOpenChatScope(a.chat)).toBe(true);
      else expect(a.asks).toHaveLength(3);
    }
    expect(aiAgent('email')?.chat).toBe('email');
    expect(aiAgent('cold_contacts')?.chat).toBeNull();
  });
});

describe('who sees which agents', () => {
  it('an agent console never lists an agency-only agent; the agency console lists them all', () => {
    expect(aiAgentsFor('agency')).toEqual(AI_AGENTS);
    const personal = aiAgentsFor('personal');
    expect(personal.length).toBeGreaterThan(0);
    expect(personal.length).toBeLessThan(AI_AGENTS.length);
    expect(personal.every((a) => a.scope !== 'agency')).toBe(true);
  });
});

describe('favourites cookie', () => {
  it('keeps known agents only, once each, in the order hearted', () => {
    expect(parseAgentFavourites('sms,nope,email,sms, cold_contacts')).toEqual(['sms', 'email', 'cold_contacts']);
    expect(parseAgentFavourites('')).toEqual([]);
    expect(parseAgentFavourites(null)).toEqual([]);
  });

  it('a heart adds at the end, an un-heart takes out, an unknown key changes nothing', () => {
    expect(toggleAgentFavourite(['sms'], 'email', true)).toEqual(['sms', 'email']);
    expect(toggleAgentFavourite(['sms', 'email'], 'sms', true)).toEqual(['email', 'sms']);
    expect(toggleAgentFavourite(['sms', 'email'], 'sms', false)).toEqual(['email']);
    expect(toggleAgentFavourite(['sms'], 'drop_table', true)).toEqual(['sms']);
  });
});

function sched(key: string, state: AgentScheduled['state'], at: string | null): AgentScheduled {
  return { key, source: 'card', id: key, title: key, kind: 'send_email', state, at: at ? new Date(at) : null, runAt: null, card: null, error: null, conversationId: null, editable: false };
}

describe('Scheduled', () => {
  it('a card’s status in the design’s words; a waiting card past its expiry is cancelled', () => {
    expect(scheduledStateOf('proposed', new Date('2026-12-24T00:00:00Z'), NOW)).toBe('awaiting');
    expect(scheduledStateOf('proposed', new Date('2026-12-22T00:00:00Z'), NOW)).toBe('cancelled');
    expect(scheduledStateOf('scheduled', null, NOW)).toBe('scheduled');
    expect(scheduledStateOf('running', null, NOW)).toBe('running');
    expect(scheduledStateOf('done', null, NOW)).toBe('sent');
    expect(scheduledStateOf('failed', null, NOW)).toBe('failed');
    expect(scheduledStateOf('rejected', null, NOW)).toBe('cancelled');
  });

  it('waiting and future first, soonest first; then what happened, newest first', () => {
    const rows = [
      sched('sent-old', 'sent', '2026-12-01T00:00:00Z'),
      sched('later', 'scheduled', '2026-12-30T00:00:00Z'),
      sched('sent-new', 'sent', '2026-12-20T00:00:00Z'),
      sched('soon', 'scheduled', '2026-12-24T00:00:00Z'),
      sched('waits', 'awaiting', '2026-12-22T00:00:00Z'),
    ];
    expect(sortScheduled(rows).map((r) => r.key)).toEqual(['waits', 'soon', 'later', 'sent-new', 'sent-old']);
  });

  it('a routine adds its next run only while on', () => {
    const on = { key: 'recurring:a', name: 'Weekly news', skill: 'Email', state: 'active', nextAt: '2026-12-28T00:00:00.000Z', conversationId: null } as AutomationRow;
    const off = { ...on, key: 'recurring:b', state: 'off' } as AutomationRow;
    const merged = mergeScheduled([], [on, off]);
    expect(merged.map((r) => r.key)).toEqual(['routine:recurring:a']);
    expect(merged[0]?.state).toBe('scheduled');
  });

  it('someone who may not decide cards gets none, and the database is never asked', async () => {
    const db = new Proxy({}, { get: () => { throw new Error('no query expected'); } }) as unknown as Db;
    const noAgency = { userId: ME, agencyId: null, membershipRole: null } as unknown as Actor;
    expect(await agentScheduledCards(db, noAgency, aiAgent('email')!, { now: NOW })).toEqual([]);
    const agent = { userId: ME, agencyId: AG, membershipRole: 'agent' } as unknown as Actor;
    expect(await agentScheduledCards(db, agent, aiAgent('cold_contacts')!, { now: NOW })).toEqual([]);
  });
});

describe('Reminders and Routines', () => {
  const rec = (source: HubRecommendation['source'], kind: string, agent: HubRecommendation['agent']) => ({ id: `${source}:${kind}`, source, kind, agent }) as HubRecommendation;

  it('an opportunity goes to the agent that found it; a tip to the agents of its hub agent', () => {
    const rows = [rec('opportunity', 'cold_contact', 'monitor'), rec('opportunity', 'buyer_match', 'lead'), rec('tip', 'mailbox', 'email'), rec('tip', 'quiet', 'monitor')];
    expect(remindersFor(aiAgent('cold_contacts')!, rows).map((r) => r.id)).toEqual(['opportunity:cold_contact', 'tip:quiet']);
    expect(remindersFor(aiAgent('buyer_matching')!, rows).map((r) => r.id)).toEqual(['opportunity:buyer_match']);
    expect(remindersFor(aiAgent('email')!, rows).map((r) => r.id)).toEqual(['tip:mailbox']);
    expect(remindersFor(aiAgent('dashboards')!, rows)).toEqual([]);
  });

  it('routines are the repeating automations and workflows of the agent’s card, never a one-off task', () => {
    const row = (key: string, source: AutomationRow['source'], skillKey: string | null) => ({ key, source, skillKey }) as AutomationRow;
    const rows = [row('recurring:1', 'recurring', 'email'), row('workflow:2', 'workflow', 'sms'), row('task:3', 'task', 'email'), row('ai_skill:4', 'ai_skill', null), row('recurring:5', 'recurring', 'bulk_email')];
    expect(routinesFor(aiAgent('email')!, rows).map((r) => r.key)).toEqual(['recurring:1', 'recurring:5']);
    expect(routinesFor(aiAgent('sms')!, rows).map((r) => r.key)).toEqual(['workflow:2']);
  });
});
