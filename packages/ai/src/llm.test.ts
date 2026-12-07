import { describe, expect, it } from 'vitest';
import { anthropicStop, createLlm, type LlmRequest } from './llm';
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
