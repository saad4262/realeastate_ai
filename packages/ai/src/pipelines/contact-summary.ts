import type Anthropic from '@anthropic-ai/sdk';
import { createLlm } from '../llm';
import type { Db } from '@repo/db';
import { CONTACT_SUMMARY_FEATURE, type ContactSummarizer } from '@repo/core/contacts';
import { getModel } from '../models';
import { trackAiRunQuietly } from '../usage';
import { CONTACT_SUMMARY_PROMPT_VERSION, CONTACT_SUMMARY_V1 } from '../prompts/contact-summary-v1';
import { findFigures, findOffBrief } from './alert-summary';

/**
 * The model call behind a profile's summary (ADR 0083): one request, no tools, metered to `ai_run` (#3). An answer with a
 * figure, or one that steps out of the brief, is rejected here, not trimmed: core shows nothing and says so (#4).
 */

export type ContactSummaryDeps = {
  apiKey: string;
  db: Db;
  /** Test seam: a fake client never reaches the network. */
  client?: Anthropic;
  env?: NodeJS.ProcessEnv;
};

const MAX_TOKENS = 300;

export function createContactSummarizer(deps: ContactSummaryDeps): ContactSummarizer {
  const llm = createLlm(deps);
  return async ({ lines, agencyId, userId }) => {
    const model = getModel('skill-agent', deps.env);
    const startedAt = Date.now();
    const response = await llm.complete({
      model,
      maxTokens: Math.min(model.maxTokens, MAX_TOKENS),
      system: [{ text: CONTACT_SUMMARY_V1, cache: true }],
      messages: [{ role: 'user', content: `HISTORY:\n${lines.join('\n')}` }],
    });
    const usage = response.usage;
    await trackAiRunQuietly(deps.db, {
      feature: CONTACT_SUMMARY_FEATURE,
      model: model.id,
      usage,
      latencyMs: Date.now() - startedAt,
      userId,
      agencyId,
      promptVersion: CONTACT_SUMMARY_PROMPT_VERSION,
    });
    if (response.stop === 'refusal' || response.stop === 'max_tokens') return { text: null, rejected: response.stop };
    const text = response.text
      .trim();
    if (!text) return { text: null, rejected: 'empty' };
    const bad = findFigures(text) ?? findOffBrief(text) ?? (text.includes('[figure]') ? 'the mask' : null);
    return bad ? { text: null, rejected: bad } : { text };
  };
}

export function contactSummarizerFromEnv(db: Db, env: NodeJS.ProcessEnv = process.env): ContactSummarizer | null {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey || env.CONTACT_SUMMARY_AI?.trim().toLowerCase() === 'off') return null;
  return createContactSummarizer({ apiKey, db, env });
}

export { CONTACT_SUMMARY_PROMPT_VERSION };
