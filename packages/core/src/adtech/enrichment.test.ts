import { describe, expect, it } from 'vitest';
import { checkedFacts, fixedPropertyData, propertyDataProviderFromEnv, PropertyDataError } from './enrichment';

const good = { provider: 'fixed', estimate: { low: 900_000, mid: 950_000, high: 1_000_000, confidence: 'medium' }, lastSale: { price: 700_000, date: '2019-03-02' }, bedrooms: 3, bathrooms: 2, carSpaces: 1, landSizeSqm: 556, yearBuilt: 1998, fetchedAt: new Date('2026-12-10') };
const address = { streetNumber: '12', street: 'Smith St', suburb: 'Bondi', state: 'NSW', postcode: '2026' };

describe('property data (ADR 0116): the interface, held to its shape', () => {
  it('a provider answers with checked facts, or null for an address it does not know', async () => {
    const p = fixedPropertyData({ '12 smith st bondi': good });
    expect((await p.lookup(address))?.estimate?.mid).toBe(950_000);
    expect(await p.lookup({ ...address, streetNumber: '14' })).toBeNull();
  });
  it('a wrong figure is refused, never guessed', () => {
    for (const bad of [{ ...good, estimate: { low: 1_000_000, mid: 950_000, high: 900_000, confidence: null } }, { ...good, bedrooms: -1 }, { ...good, lastSale: { price: 1.5, date: '2019-03-02' } }, { ...good, lastSale: { price: 700_000, date: 'last year' } }, { ...good, provider: '' }]) {
      expect(() => checkedFacts(bad)).toThrow(PropertyDataError);
    }
  });
  it('no provider unless named; a named vendor says it is not set up; an unknown one is refused', async () => {
    expect(propertyDataProviderFromEnv({})).toBeNull();
    await expect(propertyDataProviderFromEnv({ PROPERTY_DATA_PROVIDER: 'CoreLogic' })!.lookup(address)).rejects.toThrow(/corelogic is not set up/);
    await expect(propertyDataProviderFromEnv({ PROPERTY_DATA_PROVIDER: 'pricefinder' })!.lookup(address)).rejects.toThrow(/not set up/);
    expect(() => propertyDataProviderFromEnv({ PROPERTY_DATA_PROVIDER: 'zillow' })).toThrow(/not known/);
  });
});
