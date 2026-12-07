import { describe, expect, it } from 'vitest';
import { anthropicMessages, anthropicStop, createLlm, fromAnthropicMessages, type LlmRequest, type ToolDefinition } from './llm';
import { getModel } from './models';
import { recordingClient } from './parity/recording-client';

const haiku = getModel('alert-summary', {} as NodeJS.ProcessEnv);
const base: LlmRequest = { model: haiku, maxTokens: 100, messages: [{ role: 'user', content: 'hi' }] };

describe('llm.complete over anthropic', () => {
  it('sends a cache breakpoint only on the blocks that ask for one, and no system when there is none', async () => {
    const rec = recordingClient();
    const llm = createLlm({ apiKey: 'x', client: rec.client });
    await llm.complete({ ...base, system: [{ text: 'frozen', cache: true }, { text: 'per turn' }] });
    await llm.complete(base);
    expect(rec.calls[0]).toEqual({
      method: 'messages.create',
      args: [
        {
          model: 'claude-haiku-4-5',
          max_tokens: 100,
          system: [
            { type: 'text', text: 'frozen', cache_control: { type: 'ephemeral' } },
            { type: 'text', text: 'per turn' },
          ],
          messages: [{ role: 'user', content: 'hi' }],
        },
      ],
    });
    expect(rec.calls[1]!.args[0]).not.toHaveProperty('system');
  });

  it('sends effort and thinking only when the request names them', async () => {
    const rec = recordingClient();
    const llm = createLlm({ apiKey: 'x', client: rec.client });
    await llm.complete(base);
    await llm.complete({ ...base, effort: 'low', thinking: 'adaptive' });
    expect(rec.calls[0]!.args[0]).not.toHaveProperty('output_config');
    expect(rec.calls[0]!.args[0]).not.toHaveProperty('thinking');
    expect(rec.calls[1]!.args[0]).toMatchObject({ output_config: { effort: 'low' }, thinking: { type: 'adaptive' } });
  });

  it('passes request options through as given, and none when none were given', async () => {
    const rec = recordingClient();
    const llm = createLlm({ apiKey: 'x', client: rec.client });
    await llm.complete(base);
    await llm.complete(base, {});
    await llm.complete(base, { timeout: 30_000, maxRetries: 1 });
    expect(rec.calls.map((c) => c.args.length)).toEqual([1, 2, 2]);
    expect(rec.calls[2]!.args[1]).toEqual({ timeout: 30_000, maxRetries: 1 });
  });

  it('joins the text, maps the stop reason and keeps the raw one, meters usage, names the answering model', async () => {
    const rec = recordingClient([
      {
        content: [
          { type: 'thinking', thinking: '…', signature: 'sig' },
          { type: 'text', text: 'Hello ', citations: null },
          { type: 'text', text: 'there', citations: null },
        ],
        stop_reason: 'max_tokens',
        model: 'claude-opus-5-5',
        usage: { input_tokens: 7, output_tokens: 3, cache_creation_input_tokens: null, cache_read_input_tokens: 40 },
      },
    ]);
    const out = await createLlm({ apiKey: 'x', client: rec.client }).complete(base);
    expect(out.text).toBe('Hello there');
    expect(out.stop).toBe('max_tokens');
    expect(out.rawStop).toBe('max_tokens');
    expect(out.usage).toEqual({ inputTokens: 7, outputTokens: 3, cacheReadInputTokens: 40 });
    expect(out.model).toBe('claude-opus-5-5');
    expect(out.content.map((p) => p.type)).toEqual(['native', 'text', 'text']);
  });

  it('sends a decoded answer back exactly as the API wrote it', async () => {
    const blocks = [
      { type: 'thinking', thinking: '…', signature: 'sig' },
      { type: 'text', text: 'Hello', citations: null },
    ];
    const rec = recordingClient([{ content: blocks }]);
    const llm = createLlm({ apiKey: 'x', client: rec.client });
    const first = await llm.complete(base);
    await llm.complete({ ...base, messages: [...base.messages, { role: 'assistant', content: first.content }, { role: 'user', content: 'again' }] });
    expect((rec.calls[1]!.args[0] as { messages: { content: unknown }[] }).messages[1]!.content).toEqual(blocks);
  });

  it('maps every stop reason it knows, and calls the rest other', () => {
    expect(['end_turn', 'stop_sequence', 'max_tokens', 'refusal', 'tool_use', 'pause_turn', null].map(anthropicStop)).toEqual([
      'end',
      'end',
      'max_tokens',
      'refusal',
      'tool_use',
      'other',
      'other',
    ]);
  });
});

