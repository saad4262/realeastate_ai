import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import { createListing } from './create-listing';
import { updateListing } from './update-listing';
import {
  createListingInputSchema,
  createPastSaleInputSchema,
  landInputValue,
  landSqm,
  listingDraftSchema,
  soldListingDraftSchema,
  updateListingInputSchema,
  updateSoldListingInputSchema,
} from './listing-schema';
import type { Actor } from '../permissions';

/**
 * 2026-12-27: a recorded sale needs no asking price. A past sale imported with only what it sold for could not be
 * imported, and once imported with a price could not be edited without inventing one. A live ad still must say
 * something about price, so the public card never falls back to a silent "Contact agent".
 */

const agencyA = '11111111-1111-1111-1111-111111111111';
const listingId = '99999999-9999-9999-9999-999999999999';
const owner: Actor = { userId: 'u-owner', agencyId: agencyA, membershipRole: 'owner' };
const property = { streetNumber: '3', street: 'Golden Wattle Court', suburb: 'Berwick', state: 'VIC' as const, postcode: '3806', latitude: -38.03, longitude: 145.34 };
const noPrice = { channel: 'sale' as const, headline: '3 Golden Wattle Court, Berwick' };

/** Answers the first read with `first`, and stops at the transaction: reaching it means validation passed. */
function stopAtWrite(first: unknown[]) {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from', 'innerJoin', 'leftJoin', 'where', 'orderBy']) chain[m] = () => chain;
  chain.limit = () => Promise.resolve(first);
  chain.execute = () => Promise.resolve([]);
  chain.transaction = () => Promise.reject(new Error('REACHED_WRITE'));
  return chain as unknown as Db;
}

describe('the asking-price rule is for ads, not for recorded sales', () => {
  it('a live ad still needs a price; a sale does not', () => {
    expect(listingDraftSchema.safeParse(noPrice).success).toBe(false);
    expect(soldListingDraftSchema.safeParse(noPrice).success).toBe(true);
    expect(createListingInputSchema.safeParse({ property, listing: noPrice }).success).toBe(false);
    expect(createPastSaleInputSchema.safeParse({ property, listing: noPrice }).success).toBe(true);
    expect(updateListingInputSchema.safeParse({ property, listing: noPrice }).success).toBe(false);
    expect(updateSoldListingInputSchema.safeParse({ property, listing: noPrice }).success).toBe(true);
  });

  it('a sale keeps every other rule: a rental still needs its rent, a range still runs low to high', () => {
    expect(soldListingDraftSchema.safeParse({ channel: 'rent', headline: 'Two-bedroom unit' }).success).toBe(false);
    expect(soldListingDraftSchema.safeParse({ ...noPrice, priceFrom: 900_000, priceTo: 800_000 }).success).toBe(false);
  });

  it('editing a sold listing saves without an asking price', async () => {
    const db = stopAtWrite([{ id: listingId, agencyId: agencyA, propertyId: 'p1', status: 'sold' }]);
    await expect(updateListing(db, owner, listingId, { property, listing: noPrice })).rejects.toThrow('REACHED_WRITE');
  });

  it('editing a live listing without a price is still refused', async () => {
    const db = stopAtWrite([{ id: listingId, agencyId: agencyA, propertyId: 'p1', status: 'live' }]);
    await expect(updateListing(db, owner, listingId, { property, listing: noPrice })).rejects.toThrow(/needs a price/);
  });

  it('a past sale is created without an asking price only when the caller says it is one', async () => {
    await expect(createListing(stopAtWrite([]), owner, { property, listing: noPrice }, { pastSale: true })).rejects.toThrow('REACHED_WRITE');
    await expect(createListing(stopAtWrite([]), owner, { property, listing: noPrice })).rejects.toThrow(/needs a price/);
  });
});

describe('a land size in hectares comes back as the very figure it was saved as', () => {
  it('round-trips through the form unchanged, where two decimals of a hectare rewrote it', () => {
    for (const sqm of [12_345.67, 10_000, 54_230, 1_000_001.01, 404_685.64, 25_000.5]) {
      expect(landSqm(String(landInputValue(sqm, 'ha')), 'ha'), String(sqm)).toBe(String(sqm));
    }
    expect(landInputValue(12_345.67, 'ha')).toBe(1.234567);
    expect(landInputValue(612, 'sqm')).toBe(612);
  });
});
