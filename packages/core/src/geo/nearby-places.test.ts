import { describe, expect, it } from 'vitest';
import { NEARBY_REQUESTS_PER_TURN, nearbyPlacesFinder, placeDistanceLabel } from './nearby-places';

const HOME = { lat: -38.0806, lng: 145.4864 };

function fakeFetch(answer: (type: string) => { status: number; body?: unknown }) {
  const calls: { headers: Record<string, string>; body: Record<string, unknown> }[] = [];
  const fn = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { includedTypes: string[] };
    calls.push({ headers: init.headers as Record<string, string>, body: body as unknown as Record<string, unknown> });
    const a = answer(body.includedTypes[0]!);
    return new Response(JSON.stringify(a.body ?? {}), { status: a.status });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

const place = (name: string, lat: number, lng: number) => ({ displayName: { text: name }, shortFormattedAddress: `${name} St`, location: { latitude: lat, longitude: lng } });

describe('Nearby AI: Google places around a home (ADR 0109)', () => {
  it('asks Google for one type per request around the home, and measures each distance itself, nearest first', async () => {
    const { fn, calls } = fakeFetch(() => ({ status: 200, body: { places: [place('Far School', -38.0906, 145.4864), place('Near School', -38.0826, 145.4864)] } }));
    const out = await nearbyPlacesFinder({ key: 'k', fetch: fn })({ at: HOME, types: ['school'], radiusKm: 2 });
    expect(calls[0]!.headers['X-Goog-Api-Key']).toBe('k');
    expect(calls[0]!.body).toMatchObject({ includedTypes: ['school'], rankPreference: 'DISTANCE', locationRestriction: { circle: { center: { latitude: HOME.lat, longitude: HOME.lng }, radius: 2000 } } });
    expect(out).toEqual([
      {
        type: 'school',
        count: 2,
        countIsAtLeast: false,
        places: [
          { name: 'Near School', address: 'Near School St', distance: '220 m' },
          { name: 'Far School', address: 'Far School St', distance: '1.1 km' },
        ],
      },
    ]);
  });

  it('says "at least" when Google returned its full 20', async () => {
    const twenty = Array.from({ length: 20 }, (_, i) => place(`Bank ${i}`, HOME.lat + i * 0.001, HOME.lng));
    const out = await nearbyPlacesFinder({ key: 'k', fetch: fakeFetch(() => ({ status: 200, body: { places: twenty } })).fn })({ at: HOME, types: ['bank'], radiusKm: 2 });
    expect(out).toMatchObject([{ type: 'bank', count: 20, countIsAtLeast: true }]);
  });

  it('a type Google refuses comes back on its own; the others still answer', async () => {
    const { fn } = fakeFetch((t) => (t === 'bogus_type' ? { status: 400 } : { status: 200, body: {} }));
    const out = await nearbyPlacesFinder({ key: 'k', fetch: fn })({ at: HOME, types: ['park', 'bogus_type'], radiusKm: 1 });
    expect(out).toEqual([
      { type: 'park', count: 0, countIsAtLeast: false, places: [] },
      { type: 'bogus_type', error: '"bogus_type" is not a Google place type. Try a listed one.' },
    ]);
  });

  it('no key → a plain error and no request; Google down → an error, not "nothing nearby"', async () => {
    const none = fakeFetch(() => ({ status: 200 }));
    expect(await nearbyPlacesFinder({ key: null, fetch: none.fn })({ at: HOME, types: ['school'], radiusKm: 2 })).toEqual({ error: 'Nearby places are not set up on this site yet.' });
    expect(none.calls).toHaveLength(0);
    const down = await nearbyPlacesFinder({ key: 'k', fetch: fakeFetch(() => ({ status: 403 })).fn })({ at: HOME, types: ['school'], radiusKm: 2 });
    expect(down).toEqual({ error: 'Google could not be reached for nearby places just now.' });
  });

  it(`stops at ${NEARBY_REQUESTS_PER_TURN} Google requests in one turn`, async () => {
    const { fn, calls } = fakeFetch(() => ({ status: 200, body: {} }));
    const find = nearbyPlacesFinder({ key: 'k', fetch: fn });
    const five = ['school', 'bank', 'park', 'cafe', 'gym'];
    expect(Array.isArray(await find({ at: HOME, types: five, radiusKm: 2 }))).toBe(true);
    expect(Array.isArray(await find({ at: HOME, types: five, radiusKm: 2 }))).toBe(true);
    expect(await find({ at: HOME, types: ['school'], radiusKm: 2 })).toMatchObject({ error: expect.stringContaining('as many place lookups as one answer can make') });
    expect(calls).toHaveLength(NEARBY_REQUESTS_PER_TURN);
    // A new turn is a new finder, with its own count.
    expect(Array.isArray(await nearbyPlacesFinder({ key: 'k', fetch: fn })({ at: HOME, types: ['school'], radiusKm: 2 }))).toBe(true);
  });

  it('labels a distance in metres under a kilometre and in km from there', () => {
    expect(placeDistanceLabel(0.004)).toBe('10 m');
    expect(placeDistanceLabel(0.347)).toBe('350 m');
    expect(placeDistanceLabel(1.04)).toBe('1.0 km');
    expect(placeDistanceLabel(2.36)).toBe('2.4 km');
  });
});