describe('images, documents, fallback and the beta endpoint', () => {
  const opus = getModel('document-read', {} as NodeJS.ProcessEnv);

  it('sends image and PDF parts in Anthropic’s own shape', async () => {
    const rec = recordingClient();
    await createLlm({ apiKey: 'x', client: rec.client }).complete({
      ...base,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { kind: 'url', url: 'https://cdn.test/a.jpg' } },
            { type: 'image', source: { kind: 'base64', mediaType: 'image/png', data: 'AAA' } },
            { type: 'document', source: { kind: 'base64', mediaType: 'application/pdf', data: 'JVBE' } },
            { type: 'text', text: 'Read it.' },
          ],
        },
      ],
    });
    expect((rec.calls[0]!.args[0] as { messages: { content: unknown }[] }).messages[0]!.content).toEqual([
      { type: 'image', source: { type: 'url', url: 'https://cdn.test/a.jpg' } },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAA' } },
      { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'JVBE' } },
      { type: 'text', text: 'Read it.' },
    ]);
  });

  it('asks for the server fallback only on a model that has one, and that moves it to the beta endpoint', async () => {
    const rec = recordingClient();
    const llm = createLlm({ apiKey: 'x', client: rec.client });
    await llm.complete({ ...base, model: opus, serverFallback: true });
    await llm.complete({ ...base, serverFallback: true });
    expect(rec.calls[0]).toMatchObject({ method: 'beta.messages.create', args: [{ betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }] });
    expect(rec.calls[1]!.method).toBe('messages.create');
    expect(rec.calls[1]!.args[0]).not.toHaveProperty('betas');
    expect(rec.calls[1]!.args[0]).not.toHaveProperty('fallbacks');
  });

  it('uses the beta endpoint when told to, with no betas list when there are none', async () => {
    const rec = recordingClient();
    await createLlm({ apiKey: 'x', client: rec.client }).complete({ ...base, providerOptions: { anthropic: { beta: true } } });
    expect(rec.calls[0]!.method).toBe('beta.messages.create');
    expect(rec.calls[0]!.args[0]).not.toHaveProperty('betas');
  });
});

describe('llm.stream', () => {
  it('yields text as it comes, then usage and stop; final() is the whole answer, once', async () => {
    const rec = recordingClient([{ content: [{ type: 'text', text: 'Hel' }, { type: 'text', text: 'lo' }], stop_reason: 'end_turn' }]);
    const s = createLlm({ apiKey: 'x', client: rec.client }).stream(base, { signal: new AbortController().signal });
    const events: string[] = [];
    for await (const e of s) events.push(e.type === 'text_delta' ? `text:${e.text}` : e.type);
    expect(events).toEqual(['text:Hel', 'text:lo', 'usage', 'stop']);
    const out = await s.final();
    expect(out.text).toBe('Hello');
    expect(out.rawStop).toBe('end_turn');
    expect(await s.final()).toBe(out);
    expect(rec.calls[0]).toMatchObject({ method: 'messages.stream', args: [{}, { signal: '[AbortSignal]' }] });
  });

  it('can be awaited without iterating', async () => {
    const rec = recordingClient([{ content: [{ type: 'text', text: 'all of it' }] }]);
    const out = await createLlm({ apiKey: 'x', client: rec.client }).stream({ ...base, providerOptions: { anthropic: { beta: true } } }).final();
    expect(out.text).toBe('all of it');
    expect(rec.calls[0]!.method).toBe('beta.messages.stream');
    expect(rec.calls[0]!.args).toHaveLength(1);
  });
});

