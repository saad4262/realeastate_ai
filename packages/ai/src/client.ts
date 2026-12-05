import Anthropic from '@anthropic-ai/sdk';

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
