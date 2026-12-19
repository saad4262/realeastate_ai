'use server';

import { revalidatePath } from 'next/cache';
import { mfaMark } from '@repo/core/permissions';
import { loadPlatformAdmin } from '@repo/core/platform';
import { hideReview, replyToReview, ReviewError } from '@repo/core/site-reviews';
import { getConsoleDb } from './db';
import { loadActor } from './load-actor';
import { requireActionUserId } from './auth-account';
import { sessionAuth } from './session-aal';

/**
 * Reviews in the console (ADR 0126). The actor is rebuilt from the session on every call and core asks can():
 * a reply is the reviewed agent's or an owner's/admin's; hiding is a platform admin's, with a reason, logged.
 */
export type ReviewActionResult = { ok: true } | { ok: false; error: string };

const fail = (err: unknown): ReviewActionResult =>
  err instanceof ReviewError || (err as Error)?.name === 'ReviewError' ? { ok: false, error: (err as Error).message } : { ok: false, error: 'Could not save that just now.' };

export async function replyReviewAction(reviewId: string, text: string): Promise<ReviewActionResult> {
  try {
    const actor = await loadActor(await requireActionUserId());
    if (!actor) return { ok: false, error: 'Sign in again.' };
    await replyToReview(getConsoleDb(), actor, reviewId, text);
    revalidatePath('/reviews');
    revalidatePath('/my-reviews');
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function hideReviewAction(reviewId: string, reason: string): Promise<ReviewActionResult> {
  try {
    const userId = await requireActionUserId();
    const admin = await loadPlatformAdmin(getConsoleDb(), userId);
    if (!admin) return { ok: false, error: 'Only a platform admin can hide a review.' };
    await hideReview(getConsoleDb(), { ...admin, ...mfaMark(admin, await sessionAuth(userId)) }, reviewId, reason);
    revalidatePath('/review-moderation');
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}
