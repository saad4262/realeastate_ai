import type Anthropic from '@anthropic-ai/sdk';
import { createLlm, tickCall } from '../llm';
import { z } from 'zod';
import type { Db } from '@repo/db';
import { WORKFLOW_DECIDE_FEATURE, type WorkflowDecider } from '@repo/core/workflows';
import { getModel } from '../models';
import { trackAiRunQuietly } from '../usage';
import { WORKFLOW_DECIDE_PROMPT_VERSION, WORKFLOW_DECIDE_SYSTEM } from '../prompts/workflow-decide-v1';

/**
 * The model call behind "AI decides" (ADR 0067): one short request, no tools, metered to `ai_run` (#3), the
 * answer shaped by zod here and checked against the workflow's own labels by core.
 */

const answerSchema = z.object({ choice: z.string().trim().min(1).max(60).nullable(), reason: z.string().trim().max(400) }).strict();

export type WorkflowDeciderDeps = { apiKey: string; db: Db; client?: Anthropic; env?: NodeJS.ProcessEnv };

export function createWorkflowDecider(deps: WorkflowDeciderDeps): WorkflowDecider {
  const llm = createLlm(deps);
  return async (input) => {
    const model = getModel('skill-agent', deps.env);
    const startedAt = Date.now();
    const response = await llm.complete({
      model,
      maxTokens: Math.min(model.maxTokens, 300),
      system: [{ text: WORKFLOW_DECIDE_SYSTEM, cache: true }],
      messages: [{ role: 'user', content: `QUESTION: ${input.question}\n\nCHOICES: ${JSON.stringify(input.choices)}\n\nTEXT:\n${input.text}` }],
    }, tickCall(input.signal));
    const usage = response.usage;
    await trackAiRunQuietly(deps.db, {
      feature: WORKFLOW_DECIDE_FEATURE,
      model: model.id,
      usage,
      latencyMs: Date.now() - startedAt,
      userId: input.userId,
      agencyId: input.agencyId,
      promptVersion: WORKFLOW_DECIDE_PROMPT_VERSION,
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
    const out = answerSchema.safeParse(raw);
    if (!out.success) throw new Error('The answer was not in the expected shape');
    return out.data;
  };
}

/** The decider for this server, or null without a key (or with WORKFLOW_AI=off) — then every decision is "Not sure". */
export function workflowDeciderFromEnv(db: Db, env: NodeJS.ProcessEnv = process.env): WorkflowDecider | null {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey || env.WORKFLOW_AI?.trim().toLowerCase() === 'off') return null;
  return createWorkflowDecider({ apiKey, db, env });
}

export { WORKFLOW_DECIDE_PROMPT_VERSION };
