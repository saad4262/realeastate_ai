import { describe, expect, it } from 'vitest';
import { intentLines, intentText, type IntentFact } from './signals';

const fact = (over: Partial<IntentFact>): IntentFact => ({ contactId: 'c1', name: 'James', kind: 'repeat_view', address: '12 Smith St, Bondi', suburb: 'Bondi', count: 2, seconds: 0, ...over });

describe('intentText (ADR 0114): fixed words, every figure the fact\'s own', () => {
  it('says each signal plainly', () => {
    expect(intentText(fact({ kind: 'own_home', count: 1 }))).toBe('James looked up 12 Smith St, Bondi, a home they own, once this week');
    expect(intentText(fact({ kind: 'own_market', count: 3 }))).toBe('James checked sold prices or the market in Bondi, where they own 12 Smith St, Bondi, 3 times this week');
    expect(intentText(fact({ kind: 'repeat_view', count: 2 }))).toBe('James opened 12 Smith St, Bondi twice this week');
    expect(intentText(fact({ kind: 'long_look', count: 3, seconds: 430 }))).toBe('James spent 7 minutes on 12 Smith St, Bondi this week');
    expect(intentText(fact({ kind: 'social_sell', address: 'Bondi Realty (Facebook)', count: 1 }))).toBe('James wrote to Bondi Realty (Facebook) about selling once this week');
    expect(intentText(fact({ kind: 'social_buy', address: '@bondirealty', count: 2 }))).toBe('James wrote to @bondirealty about buying twice this week');
  });
  it('never says "will sell" or a price', () => {
    for (const k of ['social_sell', 'social_buy', 'own_home', 'own_market', 'repeat_view', 'long_look'] as const) {
      const t = intentText(fact({ kind: k, count: 5, seconds: 600 }));
      expect(t).not.toMatch(/\$|will sell|is selling|worth/i);
    }
  });
});

describe('intentLines', () => {
  it('one line per contact, their strongest signal, sellers first', () => {
    const lines = intentLines([
      fact({ contactId: 'b', name: 'Bea', kind: 'repeat_view', count: 5 }),
      fact({ contactId: 'a', name: 'Al', kind: 'long_look', count: 2, seconds: 300 }),
      fact({ contactId: 'a', name: 'Al', kind: 'own_market', count: 2 }),
      fact({ contactId: 'c', name: 'Cy', kind: 'own_home', count: 1 }),
    ]);
    expect(lines.map((l) => [l.name, l.side])).toEqual([['Cy', 'seller'], ['Al', 'seller'], ['Bea', 'buyer']]);
    expect(lines[1]!.text).toContain('sold prices');
  });
  it('what they wrote to the agency beats what they did on the site', () => {
    const [line] = intentLines([fact({ kind: 'own_home', count: 3 }), fact({ kind: 'social_sell', address: 'Our Page', count: 1 })]);
    expect(line!.text).toContain('wrote to Our Page about selling');
    expect(line!.side).toBe('seller');
    expect(intentLines([fact({ kind: 'social_buy', count: 1 })])[0]!.side).toBe('buyer');
  });

  it('the stronger count wins within a kind, and the list stops at max', () => {
    const lines = intentLines([fact({ count: 2, address: 'A' }), fact({ count: 4, address: 'B' })]);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.text).toContain('B 4 times');
    expect(intentLines(Array.from({ length: 30 }, (_, i) => fact({ contactId: `c${i}` })), 10)).toHaveLength(10);
  });
});
