import type Anthropic from '@anthropic-ai/sdk';
import { anthropicClient, usageOf } from './client';
import type { Effort, ModelChoice, Provider, TokenUsage } from './models';

/**
 * The one door to a language model. Pipelines say what they want in neutral terms; the provider named by
 * `model.provider` turns that into its own request. Anthropic is the only provider today.
 *
 * Not a lowest common denominator. Every capability a route relies on is a field here, sent exactly when
 * the route asks for it and never inferred: a cache breakpoint is `cache: true` on the block it belongs
 * to, effort and thinking are fields, not defaults. What only Anthropic has lives in
 * `providerOptions.anthropic`, the way multi-provider SDKs keep a provider's own knobs. A provider that
 * lacks something a request asks for must say so, not quietly drop it.
 *
 * Lossless for the provider that answered: every block decoded from a response keeps its original under
 * `native`, and the encoder sends that original back untouched. So thinking blocks, signatures and fields
 * this layer does not model (`citations: null`) replay exactly as the API wrote them.
 *
 * Errors are not wrapped. No pipeline catches a provider's error classes; the SDK's own retries
 * (2, with backoff) and timeout (10 minutes) are what every route runs on, as before.
 */

/** A provider's own block, kept as it came so it can be sent back as it came. */
export type Native = { provider: Provider; block: unknown };

export type TextPart = { type: 'text'; text: string; native?: Native };
/** A block this layer does not model (thinking, for one): opaque, and only ever sent back to its own provider. */
export type NativePart = { type: 'native'; native: Native };
export type Part = TextPart | NativePart;

export type LlmMessage = { role: 'user' | 'assistant'; content: string | Part[] };

/** One system block. `cache` puts a cache breakpoint after it. */
export type SystemBlock = { text: string; cache?: boolean };

export type LlmRequest = {
  model: ModelChoice;
  maxTokens: number;
  system?: SystemBlock[];
  messages: LlmMessage[];
  /** Sent only when set — a model without it rejects the request, so the route decides, never this layer. */
  effort?: Effort;
  thinking?: 'adaptive';
};

/** Per-request transport options, passed through as given (same names as the SDK's). */
export type RequestOptions = { signal?: AbortSignal; timeout?: number; maxRetries?: number };

export type StopReason = 'end' | 'max_tokens' | 'refusal' | 'tool_use' | 'other';

export type LlmResult = {
  content: Part[];
  /** Every text part, joined with nothing between them. */
  text: string;
  stop: StopReason;
  /** The provider's own word for why it stopped, for logs and for frames that already carry it. */
  rawStop: string | null;
  usage: TokenUsage;
  /** The model that answered, as the provider reports it. */
  model: string;
};

export interface Llm {
  complete(request: LlmRequest, options?: RequestOptions): Promise<LlmResult>;
}

/** `client` is the test seam: a stand-in Anthropic client never reaches the network. */
export type LlmDeps = { apiKey: string; client?: Anthropic };

export function createLlm(deps: LlmDeps): Llm {
  const client = deps.client ?? anthropicClient(deps.apiKey);
  return {
    async complete(request, options) {
      const provider = request.model.provider;
      switch (provider) {
        case 'anthropic': {
          const params = anthropicParams(request) as unknown as Anthropic.MessageCreateParamsNonStreaming;
          const message = await (options === undefined ? client.messages.create(params) : client.messages.create(params, options));
          return anthropicResult(message, request);
        }
        default: {
          const never: never = provider;
          throw new Error(`No provider for ${String(never)}`);
        }
      }
    },
  };
}

// ── Anthropic ──────────────────────────────────────────────────────────────────────────────────────

const EPHEMERAL = { cache_control: { type: 'ephemeral' as const } };

function anthropicPart(part: Part): unknown {
  if (part.native?.provider === 'anthropic') return part.native.block;
  switch (part.type) {
    case 'text':
      return { type: 'text', text: part.text };
    case 'native':
      throw new Error(`A ${part.native.provider} block cannot be sent to anthropic`);
  }
}

export function anthropicMessages(messages: readonly LlmMessage[]): unknown[] {
  return messages.map((m) => ({ role: m.role, content: typeof m.content === 'string' ? m.content : m.content.map(anthropicPart) }));
}

function anthropicParams(request: LlmRequest): Record<string, unknown> {
  return {
    model: request.model.id,
    max_tokens: request.maxTokens,
    ...(request.system ? { system: request.system.map((b) => ({ type: 'text', text: b.text, ...(b.cache ? EPHEMERAL : {}) })) } : {}),
    ...(request.thinking ? { thinking: { type: request.thinking } } : {}),
    ...(request.effort ? { output_config: { effort: request.effort } } : {}),
    messages: anthropicMessages(request.messages),
  };
}

export function anthropicParts(blocks: readonly unknown[]): Part[] {
  return blocks.map((block): Part => {
    const native: Native = { provider: 'anthropic', block };
    const b = block as { type?: string; text?: string };
    return b.type === 'text' ? { type: 'text', text: b.text ?? '', native } : { type: 'native', native };
  });
}

export function anthropicStop(raw: string | null | undefined): StopReason {
  switch (raw) {
    case 'end_turn':
    case 'stop_sequence':
      return 'end';
    case 'max_tokens':
    case 'refusal':
    case 'tool_use':
      return raw;
    default:
      return 'other';
  }
}

type AnthropicAnswer = { content: readonly unknown[]; stop_reason?: string | null; usage: Parameters<typeof usageOf>[0]; model?: string };

function anthropicResult(message: AnthropicAnswer, request: LlmRequest): LlmResult {
  const content = anthropicParts(message.content);
  return {
    content,
    text: content.map((p) => (p.type === 'text' ? p.text : '')).join(''),
    stop: anthropicStop(message.stop_reason),
    rawStop: message.stop_reason ?? null,
    usage: usageOf(message.usage),
    model: message.model ?? request.model.id,
  };
}
