'use server';

import { revalidatePath } from 'next/cache';
import {
  approveListings,
  createListing,
  deleteListing,
  recordPastSale,
  setListingStatus,
  toListingError,
  updateListing,
  type ListingErrorCode,
  type ListingStatus,
  type SettableStatus,
} from '@repo/core/listings';
import {
  resolvePlace,
  reverseGeocode,
  suggestPlaces,
  type PlaceKind,
  type PlaceSuggestion,
} from '@repo/core/geo';
import { getConsoleDb } from './db';
import { loadListingActor } from './load-actor';
import { requireActionUserId } from './auth-account';
import { revalidateWeb } from './revalidate-web';

export type CreateListingActionResult =
  | { ok: true; listingId: string; propertyId: string }
  | { ok: false; error: string; code: ListingErrorCode; field?: string };

/**
 * Both surfaces post here. The actor is rebuilt from the session rather than
 * taken from the caller, so the agency a listing lands in is never something
 * the browser gets to choose.
 */
export async function createListingAction(
  input: unknown,
): Promise<CreateListingActionResult> {
  // Outside the try: a missing session throws, and catching that would turn
  // "not signed in" into a confusing "could not save the listing".
  const userId = await requireActionUserId();

  try {
    const actor = await loadListingActor(userId);
    if (!actor) {
      return {
        ok: false,
        error: 'Database is not configured — listings cannot be saved.',
        code: 'unknown',
      };
    }

    const result = await createListing(getConsoleDb(), actor, input);

    revalidatePath('/live-listings');
    revalidatePath('/listings');
    revalidatePath('/listings/all');
    revalidatePath('/live-listings/all');
    // A draft is not public, so nothing to clear there yet — but the suburb and
    // property-type filter lists are built from live listings and this may be
    // the first one in a new suburb once it is published.
    await revalidateWeb();

    return { ok: true, listingId: result.listingId, propertyId: result.propertyId };
  } catch (err) {
    // Never hand a raw ZodError to the UI — it serialises as a JSON issue array.
    const e = toListingError(err);
    return { ok: false, error: e.message, code: e.code, field: e.field };
  }
}

/**
 * "Already sold" from the Add listing form (ADR 0138, amended 2026-12-27): a past sale typed in, written as a listing
 * and recorded `sold` in one transaction by core's recordPastSale, which also refuses a lease and the same sale twice.
 * The sale history of the address is public from here on, which is why it asks `listing:sell` like Mark as sold.
 */
export async function recordPastSaleAction(input: unknown, sold: unknown): Promise<CreateListingActionResult> {
  const userId = await requireActionUserId();
  try {
    const actor = await loadListingActor(userId);
    if (!actor) return { ok: false, error: 'Database is not configured — listings cannot be saved.', code: 'unknown' };
    const result = await recordPastSale(getConsoleDb(), actor, input, sold);
    revalidatePath('/live-listings');
    revalidatePath('/listings');
    revalidatePath('/listings/all');
    revalidatePath('/live-listings/all');
    // The sale is on the address's public history now.
    await revalidateWeb();
    return { ok: true, listingId: result.listingId, propertyId: result.propertyId };
  } catch (err) {
    const e = toListingError(err);
    return { ok: false, error: e.message, code: e.code, field: e.field };
  }
}

export type SetStatusActionResult =
  | { ok: true; status: ListingStatus }
  | { ok: false; error: string; code: ListingErrorCode };

/**
 * Publish, withdraw, or record a sale. Separate from creation — non-negotiable #7.
 *
 * `sold` is the one transition that carries data with it, and the only way a
 * sale price is ever written. The figures are passed straight through as
 * `unknown`: `soldDetailsSchema` in packages/core is what validates them, so
 * this layer has no second copy of the rules to disagree with.
 */
export async function setListingStatusAction(
  listingId: string,
  next: SettableStatus,
  sold?: unknown,
): Promise<SetStatusActionResult> {
  const userId = await requireActionUserId();

  try {
    // loadListingActor, not loadActor: listing:publish and listing:sell both
    // consult listing_agent for anyone who is not an agency admin.
    const actor = await loadListingActor(userId);
    if (!actor) {
      return { ok: false, error: 'Database is not configured.', code: 'unknown' };
    }

    const result = await setListingStatus(getConsoleDb(), actor, listingId, next, sold);

    revalidatePath('/live-listings');
    revalidatePath('/listings');
    revalidatePath('/listings/all');
    revalidatePath('/live-listings/all');
    // The listing's own workspace shows the status too, and now moves it from its header.
    revalidatePath(`/live-listings/${listingId}/edit`);
    revalidatePath(`/listings/${listingId}/edit`);
    /**
     * Publishing, withdrawing and selling are exactly the moments the public
     * site is wrong until it is told.
     *
     * A sale matters most: it is the transition that makes /listing/<id> start
     * 404ing and /property/<propertyId> start existing. Both hang off the global
     * listings tag, which this always clears, so one call covers it.
     */
    await revalidateWeb(listingId);

    return { ok: true, status: result.status };
  } catch (err) {
    const e = toListingError(err);
    return { ok: false, error: e.message, code: e.code };
  }
}

