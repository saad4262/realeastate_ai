import { createHash } from 'node:crypto';
import type Anthropic from '@anthropic-ai/sdk';

/**
 * Test support for the payload-parity suite: a stand-in Anthropic client that records every SDK call
 * (method path, params, request options) at the moment it is made, and answers from a script.
 *
 * Parity is asserted at the SDK call: the same method with the same params is the same HTTP request,
 * because the SDK is deterministic over them. That is what lets a refactor of how a request is BUILT
 * prove it did not change what is SENT.
 */

export type RecordedCall = { method: string; args: unknown[] };

/** A model answer for the script. Only what the pipelines read. */
export type ScriptedMessage = {
  content: Record<string, unknown>[];
  stop_reason?: string;
  model?: string;
  usage?: Record<string, number | null>;
  parsed_output?: unknown;
};

const DEFAULT_ANSWER: ScriptedMessage = { content: [{ type: 'text', text: '{}', citations: null }], stop_reason: 'end_turn' };

function message(m: ScriptedMessage): Record<string, unknown> {
  return {
    id: 'msg_parity',
    type: 'message',
    role: 'assistant',
    model: m.model ?? 'claude-parity',
    content: m.content,
    stop_reason: m.stop_reason ?? 'end_turn',
    stop_sequence: null,
    usage: m.usage ?? { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    ...(m.parsed_output !== undefined ? { parsed_output: m.parsed_output } : {}),
  };
}

/** Deep copy that keeps what is sent and names what cannot be cloned. */
function snapshot(value: unknown): unknown {
  if (typeof value === 'function') return '[function]';
  if (value && typeof value === 'object') {
    if (typeof AbortSignal !== 'undefined' && value instanceof AbortSignal) return '[AbortSignal]';
    if (Array.isArray(value)) return value.map(snapshot);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (v !== undefined) out[k] = snapshot(v);
    return out;
  }
  return value;
}

/**
 * Key order is not part of a request's meaning (the API reads JSON objects), so keys are sorted.
 * Long strings — prompts — become a hash and a length: any change to them still shows, but the
 * snapshot stays readable.
 */
export function canonical(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.length > 120 ? `«sha256:${sha(value)} len:${value.length}»` : value;
  }
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => {
          const v = (value as Record<string, unknown>)[k];
          // A tool list is dozens of JSON schemas resent every round: names to read, one hash of the whole to compare.
          if (k === 'tools' && Array.isArray(v)) {
            return [k, { names: v.map((t) => (t as { name?: string }).name), sha256: sha(JSON.stringify(canonical(v))) }];
          }
          return [k, canonical(v)];
        }),
    );
  }
  return value;
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);

export function recordingClient(script: ScriptedMessage[] = []) {
  const calls: RecordedCall[] = [];
  const next = (): Record<string, unknown> => message(script.length ? script.shift()! : DEFAULT_ANSWER);
  const record = (method: string, args: unknown[]) => calls.push({ method, args: args.map(snapshot) });

  const textDeltas = (m: Record<string, unknown>) =>
    (m.content as { type: string; text?: string }[])
      .filter((b) => b.type === 'text')
      .map((b, index) => ({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: b.text ?? '' } }));

  const stream = (method: string) => (...args: unknown[]) => {
    record(method, args);
    const m = next();
    return {
      async *[Symbol.asyncIterator]() {
        for (const d of textDeltas(m)) yield d;
      },
      finalMessage: async () => m,
    };
  };
  const once = (method: string) => async (...args: unknown[]) => {
    record(method, args);
    return next();
  };

  const client = {
    messages: { create: once('messages.create'), stream: stream('messages.stream') },
    beta: { messages: { create: once('beta.messages.create'), stream: stream('beta.messages.stream'), parse: once('beta.messages.parse') } },
  } as unknown as Anthropic;

  return { client, calls, canonicalCalls: () => canonical(calls) };
}

/** Env profiles that between them take every capability branch: none, all, and effort+thinking without the rest. */
const all = (model: string): NodeJS.ProcessEnv =>
  ({
    ANTHROPIC_CHAT_MODEL: model,
    ANTHROPIC_ALERT_MODEL: model,
    ANTHROPIC_SKILL_SUMMARY_MODEL: model,
    ANTHROPIC_SKILL_AGENT_MODEL: model,
    ANTHROPIC_SKILL_HARD_MODEL: model,
    ANTHROPIC_DOCUMENT_MODEL: model,
    ANTHROPIC_IMPORT_MODEL: model,
  }) as NodeJS.ProcessEnv;

export const ENV_PROFILES: readonly [string, NodeJS.ProcessEnv][] = [
  ['defaults', {} as NodeJS.ProcessEnv],
  ['opus-5-5 (effort, thinking, mid-conversation system, server fallback)', all('claude-opus-5-5')],
  ['sonnet-5 (effort, thinking; no mid-conversation system, no fallback)', all('claude-sonnet-5')],
];
