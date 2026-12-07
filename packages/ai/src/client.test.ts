import type Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { usageOf } from './client';

describe('usageOf', () => {
  it('maps every count the API reports', () => {
    expect(
      usageOf({ input_tokens: 120, output_tokens: 30, cache_creation_input_tokens: 400, cache_read_input_tokens: 2000 }),
    ).toEqual({ inputTokens: 120, outputTokens: 30, cacheCreationInputTokens: 400, cacheReadInputTokens: 2000 });
  });

  it('keeps a reported zero', () => {
    expect(usageOf({ input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 })).toEqual({
      inputTokens: 1,
      outputTokens: 1,
      cacheCreationInputTokens: 0,
      cacheReadInputTokens: 0,
    });
  });

  it('leaves out a cache count the API left null or absent, so the row stores null rather than 0', () => {
    const fromNull = usageOf({ input_tokens: 5, output_tokens: 2, cache_creation_input_tokens: null, cache_read_input_tokens: null });
    expect(fromNull).toEqual({ inputTokens: 5, outputTokens: 2 });
    expect('cacheReadInputTokens' in fromNull).toBe(false);
    expect('cacheCreationInputTokens' in usageOf({ input_tokens: 5, output_tokens: 2 })).toBe(false);
  });

  it('takes both the Message and the BetaMessage usage without a cast', () => {
    const plain = { input_tokens: 1, output_tokens: 1 } as Anthropic.Usage;
    const beta = { input_tokens: 1, output_tokens: 1 } as Anthropic.Beta.BetaUsage;
    expect(usageOf(plain)).toEqual(usageOf(beta));
  });
});
