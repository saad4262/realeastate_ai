import type Anthropic from '@anthropic-ai/sdk';
import { createLlm } from '../llm';
import type { Db } from '@repo/db';
import { FLOORPLAN_FEATURE, type FloorplanReader } from '@repo/core/media';
import { getModel } from '../models';
import { trackAiRunQuietly } from '../usage';
import { FLOORPLAN_PROMPT_VERSION, FLOORPLAN_SYSTEM } from '../prompts/floorplan-v1';

/**
 * The model behind a floorplan's room names (ADR 0080, C9 decision 3): one image, no tools, the summary tier, metered
 * to `ai_run` (#3). Returns the answer unparsed — core's strict schema decides, so a size or a count refuses it whole.
 */
export type FloorplanDeps = { apiKey: string; db: Db; client?: Anthropic; env?: NodeJS.ProcessEnv };

export function createFloorplanReader(deps: FloorplanDeps): FloorplanReader {
  const llm = createLlm(deps);
  return async ({ imageUrl, agencyId }) => {
    const model = getModel('skill-summary', deps.env);
    const startedAt = Date.now();
    const response = await llm.complete({
      model,
      maxTokens: Math.min(model.maxTokens, 300),
      system: [{ text: FLOORPLAN_SYSTEM, cache: true }],
      messages: [{ role: 'user', content: [{ type: 'image', source: { kind: 'url', url: imageUrl } }, { type: 'text', text: 'The floorplan.' }] }],
    });
    const usage = response.usage;
    await trackAiRunQuietly(deps.db, { feature: FLOORPLAN_FEATURE, model: model.id, usage, latencyMs: Date.now() - startedAt, agencyId, promptVersion: FLOORPLAN_PROMPT_VERSION });
    // Paid and final: an answer core's schema refuses, so the plan is marked read and never sent again.
    if (response.stop === 'refusal' || response.stop === 'max_tokens') return { refused: true };
    const text = response.text
      .trim()
      .replace(/^```(?:json)?\s*|\s*```$/g, '');
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return { unreadable: true };
    }
  };
}

/** The reader for this server, or null without a key (or with CONSUMER_AI=off): floorplans then show without room names. */
export function floorplanReaderFromEnv(db: Db, env: NodeJS.ProcessEnv = process.env): FloorplanReader | null {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey || env.CONSUMER_AI?.trim().toLowerCase() === 'off') return null;
  return createFloorplanReader({ apiKey, db, env });
}

export { FLOORPLAN_PROMPT_VERSION };
