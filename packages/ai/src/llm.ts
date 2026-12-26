import type Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type * as z from 'zod/v4';
import { anthropicClient, usageOf } from './client';
import { SERVER_FALLBACK_MODELS, type Effort, type ModelChoice, type Provider, type TokenUsage } from './models';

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
export type ImageMediaType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
export type ImagePart = { type: 'image'; source: { kind: 'url'; url: string } | { kind: 'base64'; mediaType: ImageMediaType; data: string }; native?: Native };
/** A PDF, read page by page by the model. */
export type DocumentPart = { type: 'document'; source: { kind: 'base64'; mediaType: 'application/pdf'; data: string }; native?: Native };
/** The model asking for a tool to run. `input` is whatever it sent: check it before use. */
export type ToolCallPart = { type: 'tool_call'; id: string; name: string; input: unknown; native?: Native };
/** A tool's answer to one call, by the call's id. */
export type ToolResultPart = { type: 'tool_result'; toolCallId: string; content: string; isError?: boolean; native?: Native };
/** A block this layer does not model (thinking, for one): opaque, and only ever sent back to its own provider. */
export type NativePart = { type: 'native'; native: Native };
export type Part = TextPart | ImagePart | DocumentPart | ToolCallPart | ToolResultPart | NativePart;

/**
 * `system` inside the conversation is an operator line read where it stands — only where the model has it
 * (ModelCapabilities.midConversationSystem); a model without it rejects the request, so the route decides.
 */
export type LlmMessage = { role: 'user' | 'assistant'; content: string | Part[] } | { role: 'system'; content: string };

/**
 * A tool the model may call. `inputSchema` is JSON Schema (an object at the top); whatever the model sends is
 * re-checked by the tool's own zod schema before it runs, so the schema guides the model and guards nothing.
 */
export type ToolDefinition = {
  name: string;
  description: string;
  inputSchema: { type: 'object'; properties?: unknown; required?: string[]; [key: string]: unknown };
};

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
  /** Tools the model may call this request. */
  tools?: readonly ToolDefinition[];
  /** `none`: the model must answer in words this request, tools or not. */
  toolChoice?: 'none';
  /** A cache breakpoint that follows the conversation as it grows (on top of any on system blocks). */
  cacheConversation?: boolean;
  /**
   * On a decline, let the provider re-run the request on the model it recommends, inside the same call —
   * where the model supports it (Anthropic: SERVER_FALLBACK_MODELS). A model without it is sent nothing.
   */
  serverFallback?: boolean;
  /** Knobs only one provider has, passed to that provider and ignored by any other. */
  providerOptions?: { anthropic?: AnthropicOptions };
};

export type AnthropicOptions = {
  /** Use the beta Messages endpoint even when no beta feature is asked for. */
  beta?: boolean;
  /**
   * With thinking: what the API does when a replayed thinking block no longer matches its prefix. `drop_block`
   * drops that block rather than fail the request. Sent only when the request asks for thinking.
   */
  thinkingBinding?: 'drop_block';
  /** Send the `betas` list even when it is empty, as the assistant always has (an empty anthropic-beta header). */
  emptyBetas?: boolean;
};

/** Per-request transport options, passed through as given (same names as the SDK's). */
export type RequestOptions = { signal?: AbortSignal; timeout?: number; maxRetries?: number };

/**
 * A call made inside the minute tick (60 s for every job): the SDK's 10-minute default let one slow answer stall
 * the reminders and sends queued behind it. `signal`: the tick's own stop, when the caller has one.
 */
export const tickCall = (signal?: AbortSignal, timeout = 20_000, maxRetries = 1): RequestOptions => ({ timeout, maxRetries, ...(signal ? { signal } : {}) });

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
  /** The tool calls in `content`, in order. */
  toolCalls: ToolCallPart[];
};

/** Text as it arrives; then, once the answer is whole, each tool call, the usage and why it stopped. */
export type LlmStreamEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_use'; call: ToolCallPart }
  | { type: 'usage'; usage: TokenUsage }
  | { type: 'stop'; stop: StopReason; rawStop: string | null };

/** Iterate for events as they arrive; `final()` is the whole answer, and may be awaited without iterating. */
export type LlmStream = AsyncIterable<LlmStreamEvent> & { final(): Promise<LlmResult> };

export type LlmParsed<T> = LlmResult & { parsed: T | null };

export interface Llm {
  complete(request: LlmRequest, options?: RequestOptions): Promise<LlmResult>;
  /** The same request, streamed: for answers too long for one response, and for showing words as they come. */
  stream(request: LlmRequest, options?: RequestOptions): LlmStream;
  /** An answer that must match `schema`, enforced by the provider (structured output); `parsed` is null when it did not. */
  parse<T>(request: LlmRequest, schema: z.ZodType<T>, options?: RequestOptions): Promise<LlmParsed<T>>;
}

