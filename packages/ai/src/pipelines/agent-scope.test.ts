import { describe, expect, it, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { AGENT_SCOPE_SYSTEM } from '../prompts/agent-scope-v1';
import { AGENT_SCOPE_FEATURE, agentScope, handOver, readScope } from './agent-scope';

/** ADR 0115: whose work a message is, asked before an agent answers. Never the network. */

function fake(text: string) {
  const calls: { system: { text: string }[]; messages: { content: string }[]; max_tokens: number }[] = [];
  const client = { messages: { create: async (req: (typeof calls)[number]) => (calls.push(req), { content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 3 } }) } } as unknown as Anthropic;
  return { client, calls };
}

describe('whose work a message is', () => {
  it('reads one word back; its own work, or a word it was never offered, stays with the agent', () => {
    expect(readScope('discovery', 'renovation')).toEqual({ to: 'renovation' });
    expect(readScope('discovery', ' "Renovation".\n')).toEqual({ to: 'renovation' });
    expect(readScope('discovery', 'own')).toBeNull();
    expect(readScope('discovery', 'discovery')).toBeNull();
    expect(readScope('discovery', 'I think this is about renovation')).toBeNull();
    expect(readScope('discovery', 'guide')).toEqual({ to: 'guide' });
    expect(readScope('discovery', 'property_search')).toEqual({ to: 'guide' });
    expect(readScope('property_search', 'property_search')).toBeNull();
  });

  it('the three scheduling skills are one place: Scheduled tasks, and never another agent to itself', () => {
    for (const k of ['tasks', 'automation', 'smart_alerts'] as const) {
      expect(readScope('renovation', k)).toEqual({ to: 'scheduled' });
      expect(readScope('tasks', k)).toBeNull();
    }
  });

  it('sends the agent, the last four turns and the message on the small model, and is metered as its own feature', async () => {
    const { client, calls } = fake('renovation');
    const track = vi.fn();
    const turns = Array.from({ length: 6 }, (_, i) => ({ role: i % 2 ? ('assistant' as const) : ('user' as const), text: `turn ${i}` }));
    expect(await agentScope({ apiKey: 'k', client, env: {} as NodeJS.ProcessEnv, agent: 'discovery', message: 'i want to plan for renovation in this chat', turns, track })).toEqual({ to: 'renovation' });
    expect(calls[0]!.system[0]!.text).toBe(AGENT_SCOPE_SYSTEM);
    expect(calls[0]!.messages[0]!.content).toBe('AGENT: discovery\n\nPERSON: turn 2\nREPLY: turn 3\nPERSON: turn 4\nREPLY: turn 5\n\nLATEST: i want to plan for renovation in this chat');
    expect(calls[0]!.max_tokens).toBeLessThanOrEqual(20);
    expect(track).toHaveBeenCalledWith(expect.objectContaining({ feature: AGENT_SCOPE_FEATURE, model: expect.stringMatching(/haiku/) }));
  });

  it('hands over with fixed words and a button that carries the question', () => {
    const out = handOver('discovery', { to: 'renovation' }, 'plan my kitchen & bath');
    expect(out.text).toBe("I can't help with that here. I'm Discovery AI and I only do my own work. That is Renovation AI's job.");
    expect(out.link).toEqual({ href: '/chat?agent=renovation&ask=plan%20my%20kitchen%20%26%20bath', label: 'Ask Renovation AI' });
    expect(handOver('discovery', { to: 'guide' }, 'x').link.href).toBe('/chat?ask=x');
    expect(handOver('discovery', { to: 'scheduled' }, 'x').link.href).toBe('/chat?agent=tasks&ask=x');
  });
});
