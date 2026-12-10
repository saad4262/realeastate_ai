import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A failed read must not be cached (the catch sits outside unstable_cache). The fake cache stores what a read returns
 * and nothing it throws, as Next's does. Went red with cached.ts as it was: a blip was stored as "no such place" for a
 * day, and as a suburb error page for an hour.
 */

const store = new Map<string, unknown>();
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>, key: string[]) => async () => {
    const k = JSON.stringify(key);
    if (store.has(k)) return store.get(k);
    const value = await fn();
    store.set(k, value);
    return value;
  },
}));
vi.mock('./db', () => ({ getWebDb: () => ({}) }));
vi.mock('@repo/ai/visual-embed', () => ({ imageEmbedderFromEnv: () => null }));
const resolvePlace = vi.fn();
vi.mock('@repo/core/geo', () => ({ resolvePlace: (...a: unknown[]) => resolvePlace(...a) }));
const suburbProfile = vi.fn();
vi.mock('@repo/core/research', async (original) => ({ ...(await original<object>()), suburbProfile: (...a: unknown[]) => suburbProfile(...a) }));

const { cachedPlace, cachedSuburbProfile } = await import('./cached');

const pakenham = { lat: -38.07, lng: 145.48, label: 'Pakenham VIC' };

beforeEach(() => {
  store.clear();
  resolvePlace.mockReset();
  suburbProfile.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('cached reads: a failure answers this request only', () => {
  it('a place lookup that failed is asked again next time, not "no such place" for a day', async () => {
    resolvePlace.mockRejectedValueOnce(new Error('database blip')).mockResolvedValueOnce(pakenham);
    expect(await cachedPlace('Pakenham')).toBeNull();
    expect(await cachedPlace('Pakenham')).toEqual(pakenham);
    expect(await cachedPlace('Pakenham')).toEqual(pakenham);
    expect(resolvePlace).toHaveBeenCalledTimes(2);
  });

  it('a real "not found" is still cached', async () => {
    resolvePlace.mockResolvedValue(null);
    await cachedPlace('Nowhere');
    expect(await cachedPlace('Nowhere')).toBeNull();
    expect(resolvePlace).toHaveBeenCalledTimes(1);
  });

  it('a suburb that failed to load is "down" for this request, then loads', async () => {
    const profile = { suburb: 'Pakenham', state: 'VIC', forSale: 3, forRent: 0, salesInWindow: 0, medianSold: null, medianDays: null, recentSales: [], census: null };
    suburbProfile.mockRejectedValueOnce(new Error('database blip')).mockResolvedValueOnce(profile);
    expect(await cachedSuburbProfile('VIC', 'Pakenham')).toBe('down');
    expect(await cachedSuburbProfile('VIC', 'Pakenham')).toEqual(profile);
  });
});
