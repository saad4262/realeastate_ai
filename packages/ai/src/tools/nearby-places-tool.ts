import { z } from 'zod';
import type { ToolContext, ToolOutcome } from './context';

/**
 * Nearby AI (ADR 0109). The model names a listing and Google place types; the coordinates are the listing's own,
 * read here, so the model has no field to send a point in. Every distance in the result was measured in core.
 */
export const nearbyPlacesInput = z
  .object({
    listingId: z.string().uuid(),
    // Google's own type names; Google refuses one it does not know, and that comes back per type.
    types: z.array(z.string().trim().toLowerCase().regex(/^[a-z_]{2,40}$/)).min(1).max(5),
    radiusKm: z.number().min(0.2).max(5).optional(),
  })
  .strip();

export type NearbyPlacesInput = z.infer<typeof nearbyPlacesInput>;

export const NEARBY_DEFAULT_RADIUS_KM = 2;

export async function runNearbyPlaces(input: NearbyPlacesInput, ctx: ToolContext): Promise<ToolOutcome> {
  const home = await ctx.getListing(input.listingId);
  if (!home) {
    return { label: 'Looking around…', result: { found: false, note: 'No live listing with that id. Say so rather than guessing what is near it.' } };
  }
  if (home.latitude === null || home.longitude === null) {
    return { label: 'Looking around…', result: { found: false, note: `${home.address} has no map location on this site, so what is near it cannot be measured. Say so.` } };
  }
  const radiusKm = input.radiusKm ?? NEARBY_DEFAULT_RADIUS_KM;
  const groups = await ctx.nearbyPlaces({ at: { lat: home.latitude, lng: home.longitude }, types: [...new Set(input.types)], radiusKm });
  if ('error' in groups) return { isError: true, label: 'Looking around…', result: { error: groups.error } };
  return {
    label: `Looking around ${home.suburb}…`,
    result: {
      found: true,
      home: home.address,
      radiusKm,
      source: 'Google Maps',
      note: 'Nearest first. Distances are straight lines from the home, measured by this site, never walking or driving time. Quote names, counts and distances exactly as given; countIsAtLeast means "at least this many". Say the places are from Google Maps.',
      groups,
    },
  };
}
