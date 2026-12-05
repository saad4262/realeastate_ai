import type { DbOrTx } from '@repo/db';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trackAiRun } from './usage';

/** Records what would have been inserted; never touches a database. */
function fakeDb() {
  const rows: Record<string, unknown>[] = [];
  const db = { insert: () => ({ values: async (row: Record<string, unknown>) => void rows.push(row) }) } as unknown as DbOrTx;
  return { db, rows };
}

const run = (model: string, inputTokens = 10, outputTokens = 5) => ({
  feature: 'test',
  model,
  usage: { inputTokens, outputTokens },
  latencyMs: 1,
  promptVersion: 'v0',
});

describe('trackAiRun and a model with no price', () => {
  afterEach(() => vi.restoreAllMocks());

  it('still writes the row, at $0, and says so in the log once per model', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { db, rows } = fakeDb();
    await trackAiRun(db, run('unpriced-model-a'));
    await trackAiRun(db, run('unpriced-model-a'));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ model: 'unpriced-model-a', costUsd: '0' });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('unpriced-model-a');
  });

  it('says nothing for a priced model', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { db, rows } = fakeDb();
    await trackAiRun(db, run('claude-sonnet-5-5'));
    expect(rows).toHaveLength(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it('says nothing when no tokens were spent, since $0 is then the truth', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { db } = fakeDb();
    await trackAiRun(db, run('unpriced-model-b', 0, 0));
    expect(warn).not.toHaveBeenCalled();
  });
});
