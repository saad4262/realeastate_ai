import type Anthropic from '@anthropic-ai/sdk';
import { consumerSkill, isConsumerSkillKey, SCHEDULING_SKILLS, type ConsumerSkillKey } from '@repo/core/consumer-skills/catalog';
import { createLlm, type LlmResult } from '../llm';
import { getModel } from '../models';
import { AGENT_SCOPE_PROMPT_VERSION, AGENT_SCOPE_SYSTEM } from '../prompts/agent-scope-v1';

/** The `ai_run` feature this call is metered under. */
export const AGENT_SCOPE_FEATURE = 'agent:scope';

/** Whose work it is when it is not this agent's: another agent, Scheduled tasks, or New search (which does everything). */
export type OtherWork = { to: ConsumerSkillKey | 'scheduled' | 'guide' };

export type AgentScopeInput = {
  apiKey: string;
  client?: Anthropic;
  env?: NodeJS.ProcessEnv;
  agent: ConsumerSkillKey;
  message: string;
  turns: readonly { role: 'user' | 'assistant'; text: string }[];
  signal?: AbortSignal;
  track: (row: { feature: string; model: string; usage: LlmResult['usage']; latencyMs: number; promptVersion: string }) => Promise<unknown> | unknown;
};

/** One word back: null when it is this agent's own work. Anything the model was not asked to say counts as its own. Pure. */
export function readScope(agent: ConsumerSkillKey, answer: string): OtherWork | null {
  const word = answer.trim().toLowerCase().replace(/[^a-z_]/g, '');
  if (word === 'guide' || word === 'buyer_assistant' || word === 'property_search') return agent === 'property_search' && word === 'property_search' ? null : { to: 'guide' };
  if (!isConsumerSkillKey(word) || word === agent) return null;
  if (SCHEDULING_SKILLS.has(word)) return SCHEDULING_SKILLS.has(agent) ? null : { to: 'scheduled' };
  return { to: word };
}

/** Whose work this message is (ADR 0122). One short call on the small model; throws when it could not be asked. */
export async function agentScope(input: AgentScopeInput): Promise<OtherWork | null> {
  const model = getModel('skill-summary', input.env);
  const startedAt = Date.now();
  const earlier = input.turns.slice(-4).map((t) => `${t.role === 'user' ? 'PERSON' : 'REPLY'}: ${t.text.slice(0, 300)}`);
  const response = await createLlm(input).complete(
    {
      model,
      maxTokens: Math.min(model.maxTokens, 20),
      system: [{ text: AGENT_SCOPE_SYSTEM, cache: true }],
      messages: [{ role: 'user', content: `AGENT: ${input.agent}\n\n${earlier.length ? `${earlier.join('\n')}\n\n` : ''}LATEST: ${input.message}` }],
    },
    input.signal ? { signal: input.signal } : undefined,
  );
  await input.track({ feature: AGENT_SCOPE_FEATURE, model: model.id, usage: response.usage, latencyMs: Date.now() - startedAt, promptVersion: AGENT_SCOPE_PROMPT_VERSION });
  return readScope(input.agent, response.text);
}

/** The refusal, the same words every time, and the button that takes the question to the right chat. Pure. */
export function handOver(agent: ConsumerSkillKey, other: OtherWork, message: string): { text: string; link: { href: string; label: string } } {
  // Scheduled tasks is not an agent to the buyer: it says what it does instead of a name.
  const no = SCHEDULING_SKILLS.has(agent) ? "I can't help with that here. I only set up things that run by themselves." : `I can't help with that here. I'm ${consumerSkill(agent).name} and I only do my own work.`;
  const ask = `ask=${encodeURIComponent(message)}`;
  if (other.to === 'guide') return { text: `${no} New search can do it.`, link: { href: `/chat?${ask}`, label: 'Ask New search' } };
  if (other.to === 'scheduled') return { text: `${no} Scheduled tasks can do it.`, link: { href: `/chat?agent=tasks&${ask}`, label: 'Open Scheduled tasks' } };
  const name = consumerSkill(other.to).name;
  return { text: `${no} That is ${name}'s job.`, link: { href: `/chat?agent=${other.to}&${ask}`, label: `Ask ${name}` } };
}
