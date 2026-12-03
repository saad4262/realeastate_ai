import { distanceKm } from './distance';
import { googleApiKey } from './provider-google';

/**
 * Nearby AI (ADR 0109): places of a few Google types around one point, nearest first, with the straight-line
 * distance measured here — never by the model (#4). Places API (New) `searchNearby`; nothing is stored, because
 * Google's terms forbid caching what it returns.
 */

const NEARBY_URL = 'https://places.googleapis.com/v1/places:searchNearby';
const TIMEOUT_MS = 5000;
/** Google's own ceiling for one searchNearby request; a count of 20 means "20 or more". */
const MAX_PER_TYPE = 20;
/** shortcut: per turn only, the AI daily cap bounds turns; set a daily quota on the key in the Google console as the hard stop. */
export const NEARBY_REQUESTS_PER_TURN = 10;

export type NearbyPlace = { name: string; address: string | null; distance: string };
export type NearbyGroup =
  | { type: string; count: number; countIsAtLeast: boolean; places: NearbyPlace[] }
  | { type: string; error: string };
export type NearbyPlacesAsk = { at: { lat: number; lng: number }; types: string[]; radiusKm: number };
export type NearbyPlacesFinder = (ask: NearbyPlacesAsk) => Promise<NearbyGroup[] | { error: string }>;

type GoogleNearby = {
  places?: { displayName?: { text?: string }; shortFormattedAddress?: string; location?: { latitude?: number; longitude?: number } }[];
};

/** "350 m" under a kilometre (to the nearest 10 m), "1.4 km" from there. */
export function placeDistanceLabel(km: number): string {
  return km < 1 ? `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m` : `${km.toFixed(1)} km`;
}

/**
 * One finder per chat turn: it counts its own Google requests, so a turn that asks for every type around every
 * home stops at the cap instead of spending without limit.
 */
export function nearbyPlacesFinder(deps: { key?: string | null; fetch?: typeof fetch } = {}): NearbyPlacesFinder {
  const key = deps.key === undefined ? googleApiKey() : deps.key;
  const doFetch = deps.fetch ?? fetch;
  let used = 0;

  async function one(ask: NearbyPlacesAsk, type: string): Promise<NearbyGroup | 'unavailable'> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await doFetch(NEARBY_URL, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'X-Goog-Api-Key': key!,
          'X-Goog-FieldMask': 'places.displayName,places.shortFormattedAddress,places.location',
        },
        body: JSON.stringify({
          includedTypes: [type],
          maxResultCount: MAX_PER_TYPE,
          rankPreference: 'DISTANCE',
          languageCode: 'en',
          regionCode: 'AU',
          locationRestriction: { circle: { center: { latitude: ask.at.lat, longitude: ask.at.lng }, radius: ask.radiusKm * 1000 } },
        }),
      });
      // 400 is Google refusing the type itself ("Unsupported types"); anything else is the service, not the ask.
      if (res.status === 400) return { type, error: `"${type}" is not a Google place type. Try a listed one.` };
      if (!res.ok) return 'unavailable';
      const body = (await res.json()) as GoogleNearby;
      const places = (body.places ?? [])
        .filter((p) => p.displayName?.text && typeof p.location?.latitude === 'number' && typeof p.location?.longitude === 'number')
        .map((p) => ({ p, km: distanceKm(ask.at, { lat: p.location!.latitude!, lng: p.location!.longitude! }) }))
        .sort((a, b) => a.km - b.km)
        .map(({ p, km }) => ({ name: p.displayName!.text!, address: p.shortFormattedAddress ?? null, distance: placeDistanceLabel(km) }));
      return { type, count: places.length, countIsAtLeast: (body.places?.length ?? 0) >= MAX_PER_TYPE, places };
    } catch {
      return 'unavailable';
    } finally {
      clearTimeout(timer);
    }
  }

  return async (ask) => {
    if (!key) return { error: 'Nearby places are not set up on this site yet.' };
    if (used + ask.types.length > NEARBY_REQUESTS_PER_TURN) {
      return { error: `That is as many place lookups as one answer can make (${NEARBY_REQUESTS_PER_TURN}). Answer with what you have and offer to look up more next.` };
    }
    used += ask.types.length;
    const groups = await Promise.all(ask.types.map((t) => one(ask, t)));
    if (groups.every((g) => g === 'unavailable')) return { error: 'Google could not be reached for nearby places just now.' };
    return groups.map((g, i) => (g === 'unavailable' ? { type: ask.types[i]!, error: 'Google did not answer for this type just now.' } : g));
  };
}
