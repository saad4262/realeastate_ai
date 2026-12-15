import { describe, expect, it, vi } from 'vitest';

vi.mock('./db', () => ({ getWebDb: () => ({}) }));
vi.mock('./visitor', () => ({ cookieVisitorId: async () => null }));

const { myAgents } = await import('./sidebar');

const skill = (key: string, name: string, on = true, changedAt: Date | null = null) =>
  ({ key, name, on, changedAt }) as Parameters<typeof myAgents>[0] extends (infer S)[] | null ? S : never;

describe('myAgents', () => {
  const skills = [skill('discovery', 'Discovery AI'), skill('comparison', 'Comparison AI'), skill('opportunities', 'Opportunity AI'), skill('renovation', 'Renovation AI', false)];

  const used = [{ agentKey: null }, { agentKey: 'opportunities' }, { agentKey: 'comparison' }];

  it('puts the most recently used agent first and leaves out what is off', () => {
    expect(myAgents(skills, used).map((a) => a.key)).toEqual(['opportunities', 'comparison', 'discovery']);
  });

  it('puts the hearted ones before the recently used, and an off one stays out', () => {
    expect(myAgents(skills, used, new Set(['discovery', 'comparison', 'renovation'])).map((a) => a.key)).toEqual(['comparison', 'discovery', 'opportunities']);
  });

  it('keeps catalog order when nothing has been used', () => {
    expect(myAgents(skills).map((a) => a.key)).toEqual(['discovery', 'comparison', 'opportunities']);
  });
});
