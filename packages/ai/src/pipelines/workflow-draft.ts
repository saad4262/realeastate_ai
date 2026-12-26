import type Anthropic from '@anthropic-ai/sdk';
import { createLlm, tickCall } from '../llm';
import { z } from 'zod';
import type { Db } from '@repo/db';
import type { DraftWriter } from '@repo/core/workflows';
import { getModel } from '../models';
import { trackAiRunQuietly } from '../usage';
import { WORKFLOW_DRAFT_PROMPT_VERSION, WORKFLOW_DRAFT_SYSTEM } from '../prompts/workflow-draft-v1';

/**
 * The model call behind a workflow's `draft_email` step (ADR 0041 D1): one request, no tools, metered
 * to `ai_run` (#3). It returns a subject and a body, checked by zod; core makes them a DRAFT card the
 * agent approves word for word, with every figure listed. Nothing here sends.
 */

const draftSchema = z.object({ subject: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(5000) }).strict();

export type WorkflowDraftDeps = {
  apiKey: string;
  db: Db;
  /** Test seam: a fake client never reaches the network. */
  client?: Anthropic;
  env?: NodeJS.ProcessEnv;
};

export function createWorkflowDraftWriter(deps: WorkflowDraftDeps): DraftWriter {
  const llm = createLlm(deps);
  return async (input) => {
    // The skills' agent tier: a short piece of writing for a person to check.
    const model = getModel('skill-agent', deps.env);
    const user = [
      'INSTRUCTIONS:',
      input.instructions.slice(0, 1000),
      '',
      'FACTS:',
      JSON.stringify({
        contact_name: input.facts.contactName,
        contact_first_name: input.facts.contactFirstName,
        agent_name: input.facts.agentName,
        agency_name: input.facts.agencyName,
        ...(input.facts.listingAddress ? { listing_address: input.facts.listingAddress } : {}),
      }),
    ].join('\n');
    const startedAt = Date.now();
    const response = await llm.complete({
      model,
      maxTokens: Math.min(model.maxTokens, 1500),
      system: [{ text: WORKFLOW_DRAFT_SYSTEM, cache: true }],
      messages: [{ role: 'user', content: user }],
      // Up to 1500 tokens of writing needs longer than a classification; no retry, so one draft stays under the tick.
    }, tickCall(undefined, 30_000, 0));
    const usage = response.usage;
    await trackAiRunQuietly(deps.db, {
      feature: 'workflow:draft_email',
      model: model.id,
      usage,
      latencyMs: Date.now() - startedAt,
      userId: input.userId,
      agencyId: input.agencyId,
      promptVersion: WORKFLOW_DRAFT_PROMPT_VERSION,
    });
    if (response.stop === 'refusal' || response.stop === 'max_tokens') throw new Error('The model did not write a draft');
    const text = response.text
      .trim()
      .replace(/^```(?:json)?\s*|\s*```$/g, '');
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('The draft was not in the expected shape');
    }
    const out = draftSchema.safeParse(parsed);
    if (!out.success) throw new Error('The draft was not in the expected shape');
    return out.data;
  };
}

/** The writer for this server, or null without a key — then a draft step says no draft was written. */
export function workflowDraftWriterFromEnv(db: Db, env: NodeJS.ProcessEnv = process.env): DraftWriter | null {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  return apiKey ? createWorkflowDraftWriter({ apiKey, db, env }) : null;
}

export { WORKFLOW_DRAFT_PROMPT_VERSION };
