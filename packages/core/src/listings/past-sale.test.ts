import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';

/**
 * "Already sold" from the Add listing form (ADR 0138, amended 2026-12-27). The writes it is made of — createListing
 * and setListingStatus — have their own tests; these check what this path adds: a lease is refused, the sale's
 * figures are checked before anything is written, the same sale twice is refused, and the sale is recorded in the
 * same transaction as the draft, as the listing's own agent (so `listing:sell` is asked about this listing).
 */

const calls: { create: unknown[]; status: unknown[] } = { create: [], status: [] };
vi.mock('./property-resolver', async (orig) => ({ ...(await orig<object>()), resolvePin: vi.fn(async () => null) }));
vi.mock('./create-listing', () => ({
  createListing: vi.fn(async (_db: unknown, _actor: unknown, input: unknown, opts: unknown) => {
    calls.create.push({ input, opts });
    return { listingId: 'new-listing', propertyId: 'prop-1', status: 'draft' };
  }),
}));
vi.mock('./publish-listing', () => ({
  setListingStatus: vi.fn(async (_db: unknown, actor: Actor, id: string, next: string, sold: unknown) => {
    calls.status.push({ actor, id, next, sold });
    return { listingId: id, status: next, publishedAt: null };
  }),
}));

const { recordPastSale } = await import('./past-sale');

const agency = '11111111-1111-1111-1111-111111111111';
const agent: Actor = { userId: 'u-agent', agencyId: agency, membershipRole: 'agent' };
const property = { streetNumber: '3', street: 'Golden Wattle Court', suburb: 'Berwick', state: 'VIC', postcode: '3806' };
const sale = { channel: 'sale', headline: '3 Golden Wattle Court, Berwick' };
const sold = { soldPrice: 925000, soldDate: '2026-01-18' };

/** A db whose duplicate check finds `same`, and whose transaction runs its callback. */
function fakeDb(same: unknown[]) {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from', 'where']) chain[m] = () => chain;
  chain.limit = () => Promise.resolve(same);
  chain.transaction = async (fn: (tx: unknown) => unknown) => fn(chain);
  return chain as unknown as Db;
}

beforeEach(() => {
  calls.create = [];
  calls.status = [];
});

describe('recording a past sale from the form', () => {
  it('records the draft and its sale together, as the listing’s own agent, with no asking price', async () => {
    const out = await recordPastSale(fakeDb([]), agent, { property, listing: sale, agentUserIds: ['someone-else'] }, sold);
    expect(out.listingId).toBe('new-listing');
    const create = calls.create[0] as { input: { agentUserIds: string[] }; opts: { pastSale: boolean } };
    expect(create.opts.pastSale).toBe(true);
    // Agent ids from the browser are ignored: the person recording it is its agent.
    expect(create.input.agentUserIds).toEqual([]);
    const status = calls.status[0] as { actor: Actor; next: string; sold: { soldPrice: number } };
    expect(status.next).toBe('sold');
    expect(status.sold.soldPrice).toBe(925000);
    expect(status.actor.listingAgentOf).toContain('new-listing');
  });

  it('refuses a lease: there is no sale to record', async () => {
    await expect(recordPastSale(fakeDb([]), agent, { property, listing: { channel: 'rent', headline: 'Unit', rentPw: 500 } }, sold)).rejects.toThrow(/lease is not a sale/);
    expect(calls.create).toHaveLength(0);
  });

  it('checks the price and date before anything is written', async () => {
    await expect(recordPastSale(fakeDb([]), agent, { property, listing: sale }, { soldDate: '2026-01-18' })).rejects.toThrow();
    await expect(recordPastSale(fakeDb([]), agent, { property, listing: sale }, { soldPrice: 1, soldDate: '2999-01-01' })).rejects.toThrow(/future/);
    expect(calls.create).toHaveLength(0);
  });

  it('refuses the same sale twice (same address, sold within a day), and records nothing', async () => {
    await expect(recordPastSale(fakeDb([{ id: 'earlier' }]), agent, { property, listing: sale }, sold)).rejects.toThrow(/already recorded/);
    expect(calls.status).toHaveLength(0);
  });
});
