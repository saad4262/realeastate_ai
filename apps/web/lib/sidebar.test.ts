import { describe, expect, it, vi } from 'vitest';

vi.mock('./db', () => ({ getWebDb: () => ({}) }));
vi.mock('./visitor', () => ({ cookieVisitorId: async () => null }));

const { myAgents } = await import('./sidebar');

const skill = (key: string, name: string, on = true, changedAt: Date | null = null) =>
  ({ key, name, on, changedAt }) as Parameters<typeof myAgents>[0] extends (infer S)[] | null ? S : never;

describe('myAgents', () => {
  const skills = [skill('discovery', 'Discovery AI'), skill('comparison', 'Comparison AI'), skill('opportunities', 'Opportunity AI'), skill('renovation', 'Renovation AI', false)];

  it('puts the most recently used agent first and leaves out what is off', () => {
    const threads = [{ title: 'Family homes in Pakenham' }, { title: 'Ask Opportunity AI: price drops' }, { title: 'Ask Comparison AI: two homes' }];
    expect(myAgents(skills, threads).map((a) => a.key)).toEqual(['opportunities', 'comparison', 'discovery']);
  });

  it('keeps catalog order when nothing has been used', () => {
    expect(myAgents(skills).map((a) => a.key)).toEqual(['discovery', 'comparison', 'opportunities']);
  });
});
