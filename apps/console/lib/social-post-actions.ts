'use server';

import { revalidatePath } from 'next/cache';
import { tokenKeysFromEnv } from '@repo/core/integrations';
import {
  deleteSocialPost,
  draftSocialCaption,
  publishSocialPost,
  runSocialPublishing,
  saveSocialDraft,
  signSocialRead,
  signSocialUpload,
  SocialError,
  SocialStorageError,
  unscheduleSocialPost,
} from '@repo/core/social';
import { newSocialKey, SOCIAL_MEDIA_TYPES, SOCIAL_POST_PLATFORMS, type SaveDraftInput, type SocialPostPlatform } from '@repo/core/social/schema';
import { can } from '@repo/core/permissions';
import { socialCaptionDrafterFromEnv } from '@repo/ai/social-caption';
import { getConsoleDb } from './db';
import { loadListingActor } from './load-actor';
import { requireActionUserId } from './auth-account';

/**
 * Social posts (ADR 0117). Every action rebuilds the actor from the session; core asks can() and checks the post. The
 * browser never sees a token or chooses a storage path. Only `publishPostAction` lets a post leave, and only because
 * the person pressed Publish or Schedule.
 */

type Fail = { ok: false; error: string };
const fail = (err: unknown, fallback: string): Fail => {
  if (err instanceof SocialError || err instanceof SocialStorageError) return { ok: false, error: err.message };
  console.error('[social-posts] action failed', err instanceof Error ? err.message : err);
  return { ok: false, error: fallback };
};

async function actor() {
  const userId = await requireActionUserId();
  const a = await loadListingActor(userId);
  if (!a) throw new SocialError('unavailable', 'Database is not configured.');
  return a;
}

function refresh() {
  revalidatePath('/social-posts');
  revalidatePath('/my-social-posts');
}

/** Step 1 of an upload: a signed URL for one new key under this agency, after the type and size are checked. */
export async function signSocialUploadAction(file: { type: string; size: number }): Promise<{ ok: true; uploadUrl: string; token: string; key: string } | Fail> {
  try {
    const who = await actor();
    if (!who.agencyId || !can(who, 'social_post:create', { type: 'social_post', agencyId: who.agencyId })) throw new SocialError('forbidden', 'You may not write social posts');
    const type = SOCIAL_MEDIA_TYPES[String(file.type).toLowerCase()];
    if (!type) throw new SocialError('forbidden', 'JPEG photos, or MP4 or MOV videos');
    if (!Number.isFinite(file.size) || file.size <= 0 || file.size > type.maxBytes) throw new SocialError('forbidden', type.kind === 'image' ? 'Photos must be 8 MB or smaller' : 'Videos must be 200 MB or smaller');
    const key = newSocialKey(who.agencyId, file.type);
    const signed = await signSocialUpload(key);
    return { ok: true, ...signed, key };
  } catch (err) {
    return fail(err, 'The upload could not start. Try again.');
  }
}

/** A short-lived link to show an uploaded photo or video in the composer (the bucket is private). */
export async function previewSocialMediaAction(key: string): Promise<{ ok: true; url: string } | Fail> {
  try {
    const who = await actor();
    if (!who.agencyId || !key.startsWith(`posts/${who.agencyId}/`)) throw new SocialError('forbidden', 'Not this agency’s file');
    return { ok: true, url: await signSocialRead(key, 3600) };
  } catch (err) {
    return fail(err, 'The preview could not be shown.');
  }
}

export async function saveSocialDraftAction(input: SaveDraftInput): Promise<{ ok: true; id: string } | Fail> {
  try {
    const r = await saveSocialDraft(getConsoleDb(), await actor(), input);
    refresh();
    return { ok: true, id: r.id };
  } catch (err) {
    return fail(err, 'The draft could not be saved. Try again.');
  }
}

/**
 * Publish now (no `at`) or schedule. A person pressed the button: this is the approval (CLAUDE.md #7). "Now" also
 * runs the worker's first step at once for photos and text, so a Facebook post is usually live before the page
 * reloads; the minute tick does the rest, and all of a video.
 */
export async function publishPostAction(postId: string, atIso: string | null): Promise<{ ok: true; scheduledFor: string } | Fail> {
  try {
    const db = getConsoleDb();
    const at = atIso ? new Date(atIso) : null;
    if (at && Number.isNaN(at.getTime())) throw new SocialError('forbidden', 'Choose a valid time.');
    const r = await publishSocialPost(db, await actor(), String(postId), { at });
    // A video's first step uploads megabytes: that waits for the minute tick, never this request's time limit.
    if (!at && !r.hasVideo) {
      try {
        await runSocialPublishing(db, { keys: tokenKeysFromEnv(), postId: String(postId) });
      } catch (err) {
        console.error('[social-posts] first step failed; the tick will carry on', err instanceof Error ? err.message : err);
      }
    }
    refresh();
    return { ok: true, scheduledFor: r.scheduledFor.toISOString() };
  } catch (err) {
    return fail(err, 'The post could not be published. Try again.');
  }
}

export async function unschedulePostAction(postId: string): Promise<{ ok: true } | Fail> {
  try {
    await unscheduleSocialPost(getConsoleDb(), await actor(), String(postId));
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err, 'The schedule could not be cancelled.');
  }
}

export async function deletePostAction(postId: string): Promise<{ ok: true } | Fail> {
  try {
    await deleteSocialPost(getConsoleDb(), await actor(), String(postId));
    refresh();
    return { ok: true };
  } catch (err) {
    return fail(err, 'The post could not be deleted.');
  }
}

/** "Draft with AI": a caption from the listing's facts (SQL) and the person's note. Lands in the text box only. */
export async function draftCaptionAction(input: { listingId: string | null; platforms: string[]; instruction: string }): Promise<{ ok: true; caption: string; bracketed: number } | Fail> {
  try {
    const db = getConsoleDb();
    const platforms = input.platforms.filter((p): p is SocialPostPlatform => (SOCIAL_POST_PLATFORMS as readonly string[]).includes(p));
    const r = await draftSocialCaption(db, await actor(), { listingId: input.listingId || null, platforms, instruction: input.instruction }, socialCaptionDrafterFromEnv(db));
    return { ok: true, ...r };
  } catch (err) {
    return fail(err, 'The caption could not be drafted. Try again, or write it yourself.');
  }
}
