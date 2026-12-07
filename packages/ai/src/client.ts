import Anthropic from '@anthropic-ai/sdk';
import type { TokenUsage } from './models';

/**
 * The one place an Anthropic client is built. Every pipeline asks here, so a
 * change of provider starts in one file rather than twenty.
 *
 * Only the key, on purpose: the SDK's own defaults (2 retries with backoff on
 * 408/409/429/5xx, a 10 minute timeout — @anthropic-ai/sdk 0.128.0) are what
 * every route has always run on. A route that needs otherwise passes request
 * options per call, as import-assist does.
 */
export function anthropicClient(apiKey: string): Anthropic {
  return new Anthropic({ apiKey });
}

/** The usage block of a Message or a BetaMessage: structural, so both fit without a cast. */
type AnthropicUsage = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

/**
 * What one Anthropic response used, in the shape ai_run meters. A cache count the API
 * leaves null is left out, so the row stores null for "not reported" rather than 0.
 */
export function usageOf(u: AnthropicUsage): TokenUsage {
  return {
    inputTokens: u.input_tokens,
    outputTokens: u.output_tokens,
    ...(u.cache_creation_input_tokens != null ? { cacheCreationInputTokens: u.cache_creation_input_tokens } : {}),
    ...(u.cache_read_input_tokens != null ? { cacheReadInputTokens: u.cache_read_input_tokens } : {}),
  };
}
