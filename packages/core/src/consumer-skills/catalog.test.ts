import { describe, expect, it } from 'vitest';
import {
  CONSUMER_SKILL_GROUPS,
  CONSUMER_SKILL_KEYS,
  CONSUMER_SKILL_OF_TOOL,
  CONSUMER_SKILLS,
  consumerSkillBlock,
  consumerSkillDefault,
  consumerSkillOffMessage,
  isConsumerSkillKey,
  isFlaggedOff,
  pausedConsumerSkills,
} from './catalog';

describe('the consumer skill catalog (ADR 0080)', () => {
  it('has the client’s 21 skills and Nearby AI (ADR 0109), each once, each in a known group', () => {
    expect(CONSUMER_SKILLS).toHaveLength(22);
    expect(CONSUMER_SKILLS.map((s) => s.key)).toEqual([...CONSUMER_SKILL_KEYS]);
    for (const s of CONSUMER_SKILLS) expect(CONSUMER_SKILL_GROUPS).toContain(s.group);
  });

  it('defaults a skill that answers to on and one that acts to off (the user, 2026-11-03), except scheduling (the user, 2026-12-16)', () => {
    for (const s of CONSUMER_SKILLS) expect(consumerSkillDefault(s.key), s.key).toBe(s.kind === 'answers' || s.key === 'tasks' || s.key === 'automation');
    expect(consumerSkillDefault('smart_alerts')).toBe(true);
    expect(consumerSkillDefault('property_monitor')).toBe(false);
    expect(consumerSkillDefault('agent_messages')).toBe(false);
  });

  /** A visitor has no switch to turn an `acts` skill on with, so one that works signed out would be on by nobody's choice. */
  it('needs an account for every skill that acts', () => {
    for (const s of CONSUMER_SKILLS.filter((x) => x.kind === 'acts')) expect(s.account).toBe(true);
  });

  it('gives the reason a buyer can do nothing about first', () => {
    const none = new Set<never>();
    // C9 built the last of the 21 (Visual Search is `partial`, early): every skill has a switch now.
    expect(CONSUMER_SKILLS.filter((x) => x.status === 'planned')).toEqual([]);
    expect(consumerSkillBlock('visual_search', undefined, false, none)).toBeNull();
    // An "acts" skill (C8) is off until the buyer switches it on; scheduling is on until they switch it off (ADR 0115).
    expect(consumerSkillBlock('property_monitor', undefined, true, none)).toBe('switched_off');
    expect(consumerSkillBlock('tasks', undefined, true, none)).toBeNull();
    expect(consumerSkillBlock('tasks', false, true, none)).toBe('switched_off');
    expect(consumerSkillBlock('smart_alerts', true, true, new Set(['smart_alerts'] as const))).toBe('paused');
    expect(consumerSkillBlock('smart_alerts', undefined, false, none)).toBe('needs_account');
    expect(consumerSkillBlock('smart_alerts', false, true, none)).toBe('switched_off');
    expect(consumerSkillBlock('smart_alerts', undefined, true, none)).toBeNull();
    expect(consumerSkillBlock('property_search', undefined, false, none)).toBeNull();
    expect(consumerSkillBlock('property_search', false, true, none)).toBe('switched_off');
  });

  it('reads the platform pause, ignoring what is not a skill', () => {
    const on = { NEARBY_PLACES_ENABLED: '1' };
    expect([...pausedConsumerSkills({ ...on, CONSUMER_SKILLS_PAUSED: ' smart_alerts, nope ,buyer_assistant' })]).toEqual(['smart_alerts', 'buyer_assistant']);
    expect(pausedConsumerSkills(on).size).toBe(0);
  });

  it('gates chat tools only by skills that exist, and never the ways to stop something', () => {
    for (const key of Object.values(CONSUMER_SKILL_OF_TOOL)) expect(isConsumerSkillKey(key)).toBe(true);
    expect(CONSUMER_SKILL_OF_TOOL.cancel_schedule).toBeUndefined();
    expect(CONSUMER_SKILL_OF_TOOL.resolve_location).toBeUndefined();
  });

  it('gives every agent something to do in its chat: a tool of its own (the guide itself has all of them)', () => {
    const withTool = new Set(Object.values(CONSUMER_SKILL_OF_TOOL));
    const idle = CONSUMER_SKILLS.filter((s) => s.key !== 'buyer_assistant' && !withTool.has(s.key));
    expect(idle.map((s) => s.key)).toEqual([]);
  });

  it('says where to turn a skill back on', () => {
    expect(consumerSkillOffMessage('smart_alerts', 'switched_off')).toContain('Agents, in the menu');
    expect(consumerSkillOffMessage('smart_alerts', 'needs_account')).toContain('Sign in');
  });
});

describe('a skill behind a platform flag (ADR 0109)', () => {
  it('Nearby AI is off for everyone until NEARBY_PLACES_ENABLED=1, and its tool is gated by it', () => {
    expect(isFlaggedOff('nearby_places', {})).toBe(true);
    expect(isFlaggedOff('nearby_places', { NEARBY_PLACES_ENABLED: 'true' })).toBe(true);
    expect(isFlaggedOff('nearby_places', { NEARBY_PLACES_ENABLED: '1' })).toBe(false);
    expect([...pausedConsumerSkills({})]).toEqual(['nearby_places']);
    expect(consumerSkillBlock('nearby_places', undefined, false, pausedConsumerSkills({}))).toBe('paused');
    expect(consumerSkillBlock('nearby_places', undefined, false, pausedConsumerSkills({ NEARBY_PLACES_ENABLED: '1' }))).toBeNull();
    expect(CONSUMER_SKILL_OF_TOOL.nearby_places).toBe('nearby_places');
    // No other skill has a flag: turning one on must not change what the rest do.
    expect(CONSUMER_SKILLS.filter((s) => isFlaggedOff(s.key, {})).map((s) => s.key)).toEqual(['nearby_places']);
  });
});
