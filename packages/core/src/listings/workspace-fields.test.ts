import { describe, expect, it } from 'vitest';
import { listingNumberLabel, parseListingNumber, workspaceColumns } from './workspace-fields';
import { authoritySchema, featuresSchema, listingDraftSchema, nearbyFacilitiesSchema } from './listing-schema';

describe('the listing number (ADR 0139)', () => {
  it('reads as AL- and five digits, and grows past them', () => {
    expect(listingNumberLabel(248)).toBe('AL-00248');
    expect(listingNumberLabel(123456)).toBe('AL-123456');
    expect(listingNumberLabel(null)).toBeNull();
  });

  it('is found from how people type it, and nothing else', () => {
    for (const q of ['AL-00248', 'al 248', 'AL248', '248', ' 00248 ']) expect(parseListingNumber(q)).toBe(248);
    for (const q of ['12 Smith St', 'AL-', 'ALX-1', '1.5', '', 'AL-1234567890']) expect(parseListingNumber(q)).toBeNull();
  });
});

describe('the workspace facts written to the listing (ADR 0139)', () => {
  it('leaves alone every fact that was not sent — an import or the assistant sends none', () => {
    expect(workspaceColumns({})).toEqual({});
  });

  it('clears a fact sent empty', () => {
    expect(
      workspaceColumns({ internalDescription: '', features: { interior: [], exterior: [] }, nathersRating: null, nearbyFacilities: [], authority: null }),
    ).toEqual({
      internalDescription: null,
      features: null,
      nathersRating: null,
      nearbyFacilities: null,
      authorityStatus: null,
      authoritySignedOn: null,
      authorityExpiresOn: null,
      authorityRef: null,
    });
  });

  it('writes the authority to its four columns, and NatHERS as the decimal it is', () => {
    expect(
      workspaceColumns({ nathersRating: 7.5, authority: { status: 'signed', signedOn: '2026-11-01', expiresOn: '2027-02-01', ref: '' } }),
    ).toEqual({
      nathersRating: '7.5',
      authorityStatus: 'signed',
      authoritySignedOn: '2026-11-01',
      authorityExpiresOn: '2027-02-01',
      authorityRef: null,
    });
  });
});

describe('the workspace fields on the form (ADR 0139)', () => {
  it('a signed authority needs both dates, and cannot end before it starts', () => {
    expect(authoritySchema.safeParse({ status: 'signed', signedOn: '2026-11-01', expiresOn: null, ref: null }).success).toBe(false);
    expect(authoritySchema.safeParse({ status: 'signed', signedOn: '2026-11-01', expiresOn: '2026-10-01', ref: null }).success).toBe(false);
    expect(authoritySchema.safeParse({ status: 'signed', signedOn: '2026-11-01', expiresOn: '2026-11-01', ref: 'EA-1' }).success).toBe(true);
    // Pending has no dates yet.
    expect(authoritySchema.safeParse({ status: 'pending', signedOn: null, expiresOn: null, ref: null }).success).toBe(true);
    expect(authoritySchema.safeParse({ status: 'active', signedOn: null, expiresOn: null, ref: null }).success).toBe(false);
    expect(authoritySchema.safeParse({ status: 'pending', signedOn: '1/11/2026', expiresOn: null, ref: null }).success).toBe(false);
  });

  it('features and places are short lists of short phrases', () => {
    expect(featuresSchema.safeParse({ interior: ['Ducted heating'], exterior: [] }).success).toBe(true);
    expect(featuresSchema.safeParse({ interior: ['x'.repeat(61)], exterior: [] }).success).toBe(false);
    expect(featuresSchema.safeParse({ interior: Array(41).fill('Pool'), exterior: [] }).success).toBe(false);
    expect(nearbyFacilitiesSchema.safeParse(Array(13).fill({ label: 'Station', detail: '5 min walk' })).success).toBe(false);
    expect(nearbyFacilitiesSchema.safeParse([{ label: '', detail: '5 min walk' }]).success).toBe(false);
  });

  it('NatHERS is 0 to 10 stars, one decimal at most', () => {
    const base = { channel: 'sale', headline: 'Three-bedroom home close to the station', priceDisplay: 'Offers over $700,000' };
    const nathers = (v: unknown) => listingDraftSchema.safeParse({ ...base, nathersRating: v });
    expect(nathers(7.5).success).toBe(true);
    expect(nathers(null).success).toBe(true);
    expect(nathers(10.5).success).toBe(false);
    expect(nathers(7.25).success).toBe(false);
    expect(nathers(-1).success).toBe(false);
  });
});
