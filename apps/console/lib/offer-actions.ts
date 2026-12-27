'use server';

import { revalidatePath } from 'next/cache';
import { LeadTriageError, logOffer, respondToOffer, type LogOfferInput, type OfferResponse } from '@repo/core/leads';
import { getConsoleDb } from './db';
import { loadListingActor } from './load-actor';
import { requireActionUserId } from './auth-account';

/**
 * ADR 0139: Log Offer and the answer to an offer, from a listing's Offers & Transactions tab. The actor is rebuilt from
 * the session, with its listing links, on every call; who may do what is core's can(). Nothing here is public: an
 * offer's terms never reach apps/web (core's public-privacy test).
 */

export type OfferActionResult = { ok: true; leadId?: string } | { ok: false; error: string };

function refresh(listingId: string) {
  for (const base of ['/live-listings', '/listings']) {
    revalidatePath(`${base}/${listingId}/edit`);
    revalidatePath(base);
    revalidatePath(`${base}/all`);
  }
  // The inbox counts new offers, and lists this one.
  revalidatePath('/leads');
  revalidatePath('/my-leads');
}

function fail(err: unknown): { ok: false; error: string } {
  if (err instanceof LeadTriageError) return { ok: false, error: err.message };
  console.error('[offers] action failed', err instanceof Error ? err.message : err);
  return { ok: false, error: 'That offer could not be saved. Try again.' };
}

export async function logOfferAction(input: LogOfferInput): Promise<OfferActionResult> {
  // Outside the try: a missing session must read as signed out, not as a failed save.
  const userId = await requireActionUserId();
  try {
    const actor = await loadListingActor(userId);
    if (!actor) return { ok: false, error: 'Database is not configured.' };
    const { leadId } = await logOffer(getConsoleDb(), actor, input);
    if (typeof input.listingId === 'string') refresh(input.listingId);
    return { ok: true, leadId };
  } catch (err) {
    return fail(err);
  }
}

export async function respondToOfferAction(listingId: string, leadId: string, status: OfferResponse, counterAmount: string | null): Promise<OfferActionResult> {
  const userId = await requireActionUserId();
  try {
    const actor = await loadListingActor(userId);
    if (!actor) return { ok: false, error: 'Database is not configured.' };
    await respondToOffer(getConsoleDb(), actor, leadId, { status, counterAmount: counterAmount === null || counterAmount === '' ? null : (counterAmount as unknown as number) });
    refresh(listingId);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}
