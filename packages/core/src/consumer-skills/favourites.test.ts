import { describe, expect, it } from 'vitest';
import type { DbOrTx } from '@repo/db';
import { ConsumerSkillError, listConsumerSkillFavourites, setConsumerSkillFavourite } from './switches';

// A database that fails the test if it is touched: a refusal must come before any read or write.
const untouchable = new Proxy({}, { get: () => { throw new Error('the database was touched'); } }) as unknown as DbOrTx;

describe('agent favourites', () => {
  it('refuses somebody who is not signed in, before touching the database', async () => {
    await expect(setConsumerSkillFavourite(untouchable, { userId: '' }, 'comparison', true)).rejects.toBeInstanceOf(ConsumerSkillError);
    await expect(listConsumerSkillFavourites(untouchable, { userId: '' })).rejects.toBeInstanceOf(ConsumerSkillError);
  });
});