describe('llm.parse', () => {
  it('puts the schema in output_config beside any effort, on the beta endpoint, and returns what matched', async () => {
    const { z } = await import('zod/v4');
    const schema = z.object({ ok: z.boolean() });
    const rec = recordingClient([{ content: [{ type: 'text', text: '{"ok":true}' }], parsed_output: { ok: true } }]);
    const out = await createLlm({ apiKey: 'x', client: rec.client }).parse({ ...base, effort: 'low' }, schema, { timeout: 30_000, maxRetries: 1 });
    expect(out.parsed).toEqual({ ok: true });
    expect(rec.calls[0]).toMatchObject({
      method: 'beta.messages.parse',
      args: [{ output_config: { effort: 'low', format: { type: 'json_schema' } } }, { timeout: 30_000, maxRetries: 1 }],
    });
  });

  it('says null when nothing matched', async () => {
    const { z } = await import('zod/v4');
    const rec = recordingClient([{ content: [{ type: 'text', text: 'nope' }] }]);
    const out = await createLlm({ apiKey: 'x', client: rec.client }).parse(base, z.object({ ok: z.boolean() }));
    expect(out.parsed).toBeNull();
    expect((rec.calls[0]!.args[0] as { output_config: Record<string, unknown> }).output_config).not.toHaveProperty('effort');
  });
});