export type ApproveListingsActionResult =
  | { ok: true; approved: number; skipped: number; remaining: number }
  | { ok: false; error: string; code: ListingErrorCode };

/**
 * Approve waiting listings in bulk: the ones picked, or — with no ids — every
 * one waiting. Same rule as approving one at a time (core asks can() for
 * listing:publish per listing and only moves what is still pending).
 */
export async function approveListingsAction(ids?: string[]): Promise<ApproveListingsActionResult> {
  const userId = await requireActionUserId();

  try {
    const actor = await loadListingActor(userId);
    if (!actor) {
      return { ok: false, error: 'Database is not configured.', code: 'unknown' };
    }

    const result = await approveListings(getConsoleDb(), actor, ids ? { ids } : {});

    revalidatePath('/live-listings');
    revalidatePath('/listings');
    revalidatePath('/listings/all');
    revalidatePath('/live-listings/all');
    if (result.approved) await revalidateWeb();

    return { ok: true, ...result };
  } catch (err) {
    const e = toListingError(err);
    return { ok: false, error: e.message, code: e.code };
  }
}

export type UpdateListingActionResult =
  | { ok: true; listingId: string; addressChanged: boolean }
  | { ok: false; error: string; code: ListingErrorCode; field?: string };

/**
 * Edit an existing listing.
 *
 * The listing id comes from the caller but the agency never does: the actor is
 * rebuilt from the session, and updateListing refuses anything outside it. An
 * id belonging to another agency is a "not found", not an edit.
 */
export async function updateListingAction(
  listingId: string,
  input: unknown,
): Promise<UpdateListingActionResult> {
  const userId = await requireActionUserId();

  try {
    // loadListingActor, not loadActor: listing:edit consults listing_agent for
    // anyone who is not an agency admin.
    const actor = await loadListingActor(userId);
    if (!actor) {
      return { ok: false, error: 'Database is not configured.', code: 'unknown' };
    }

    const result = await updateListing(getConsoleDb(), actor, listingId, input);

    revalidatePath('/live-listings');
    revalidatePath('/listings');
    revalidatePath('/listings/all');
    revalidatePath('/live-listings/all');
    revalidatePath(`/live-listings/${listingId}/edit`);
    revalidatePath(`/listings/${listingId}/edit`);
    await revalidateWeb(listingId);

    return { ok: true, listingId: result.listingId, addressChanged: result.addressChanged };
  } catch (err) {
    const e = toListingError(err);
    return { ok: false, error: e.message, code: e.code, field: e.field };
  }
}

export type DeleteListingActionResult =
  | { ok: true; listingId: string }
  | { ok: false; error: string; code: ListingErrorCode };

/**
 * Delete a listing for good.
 *
 * Admin-only, and refused outright for anything live, under offer or sold —
 * both decisions live in packages/core, not here, so the rule is the same
 * however it is reached.
 */
export async function deleteListingAction(
  listingId: string,
): Promise<DeleteListingActionResult> {
  const userId = await requireActionUserId();

  try {
    const actor = await loadListingActor(userId);
    if (!actor) {
      return { ok: false, error: 'Database is not configured.', code: 'unknown' };
    }

    const result = await deleteListing(getConsoleDb(), actor, listingId);

    revalidatePath('/live-listings');
    revalidatePath('/listings');
    revalidatePath('/listings/all');
    revalidatePath('/live-listings/all');
    await revalidateWeb(listingId);

    return { ok: true, listingId: result.listingId };
  } catch (err) {
    const e = toListingError(err);
    return { ok: false, error: e.message, code: e.code };
  }
}

/**
 * Address autocomplete for the listing form and the territory picker.
 *
 * A server action rather than a route handler so the provider key stays on the
 * server and the browser never learns it exists. Returns an empty list rather
 * than an error on any failure: a dropdown that cannot suggest is a dropdown
 * the agent types past, not a broken form.
 */
export async function suggestPlacesAction(
  query: string,
  kinds?: PlaceKind[],
): Promise<PlaceSuggestion[]> {
  // Signed-in only. Without this the action is an open, billable proxy to a
  // paid geocoder that anyone who reads the page source can call.
  await requireActionUserId();

  try {
    return await suggestPlaces(getConsoleDb(), query, { kinds });
  } catch {
    return [];
  }
}

/**
 * Turn a chosen suggestion into an address with coordinates.
 *
 * Returned to the browser so the form can fill its own fields and hand the
 * coordinates back on save — which is what stops the server geocoding an
 * address the provider pinned thirty seconds ago.
 */
export async function resolvePlaceAction(id: string) {
  await requireActionUserId();

  try {
    return await resolvePlace(getConsoleDb(), id);
  } catch {
    return null;
  }
}

/**
 * A point on the map back to an address.
 *
 * What makes a dragged pin checkable: the agent moves the marker and is told
 * which address they landed on, rather than being left with two numbers.
 * Returns null rather than throwing — a pin the geocoder cannot name is still
 * a valid pin, and the agent may well know better than it does.
 */
export async function reverseGeocodeAction(lat: number, lng: number) {
  await requireActionUserId();

  try {
    return await reverseGeocode(getConsoleDb(), lat, lng);
  } catch {
    return null;
  }
}
