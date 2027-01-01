'use server';

import { revalidateTag } from 'next/cache';
import { after } from 'next/server';
import { ensureAppUser } from '@repo/core/identity';
import { noticeMailFromEnv } from '@repo/core/email';
import { deleteMyReview, myReview, notifyNewReview, reportReview, ReviewError, saveReview, type ReviewTarget } from '@repo/core/site-reviews';
import { getWebDb } from './db';
import { verifiedWebUserForAction } from './session';
import { REVIEWS_TAG } from './cached';

/**
 * Reviews on the public site (ADR 0128). The person is the verified session, never the form; core decides whether they
 * may review (email verified on auth.users, not a member of that agency) and which agency it belongs to.
 */
export type SiteReviewResult = { ok: true } | { ok: false; error: string; signIn?: boolean };

async function who() {
  const user = await verifiedWebUserForAction();
  if (!user) return null;
  // review.author_id references our own user row; someone who signed in and came straight here may not have one yet.
  await ensureAppUser(getWebDb(), { realm: 'web', id: user.id, email: user.email ?? '', ...(user.label ? { name: user.label } : {}) });
  return { userId: user.id };
}

const fail = (err: unknown): SiteReviewResult =>
  err instanceof ReviewError || (err as Error)?.name === 'ReviewError' ? { ok: false, error: (err as Error).message } : { ok: false, error: 'Could not save that just now. Please try again.' };

export async function saveReviewAction(target: ReviewTarget, input: unknown): Promise<SiteReviewResult> {
  try {
    const actor = await who();
    if (!actor) return { ok: false, error: 'Sign in to write a review.', signIn: true };
    const { reviewId, created } = await saveReview(getWebDb(), actor, target, input);
    revalidateTag(REVIEWS_TAG);
    if (created) {
      const mail = noticeMailFromEnv();
      if (mail) after(() => notifyNewReview(getWebDb(), mail, reviewId).catch(() => undefined));
    }
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function deleteReviewAction(reviewId: string): Promise<SiteReviewResult> {
  try {
    const actor = await who();
    if (!actor) return { ok: false, error: 'Sign in first.', signIn: true };
    const done = await deleteMyReview(getWebDb(), actor, reviewId);
    revalidateTag(REVIEWS_TAG);
    return done ? { ok: true } : { ok: false, error: 'That review is not yours, or is gone.' };
  } catch (err) {
    return fail(err);
  }
}

export async function reportReviewAction(reviewId: string, reason: string): Promise<SiteReviewResult> {
  try {
    const actor = await who();
    if (!actor) return { ok: false, error: 'Sign in to report a review.', signIn: true };
    await reportReview(getWebDb(), actor, reviewId, reason);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** The signed-in person's own review here, to edit it; null when signed out or none. */
export async function myReviewAction(target: ReviewTarget): Promise<{ id: string; stars: number; comment: string } | null> {
  try {
    const user = await verifiedWebUserForAction();
    return user ? await myReview(getWebDb(), { userId: user.id }, target) : null;
  } catch {
    return null;
  }
}