describe('tools and the agent loop', () => {
  const opus = getModel('assistant', { ANTHROPIC_CHAT_MODEL: 'claude-opus-5-5' } as NodeJS.ProcessEnv);
  const TOOLS: readonly ToolDefinition[] = Object.freeze([
    { name: 'find', description: 'Find things.', inputSchema: { type: 'object', properties: { q: { type: 'string' } }, additionalProperties: false } },
  ]);

  it('sends tools in Anthropic’s shape, the same array every round, and tool_choice none only when asked', async () => {
    const rec = recordingClient();
    const llm = createLlm({ apiKey: 'x', client: rec.client });
    await llm.complete({ ...base, tools: TOOLS });
    await llm.complete({ ...base, tools: TOOLS, toolChoice: 'none' });
    const [first, second] = rec.calls.map((c) => c.args[0] as Record<string, unknown>);
    expect(first!.tools).toEqual([{ name: 'find', description: 'Find things.', input_schema: TOOLS[0]!.inputSchema }]);
    expect(Object.keys((first!.tools as object[])[0]!)).toEqual(['name', 'description', 'input_schema']);
    expect(first).not.toHaveProperty('tool_choice');
    expect(second!.tool_choice).toEqual({ type: 'none' });
    await llm.complete(base);
    expect(rec.calls[2]!.args[0]).not.toHaveProperty('tools');
  });

  it('decodes tool calls, and sends calls and results back as Anthropic wrote and takes them', async () => {
    const use = { type: 'tool_use', id: 't1', name: 'find', input: { q: 'x' }, caller: { type: 'direct' } };
    const rec = recordingClient([{ content: [{ type: 'text', text: 'Looking.', citations: null }, use], stop_reason: 'tool_use' }]);
    const llm = createLlm({ apiKey: 'x', client: rec.client });
    const out = await llm.complete({ ...base, tools: TOOLS });
    expect(out.stop).toBe('tool_use');
    expect(out.toolCalls).toEqual([{ type: 'tool_call', id: 't1', name: 'find', input: { q: 'x' }, native: { provider: 'anthropic', block: use } }]);
    await llm.complete({
      ...base,
      messages: [
        { role: 'user', content: 'find x' },
        { role: 'assistant', content: out.content },
        {
          role: 'user',
          content: [
            { type: 'tool_result', toolCallId: 't1', content: '{"n":1}' },
            { type: 'tool_result', toolCallId: 't2', content: '{"error":"no"}', isError: true },
          ],
        },
        { role: 'assistant', content: [{ type: 'tool_call', id: 't3', name: 'find', input: {} }] },
      ],
    });
    expect((rec.calls[1]!.args[0] as { messages: unknown[] }).messages.slice(1)).toEqual([
      { role: 'assistant', content: [{ type: 'text', text: 'Looking.', citations: null }, use] },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 't1', content: '{"n":1}' },
          { type: 'tool_result', tool_use_id: 't2', content: '{"error":"no"}', is_error: true },
        ],
      },
      { role: 'assistant', content: [{ type: 'tool_use', id: 't3', name: 'find', input: {} }] },
    ]);
  });

  it('sends a mid-conversation system message where the route puts one', async () => {
    const rec = recordingClient();
    await createLlm({ apiKey: 'x', client: rec.client }).complete({
      ...base,
      messages: [{ role: 'user', content: 'hi' }, { role: 'system', content: 'operator line' }],
    });
    expect((rec.calls[0]!.args[0] as { messages: unknown[] }).messages).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'system', content: 'operator line' },
    ]);
  });

  it('caches the conversation, binds thinking and always sends betas — each only when asked', async () => {
    const rec = recordingClient();
    const llm = createLlm({ apiKey: 'x', client: rec.client });
    const anthropic = { beta: true, emptyBetas: true, thinkingBinding: 'drop_block' } as const;
    await llm.complete({ ...base, model: opus, serverFallback: true, thinking: 'adaptive', cacheConversation: true, providerOptions: { anthropic } });
    await llm.complete({ ...base, cacheConversation: true, providerOptions: { anthropic } });
    await llm.complete({ ...base, thinking: 'adaptive' });
    const [all, none, plain] = rec.calls;
    expect(all).toMatchObject({
      method: 'beta.messages.create',
      args: [
        {
          betas: ['server-side-fallback-2026-07-01', 'thinking-binding-controls-2026-08-01'],
          fallbacks: 'default',
          thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
          cache_control: { type: 'ephemeral' },
        },
      ],
    });
    // No thinking asked for: no binding and no binding beta, but the (empty) list still goes.
    expect(none).toMatchObject({ method: 'beta.messages.create', args: [{ betas: [], cache_control: { type: 'ephemeral' } }] });
    expect(none!.args[0]).not.toHaveProperty('thinking');
    expect(plain!.args[0]).toEqual({ model: 'claude-haiku-4-5', max_tokens: 100, thinking: { type: 'adaptive' }, messages: [{ role: 'user', content: 'hi' }] });
  });

  it('streams each tool call once the answer is whole, before usage and stop', async () => {
    const rec = recordingClient([{ content: [{ type: 'text', text: 'On it.' }, { type: 'tool_use', id: 't1', name: 'find', input: {} }], stop_reason: 'tool_use' }]);
    const events: string[] = [];
    for await (const e of createLlm({ apiKey: 'x', client: rec.client }).stream({ ...base, tools: TOOLS })) {
      events.push(e.type === 'tool_use' ? `tool_use:${e.call.name}` : e.type === 'stop' ? `stop:${e.stop}` : e.type);
    }
    expect(events).toEqual(['text_delta', 'tool_use:find', 'usage', 'stop:tool_use']);
  });

  it('round-trips stored Anthropic messages exactly', () => {
    const stored = [
      { role: 'user', content: [{ type: 'text', text: 'q' }] },
      { role: 'assistant', content: [{ type: 'thinking', thinking: 't', signature: 's' }, { type: 'text', text: 'a', citations: null }, { type: 'tool_use', id: 't0', name: 'find', input: {}, caller: { type: 'direct' } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't0', content: '{}' }, { type: 'tool_result', tool_use_id: 't9', content: [{ type: 'text', text: 'x' }] }] },
      { role: 'assistant', content: 'plain' },
    ];
    const decoded = fromAnthropicMessages(stored);
    expect(decoded[2]!.content[0]).toMatchObject({ type: 'tool_result', toolCallId: 't0', content: '{}' });
    expect(decoded[2]!.content[1]).toMatchObject({ type: 'native' });
    expect(anthropicMessages(decoded)).toEqual(stored);
  });
});
