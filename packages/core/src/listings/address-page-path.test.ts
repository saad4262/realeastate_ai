import { describe, expect, it } from 'vitest';
import { addressPagePath } from './listing-detail';

describe('where an address search lands (DETAIL-PAGES-PLAN step 3)', () => {
  const base = { propertyId: 'p-1', liveId: null, soldId: null, onMarket: false };
  it('a live ad first, in its own look', () => {
    expect(addressPagePath({ ...base, liveId: 'l-live', soldId: 'l-sold', onMarket: true })).toBe('/listing/l-live');
  });
  it('the latest sale when nothing is on the market', () => {
    expect(addressPagePath({ ...base, soldId: 'l-sold' })).toBe('/listing/l-sold');
  });
  it('not a sale while the home is under offer again', () => {
    expect(addressPagePath({ ...base, soldId: 'l-sold', onMarket: true })).toBe('/property/p-1');
  });
  it('the plain property page when nothing is listed', () => {
    expect(addressPagePath(base)).toBe('/property/p-1');
  });
});