/** `client` is the test seam: a stand-in Anthropic client never reaches the network. */
export type LlmDeps = { apiKey: string; client?: Anthropic };

export function createLlm(deps: LlmDeps): Llm {
  const anthropic = anthropicLlm(deps.client ?? anthropicClient(deps.apiKey));
  const route = (request: LlmRequest): Llm => {
    const provider = request.model.provider;
    switch (provider) {
      case 'anthropic':
        return anthropic;
      default: {
        const never: never = provider;
        throw new Error(`No provider for ${String(never)}`);
      }
    }
  };
  return {
    complete: (request, options) => route(request).complete(request, options),
    stream: (request, options) => route(request).stream(request, options),
    parse: (request, schema, options) => route(request).parse(request, schema, options),
  };
}

// ── Anthropic ──────────────────────────────────────────────────────────────────────────────────────

const EPHEMERAL = { cache_control: { type: 'ephemeral' as const } };
const BETA_SERVER_FALLBACK = 'server-side-fallback-2026-07-01';
const BETA_THINKING_BINDING = 'thinking-binding-controls-2026-08-01';

function anthropicPart(part: Part): unknown {
  if (part.native?.provider === 'anthropic') return part.native.block;
  switch (part.type) {
    case 'text':
      return { type: 'text', text: part.text };
    case 'image':
      return {
        type: 'image',
        source: part.source.kind === 'url' ? { type: 'url', url: part.source.url } : { type: 'base64', media_type: part.source.mediaType, data: part.source.data },
      };
    case 'document':
      return { type: 'document', source: { type: 'base64', media_type: part.source.mediaType, data: part.source.data } };
    case 'tool_call':
      return { type: 'tool_use', id: part.id, name: part.name, input: part.input };
    case 'tool_result':
      return { type: 'tool_result', tool_use_id: part.toolCallId, content: part.content, ...(part.isError ? { is_error: true } : {}) };
    case 'native':
      throw new Error(`A ${part.native.provider} block cannot be sent to anthropic`);
  }
}

/** Messages as Anthropic takes them — also the form the assistant stores a turn in, for the next turn's replay. */
export function anthropicMessages(messages: readonly LlmMessage[]): unknown[] {
  return messages.map((m) => ({ role: m.role, content: typeof m.content === 'string' ? m.content : m.content.map(anthropicPart) }));
}

/** Messages Anthropic wrote (or that were stored as it takes them), decoded so each block is sent back exactly as it was. */
export function fromAnthropicMessages(messages: readonly unknown[]): LlmMessage[] {
  return messages.map((raw): LlmMessage => {
    const m = raw as { role: LlmMessage['role']; content: string | readonly unknown[] };
    if (typeof m.content === 'string') return { role: m.role, content: m.content } as LlmMessage;
    return { role: m.role as 'user' | 'assistant', content: anthropicParts(m.content) };
  });
}

/** The request as Anthropic takes it, and which endpoint takes it. */
function anthropicRequest(request: LlmRequest): { beta: boolean; params: Record<string, unknown> } {
  const options = request.providerOptions?.anthropic;
  const fallback = request.serverFallback === true && SERVER_FALLBACK_MODELS.has(request.model.id);
  const binding = request.thinking && options?.thinkingBinding ? options.thinkingBinding : null;
  const betas = [...(fallback ? [BETA_SERVER_FALLBACK] : []), ...(binding ? [BETA_THINKING_BINDING] : [])];
  return {
    beta: options?.beta === true || betas.length > 0,
    params: {
      model: request.model.id,
      max_tokens: request.maxTokens,
      ...(betas.length || options?.emptyBetas ? { betas } : {}),
      ...(fallback ? { fallbacks: 'default' } : {}),
      ...(request.thinking
        ? { thinking: { type: request.thinking, ...(binding ? { block_binding: { prefix_mismatch_behavior: binding } } : {}) } }
        : {}),
      ...(request.effort ? { output_config: { effort: request.effort } } : {}),
      ...(request.cacheConversation ? EPHEMERAL : {}),
      ...(request.system ? { system: request.system.map((b) => ({ type: 'text', text: b.text, ...(b.cache ? EPHEMERAL : {}) })) } : {}),
      ...(request.tools ? { tools: anthropicTools(request.tools) } : {}),
      ...(request.toolChoice ? { tool_choice: { type: request.toolChoice } } : {}),
      messages: anthropicMessages(request.messages),
    },
  };
}

