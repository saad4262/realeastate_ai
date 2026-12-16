import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import type { Db } from '@repo/db';
import { SOCIAL_CAPTION_FEATURE, type CaptionDrafter } from '@repo/core/social';
import { createLlm } from '../llm';
import { getModel } from '../models';
import { trackAiRunQuietly } from '../usage';
import { SOCIAL_CAPTION_PROMPT_VERSION, SOCIAL_CAPTION_SYSTEM } from '../prompts/social-caption-v1';

/**
 * The model call behind "Draft with AI" in the post composer (ADR 0117): one request, no tools, metered to ai_run
 * (#3) as social:caption. The answer is shaped here; core then checks every figure against the facts it sent.
 */
const answerSchema = z.object({ caption: z.string().trim().min(1).max(2200) }).strict();

export type SocialCaptionDeps = { apiKey: string; db: Db; client?: Anthropic; env?: NodeJS.ProcessEnv };

export function createSocialCaptionDrafter(deps: SocialCaptionDeps): CaptionDrafter {
  const llm = createLlm(deps);
  return async (input) => {
    const model = getModel('skill-agent', deps.env);
    const startedAt = Date.now();
    const user = [
      `PLATFORMS: ${input.platforms.join(', ') || 'not chosen yet'}`,
      `FACTS:\n${input.facts.length ? input.facts.map((f) => `- ${f}`).join('\n') : '- (none: write from the note)'}`,
      input.instruction ? `NOTE:\n${input.instruction}` : null,
    ].filter(Boolean).join('\n\n');
    const response = await llm.complete({
      model,
      maxTokens: Math.min(model.maxTokens, 700),
      system: [{ text: SOCIAL_CAPTION_SYSTEM, cache: true }],
      messages: [{ role: 'user', content: user }],
    });
    await trackAiRunQuietly(deps.db, {
      feature: SOCIAL_CAPTION_FEATURE,
      model: model.id,
      usage: response.usage,
      latencyMs: Date.now() - startedAt,
      agencyId: input.agencyId,
      userId: input.userId,
      promptVersion: SOCIAL_CAPTION_PROMPT_VERSION,
    });
    if (response.stop === 'refusal' || response.stop === 'max_tokens') throw new Error('The model did not answer');
    let raw: unknown;
    try {
      raw = JSON.parse(response.text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch {
      throw new Error('The answer was not in the expected shape');
    }
    return answerSchema.parse(raw);
  };
}

/** The drafter for this server, or null without a key — then the button says the AI is not set up. */
export function socialCaptionDrafterFromEnv(db: Db, env: NodeJS.ProcessEnv = process.env): CaptionDrafter | null {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  return apiKey ? createSocialCaptionDrafter({ apiKey, db, env }) : null;
}

export { SOCIAL_CAPTION_PROMPT_VERSION };
