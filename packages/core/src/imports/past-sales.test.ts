import { describe, expect, it } from 'vitest';
import { fileKey, sameSaleDay } from './imports';

/** ADR 0138: an agency uploads its past sales; one address may have sold several times. */
describe('past-sale rows in an import', () => {
  const sold2015 = { soldPrice: 100_000, soldDate: '2015-12-01T13:00:00.000Z' };
  const sold2020 = { soldPrice: 500_000, soldDate: '2020-06-10T14:00:00.000Z' };

  it('two sales of one address in one file are two rows, not a duplicate', () => {
    expect(fileKey('123|pakenham', 'sale', sold2015)).not.toBe(fileKey('123|pakenham', 'sale', sold2020));
  });

  it('the same sale twice in one file is still a duplicate', () => {
    expect(fileKey('123|pakenham', 'sale', sold2015)).toBe(fileKey('123|pakenham', 'sale', { ...sold2015 }));
  });

  it('a past sale never clashes with a live row for the same address', () => {
    expect(fileKey('123|pakenham', 'sale', sold2015)).not.toBe(fileKey('123|pakenham', 'sale', null));
  });

  it('matches a stored sale on the same day, not on another', () => {
    expect(sameSaleDay(new Date('2015-12-01T13:00:00.000Z'), sold2015.soldDate)).toBe(true);
    expect(sameSaleDay(new Date('2015-12-02T00:00:00.000Z'), sold2015.soldDate)).toBe(true);
    expect(sameSaleDay(new Date('2020-06-10T14:00:00.000Z'), sold2015.soldDate)).toBe(false);
    expect(sameSaleDay(null, sold2015.soldDate)).toBe(false);
  });
});
