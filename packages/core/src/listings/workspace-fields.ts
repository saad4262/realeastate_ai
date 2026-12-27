import type { AuthorityInput } from './listing-schema';

/** ADR 0139: "AL-00248" — the agency's short number for a listing, or null before the backfill gave it one. */
export function listingNumberLabel(n: number | null | undefined): string | null {
  return n === null || n === undefined ? null : `AL-${String(n).padStart(5, '0')}`;
}

/** "AL-00248", "al 248" or "248" → 248, for search. Anything else → null. */
export function parseListingNumber(q: string): number | null {
  const m = /^\s*(?:al[\s-]*)?0*(\d{1,9})\s*$/i.exec(q);
  return m ? Number(m[1]) : null;
}

type WorkspaceInput = {
  internalDescription?: string | null;
  features?: { interior: string[]; exterior: string[] } | null;
  nathersRating?: number | null;
  nearbyFacilities?: { label: string; detail: string }[] | null;
  authority?: AuthorityInput | null;
};

/**
 * ADR 0139: the listing columns for the console-only workspace facts. Only what was sent: an import or the assistant
 * sends none of them and leaves them as they are; the form sends each, null or empty to clear it.
 */
export function workspaceColumns(l: WorkspaceInput) {
  return {
    ...(l.internalDescription !== undefined ? { internalDescription: l.internalDescription || null } : {}),
    ...(l.features !== undefined
      ? { features: l.features && (l.features.interior.length || l.features.exterior.length) ? l.features : null }
      : {}),
    ...(l.nathersRating !== undefined ? { nathersRating: l.nathersRating === null ? null : String(l.nathersRating) } : {}),
    ...(l.nearbyFacilities !== undefined ? { nearbyFacilities: l.nearbyFacilities?.length ? l.nearbyFacilities : null } : {}),
    ...(l.authority !== undefined
      ? {
          authorityStatus: l.authority?.status ?? null,
          authoritySignedOn: l.authority?.signedOn ?? null,
          authorityExpiresOn: l.authority?.expiresOn ?? null,
          authorityRef: l.authority?.ref || null,
        }
      : {}),
  };
}