export function anthropicParts(blocks: readonly unknown[]): Part[] {
  return blocks.map((block): Part => {
    const native: Native = { provider: 'anthropic', block };
    const b = block as { type?: string; text?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: unknown; is_error?: boolean };
    switch (b.type) {
      case 'text':
        return { type: 'text', text: b.text ?? '', native };
      case 'tool_use':
        return { type: 'tool_call', id: b.id ?? '', name: b.name ?? '', input: b.input, native };
      case 'tool_result':
        if (typeof b.content === 'string') {
          return { type: 'tool_result', toolCallId: b.tool_use_id ?? '', content: b.content, ...(b.is_error ? { isError: true } : {}), native };
        }
        return { type: 'native', native };
      default:
        return { type: 'native', native };
    }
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

/** `content` is optional here only so a parsed answer with no blocks decodes to none rather than throwing. */
type AnthropicAnswer = { content?: readonly unknown[]; stop_reason?: string | null; usage: Parameters<typeof usageOf>[0]; model?: string };

function anthropicResult(message: AnthropicAnswer, request: LlmRequest): LlmResult {
  const content = anthropicParts(message.content ?? []);
  return {
    content,
    text: content.map((p) => (p.type === 'text' ? p.text : '')).join(''),
    stop: anthropicStop(message.stop_reason),
    rawStop: message.stop_reason ?? null,
    usage: usageOf(message.usage),
    model: message.model ?? request.model.id,
    toolCalls: content.filter((p): p is ToolCallPart => p.type === 'tool_call'),
  };
}

type SdkStream = AsyncIterable<unknown> & { finalMessage(): Promise<AnthropicAnswer> };

function anthropicLlm(client: Anthropic): Llm {
  // The SDK's methods need their resource as `this`, and a request with no options is sent with none.
  // Params are assembled above from typed parts; `never` lets one value meet each method's overloads.
  type Params = never;
  return {
    async complete(request, options) {
      const { beta, params } = anthropicRequest(request);
      const p = params as Params;
      const message = beta
        ? await (options === undefined ? client.beta.messages.create(p) : client.beta.messages.create(p, options))
        : await (options === undefined ? client.messages.create(p) : client.messages.create(p, options));
      return anthropicResult(message as AnthropicAnswer, request);
    },

    stream(request, options) {
      const { beta, params } = anthropicRequest(request);
      const p = params as Params;
      const sdk = (
        beta
          ? options === undefined
            ? client.beta.messages.stream(p)
            : client.beta.messages.stream(p, options)
          : options === undefined
            ? client.messages.stream(p)
            : client.messages.stream(p, options)
      ) as unknown as SdkStream;
      let result: Promise<LlmResult> | undefined;
      const final = () => (result ??= sdk.finalMessage().then((m) => anthropicResult(m, request)));
      return {
        final,
        async *[Symbol.asyncIterator]() {
          for await (const event of sdk) {
            const e = event as { type?: string; delta?: { type?: string; text?: string } };
            if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') yield { type: 'text_delta', text: e.delta.text ?? '' };
          }
          const r = await final();
          for (const call of r.toolCalls) yield { type: 'tool_use', call };
          yield { type: 'usage', usage: r.usage };
          yield { type: 'stop', stop: r.stop, rawStop: r.rawStop };
        },
      };
    },

    async parse(request, schema, options) {
      const { params } = anthropicRequest(request);
      // Structured output lives on the beta endpoint; the format rides in output_config beside any effort.
      const p = { ...params, output_config: { ...(request.effort ? { effort: request.effort } : {}), format: betaZodOutputFormat(schema) } } as Params;
      const message = (await (options === undefined ? client.beta.messages.parse(p) : client.beta.messages.parse(p, options))) as AnthropicAnswer & {
        parsed_output?: unknown;
      };
      return { ...anthropicResult(message, request), parsed: (message.parsed_output ?? null) as never };
    },
  };
}

const ANTHROPIC_TOOLS = new WeakMap<readonly ToolDefinition[], Anthropic.Tool[]>();

/**
 * Tools as Anthropic takes them, keys in the order they were always written (name, description, input_schema), so
 * the JSON — and with it the cached prompt prefix — is byte for byte what it was. Converted once per frozen list.
 */
export function anthropicTools(tools: readonly ToolDefinition[]): Anthropic.Tool[] {
  let out = ANTHROPIC_TOOLS.get(tools);
  if (!out) {
    out = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema as Anthropic.Tool.InputSchema }));
    ANTHROPIC_TOOLS.set(tools, out);
  }
  return out;
}
