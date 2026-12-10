import { describe, expect, it } from 'vitest';
import { isRenovationCategoryKey } from './categories';
import { ESTIMATES_CHECKED_ON, RENOVATION_ESTIMATES, estimateItem, estimateTotal, estimatesFresh, type EstimateRow } from './estimates';

const rows = Object.entries(RENOVATION_ESTIMATES) as [string, EstimateRow][];
const row = (k: keyof typeof RENOVATION_ESTIMATES) => RENOVATION_ESTIMATES[k]!;

describe('renovation cost ranges (ADR 0080, C3 amendment 2026-12-09)', () => {
  it('every row: a known kind of work, at least two https sources, ranges in whole dollars with low below high', () => {
    expect(rows.length).toBeGreaterThan(0);
    for (const [key, r] of rows) {
      expect(isRenovationCategoryKey(key), key).toBe(true);
      expect(new Set(r.sources.map((s) => s.url)).size, key).toBeGreaterThanOrEqual(2);
      for (const s of r.sources) expect(s.url, key).toMatch(/^https:\/\//);
      expect(r.excludes.length, key).toBeGreaterThan(0);
      if (r.unit !== 'job') expect(r.quantityLabel, key).not.toBe('');
      expect(new Set(r.options.map((o) => o.key)).size, key).toBe(r.options.length);
      for (const o of r.options) {
        expect(o.lowCents % 100, `${key}.${o.key}`).toBe(0);
        expect(o.lowCents, `${key}.${o.key}`).toBeGreaterThan(0);
        expect(o.highCents, `${key}.${o.key}`).toBeGreaterThan(o.lowCents);
      }
    }
  });

  it('only work a description can bound: the structural and site-dependent kinds have no figure', () => {
    for (const k of ['second_storey', 'extension', 'remove_wall', 'restumping', 'pool', 'reroof'] as const) expect(RENOVATION_ESTIMATES[k], k).toBeUndefined();
  });

  it('a whole job is its range, whatever quantity arrives', () => {
    expect(estimateItem(row('kitchen'), 'standard', 1)).toEqual({ lowCents: 2_500_000, highCents: 4_500_000 });
    expect(estimateItem(row('kitchen'), 'standard', 7)).toEqual({ lowCents: 2_500_000, highCents: 4_500_000 });
  });

  it('per m², metre or item: rate times quantity, low rounded down and high up to the dollar', () => {
    expect(estimateItem(row('flooring'), 'laminate_vinyl', 20)).toEqual({ lowCents: 100_000, highCents: 220_000 });
    // 45 × 3.3 = 148.5 → 148; 110 × 3.3 = 363.
    expect(estimateItem(row('flooring'), 'carpet', 3.3)).toEqual({ lowCents: 14_800, highCents: 36_300 });
    expect(estimateItem(row('fencing'), 'colorbond', 30)).toEqual({ lowCents: 225_000, highCents: 510_000 });
  });

  it('refuses what it cannot price: an unknown option, no quantity, a negative or absurd one', () => {
    expect(estimateItem(row('flooring'), 'marble', 20)).toBeNull();
    for (const q of [0, -5, Number.NaN, 0.01, 5_000]) expect(estimateItem(row('flooring'), 'carpet', q), String(q)).toBeNull();
  });

  it('adds up, then 15% to 20% for surprises on top, to the dollar', () => {
    const t = estimateTotal([
      { lowCents: 2_500_000, highCents: 4_500_000 },
      { lowCents: 100_000, highCents: 220_000 },
    ]);
    expect(t.subtotal).toEqual({ lowCents: 2_600_000, highCents: 4_720_000 });
    expect(t.contingency).toEqual({ lowCents: 390_000, highCents: 944_000 });
    expect(t.total).toEqual({ lowCents: 2_990_000, highCents: 5_664_000 });
    expect(estimateTotal([]).total).toEqual({ lowCents: 0, highCents: 0 });
  });

  it('goes quiet once the ranges are 18 months old', () => {
    const checked = Date.parse(`${ESTIMATES_CHECKED_ON}T00:00:00Z`);
    expect(estimatesFresh(new Date(checked + 500 * 86_400_000))).toBe(true);
    expect(estimatesFresh(new Date(checked + 600 * 86_400_000))).toBe(false);
  });
});
