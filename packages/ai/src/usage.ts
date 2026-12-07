import { aiRun, type DbOrTx } from '@repo/db';
import { costUsd, isPricedModel, type TokenUsage } from './models';

/**
 * Every LLM call writes a row here. Non-negotiable #3.
 *
 * One row per API request, not per conversational turn: a turn that calls a
 * tool is two requests with two different token counts, and averaging them
 * away is how a feature's real cost becomes unknowable. `entityId` correlates
 * the requests that belonged to one turn.
 */
export type AiRunInput = {
  feature: string;
  model: string;
  usage: TokenUsage;
  latencyMs: number;
  /** Correlates the several requests that made up one turn. */
  entityId?: string;
  /**
   * Whose call this was, when there is a whose.
   *
   * Null for the consumer chat, which is anonymous. Set by the scheduler, so
   * `checkAiBudget` can answer "how much has this account cost today" — a
   * question `entityId` cannot answer, because it identifies a turn.
   */
  userId?: string;
  /** The agency the call was made for — the assistant's per-agency cap sums on it (ADR 0025). */
  agencyId?: string;
  promptVersion: string;
  /** Which console chat this request came from (ADR 0088). */
  chatScope?: string | null;
};

const warnedUnpriced = new Set<string>();

/**
 * costUsd answers 0 for a model with no price, on purpose, so a lagging price table cannot take a
 * route down. The row is still written; this makes the $0 visible in the server log, once per model
 * per process, rather than only on the ai-cost page.
 */
function warnIfUnpriced(model: string, usage: TokenUsage): void {
  if (isPricedModel(model) || warnedUnpriced.has(model)) return;
  const tokens = usage.inputTokens + usage.outputTokens + (usage.cacheCreationInputTokens ?? 0) + (usage.cacheReadInputTokens ?? 0);
  if (tokens === 0) return;
  warnedUnpriced.add(model);
  console.warn(`[ai] model "${model}" has no price in packages/ai/src/models.ts: its ai_run rows record $0`);
}

export async function trackAiRun(db: DbOrTx, input: AiRunInput): Promise<void> {
  warnIfUnpriced(input.model, input.usage);
  await db.insert(aiRun).values({
    feature: input.feature,
    model: input.model,
    inputTokens: input.usage.inputTokens,
    outputTokens: input.usage.outputTokens,
    costUsd: String(costUsd(input.model, input.usage)),
    latencyMs: input.latencyMs,
    entityId: input.entityId ?? null,
    userId: input.userId ?? null,
    agencyId: input.agencyId ?? null,
    promptVersion: input.promptVersion,
    chatScope: input.chatScope ?? null,
    cacheReadTokens: input.usage.cacheReadInputTokens ?? null,
    cacheWriteTokens: input.usage.cacheCreationInputTokens ?? null,
  });
}

/**
 * The same thing, for a caller that must not fail because metering failed.
 *
 * A visitor who asked about a house should still get their answer when the
 * accounting insert times out. The failure is reported to the server log and
 * swallowed — deliberately, because the alternative is a chat that breaks for
 * a reason that has nothing to do with the chat.
 */
export async function trackAiRunQuietly(db: DbOrTx, input: AiRunInput): Promise<void> {
  try {
    await trackAiRun(db, input);
  } catch (err) {
    console.error('[ai] failed to record ai_run', err instanceof Error ? err.message : err);
  }
}
