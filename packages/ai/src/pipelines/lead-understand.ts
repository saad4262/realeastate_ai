import type Anthropic from '@anthropic-ai/sdk';
import { createLlm, tickCall } from '../llm';
import type { Db } from '@repo/db';
import { LEAD_UNDERSTAND_FEATURE, rawUnderstandingSchema, type LeadUnderstander } from '@repo/core/leads';
import { getModel } from '../models';
import { trackAiRunQuietly } from '../usage';
import { LEAD_UNDERSTAND_PROMPT_VERSION, LEAD_UNDERSTAND_SYSTEM } from '../prompts/lead-understand-v1';

/**
 * The model call behind "AI understands" (ADR 0078): one short request, no tools, metered to `ai_run` (#3). The
 * answer is shaped by core's schema here; core then keeps only the facts the enquiry really states.
 */

export type LeadUnderstanderDeps = { apiKey: string; db: Db; client?: Anthropic; env?: NodeJS.ProcessEnv };

export function createLeadUnderstander(deps: LeadUnderstanderDeps): LeadUnderstander {
  const llm = createLlm(deps);
  return async (input) => {
    const model = getModel('skill-agent', deps.env);
    const startedAt = Date.now();
    const response = await llm.complete({
      model,
      maxTokens: Math.min(model.maxTokens, 700),
      system: [{ text: LEAD_UNDERSTAND_SYSTEM, cache: true }],
      messages: [{ role: 'user', content: `TEXT:\n${input.text}` }],
    }, tickCall(input.signal));
    const usage = response.usage;
    await trackAiRunQuietly(deps.db, {
      feature: LEAD_UNDERSTAND_FEATURE,
      model: model.id,
      usage,
      latencyMs: Date.now() - startedAt,
      userId: input.userId ?? undefined,
      agencyId: input.agencyId,
      promptVersion: LEAD_UNDERSTAND_PROMPT_VERSION,
    });
    if (response.stop === 'refusal' || response.stop === 'max_tokens') throw new Error('The model did not answer');
    const text = response.text
      .trim()
      .replace(/^```(?:json)?\s*|\s*```$/g, '');
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error('The answer was not in the expected shape');
    }
    // Degrades field by field (an unknown intent is "not_sure"), never throws on a bad field.
    return rawUnderstandingSchema.parse(raw);
  };
}

/** The understander for this server, or null without a key (or with WORKFLOW_AI=off) — then leads are marked "off". */
export function leadUnderstanderFromEnv(db: Db, env: NodeJS.ProcessEnv = process.env): LeadUnderstander | null {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey || env.WORKFLOW_AI?.trim().toLowerCase() === 'off') return null;
  return createLeadUnderstander({ apiKey, db, env });
}

export { LEAD_UNDERSTAND_PROMPT_VERSION };
