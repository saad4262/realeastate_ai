import type Anthropic from '@anthropic-ai/sdk';
import type { Db } from '@repo/db';
import { SOCIAL_UNDERSTAND_FEATURE, socialIntentAnswerSchema, type SocialClassifier } from '@repo/core/social';
import { createLlm, tickCall } from '../llm';
import { getModel } from '../models';
import { trackAiRunQuietly } from '../usage';
import { SOCIAL_INTENT_PROMPT_VERSION, SOCIAL_INTENT_SYSTEM } from '../prompts/social-intent-v1';

/**
 * The model call behind a social message's intent (ADR 0115): one short request, no tools, metered to ai_run (#3).
 * The answer is a word, shaped by core's schema; an unknown word is "not_sure".
 */
export type SocialClassifierDeps = { apiKey: string; db: Db; client?: Anthropic; env?: NodeJS.ProcessEnv };

export function createSocialClassifier(deps: SocialClassifierDeps): SocialClassifier {
  const llm = createLlm(deps);
  return async (input) => {
    const model = getModel('skill-agent', deps.env);
    const startedAt = Date.now();
    const response = await llm.complete({
      model,
      maxTokens: Math.min(model.maxTokens, 60),
      system: [{ text: SOCIAL_INTENT_SYSTEM, cache: true }],
      messages: [{ role: 'user', content: `TEXT:\n${input.text}` }],
    }, tickCall(input.signal));
    await trackAiRunQuietly(deps.db, {
      feature: SOCIAL_UNDERSTAND_FEATURE,
      model: model.id,
      usage: response.usage,
      latencyMs: Date.now() - startedAt,
      agencyId: input.agencyId,
      promptVersion: SOCIAL_INTENT_PROMPT_VERSION,
    });
    if (response.stop === 'refusal' || response.stop === 'max_tokens') throw new Error('The model did not answer');
    let raw: unknown;
    try {
      raw = JSON.parse(response.text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch {
      throw new Error('The answer was not in the expected shape');
    }
    return socialIntentAnswerSchema.parse(raw);
  };
}

/** The classifier for this server, or null without a key (or with WORKFLOW_AI=off) — then messages are marked "off". */
export function socialClassifierFromEnv(db: Db, env: NodeJS.ProcessEnv = process.env): SocialClassifier | null {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey || env.WORKFLOW_AI?.trim().toLowerCase() === 'off') return null;
  return createSocialClassifier({ apiKey, db, env });
}

export { SOCIAL_INTENT_PROMPT_VERSION };
