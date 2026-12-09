import { describe, expect, it } from 'vitest';
import { adLandingSearch, firstTouchFrom, firstTouchSchema, parsePrice } from './first-touch';

const q = (s: string) => new URLSearchParams(s);

describe('parsePrice', () => {
  it('reads the ways an ad writes a price, and nothing else', () => {
    expect(parsePrice('1200000')).toBe(1_200_000);
    expect(parsePrice('$1,200,000')).toBe(1_200_000);
    expect(parsePrice('1.2m')).toBe(1_200_000);
    expect(parsePrice('850K')).toBe(850_000);
    for (const bad of [null, '', 'cheap', '-5', '0', '1e9', '999999999999', '1.2b']) expect(parsePrice(bad)).toBeNull();
  });
});

describe('adLandingSearch (ADR 0114)', () => {
  it('turns an ad link into the search page\'s own filters, carrying the utm words', () => {
    const out = q(adLandingSearch(q('suburb=Bondi&state=nsw&beds=3&price_max=1.2m&price_min=900k&type=House&intent=buy&utm_source=facebook&utm_campaign=bondi-3bed&fbclid=abc'))!);
    expect(Object.fromEntries(out)).toEqual({
      suburb: 'Bondi', state: 'NSW', beds: '3', type: 'house', channel: 'sale', priceFrom: '900000', priceTo: '1200000',
      utm_source: 'facebook', utm_campaign: 'bondi-3bed', fbclid: 'abc',
    });
  });

  it('reads a price range, either way round', () => {
    expect(Object.fromEntries(q(adLandingSearch(q('suburb=Manly&price_range=1.5m-900k'))!))).toMatchObject({ priceFrom: '900000', priceTo: '1500000' });
    expect(Object.fromEntries(q(adLandingSearch(q('price=800k to 1m'))!))).toEqual({ priceFrom: '800000', priceTo: '1000000' });
  });

  it('is null for a link with no filter (a bare utm link stays on the guide)', () => {
    expect(adLandingSearch(q('utm_source=google&gclid=x'))).toBeNull();
    expect(adLandingSearch(q(''))).toBeNull();
  });

  it('drops what is not a real filter: odd places, states, types, counts and prices', () => {
    expect(adLandingSearch(q('suburb=<script>&state=XX&type=castle&beds=99&price_max=lots'))).toBeNull();
    expect(Object.fromEntries(q(adLandingSearch(q('suburb=St Kilda East&beds=0&baths=2&postcode=3183'))!))).toEqual({ suburb: 'St Kilda East', baths: '2', postcode: '3183' });
  });
});

describe('firstTouchFrom', () => {
  it('keeps the utm words, says a click id came without keeping it, and the referring host', () => {
    const t = firstTouchFrom(new URL('https://findoraaus.com.au/search?suburb=Bondi&utm_source=facebook&utm_medium=paid&fbclid=SECRET'), 'https://l.facebook.com/x?y=1');
    expect(t).toEqual({ source: 'facebook', medium: 'paid', clickId: 'fbclid', landing: '/search', referrerHost: 'l.facebook.com' });
    expect(JSON.stringify(t)).not.toContain('SECRET');
  });

  it('is null without an ad\'s words; our own site is not a referrer', () => {
    expect(firstTouchFrom(new URL('https://findoraaus.com.au/search?suburb=Bondi'), 'https://www.google.com/')).toBeNull();
    expect(firstTouchFrom(new URL('https://findoraaus.com.au/?utm_source=x'), 'https://findoraaus.com.au/home')).toEqual({ source: 'x', landing: '/' });
  });

  it('the schema strips anything else a browser sends', () => {
    expect(firstTouchSchema.parse({ source: 'x', email: 'a@b.c', clickIdValue: 'abc' })).toEqual({ source: 'x' });
    expect(firstTouchSchema.safeParse({ landing: 'https://evil' }).success).toBe(false);
  });
});
