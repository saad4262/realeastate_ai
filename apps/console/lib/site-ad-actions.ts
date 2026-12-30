'use server';

import { revalidatePath } from 'next/cache';
import { can, mfaMark } from '@repo/core/permissions';
import { loadPlatformAdmin } from '@repo/core/platform';
import { MAX_MEDIA_BYTES, MEDIA_MIME_TYPES, newStorageKey } from '@repo/core/media/key';
import { deleteObject, signUpload } from '@repo/core/media/storage';
import { saveSiteAd, SiteAdError, type SiteAdInput } from '@repo/core/site-ads';
import { requireActionUserId } from './auth-account';
import { getConsoleDb } from './db';
import { revalidateWeb } from './revalidate-web';
import { sessionAuth } from './session-aal';

/** The admin's Site Ads page (ADR 0147). The admin is rebuilt from the session on every call; core asks can(). */
type Fail = { ok: false; error: string };

async function adminOrNull() {
  const userId = await requireActionUserId();
  const admin = await loadPlatformAdmin(getConsoleDb(), userId);
  return admin ? { ...admin, ...mfaMark(admin, await sessionAuth(userId)) } : null;
}

export async function signSiteAdUploadAction(file: {
  type: string;
  size: number;
}): Promise<{ ok: true; uploadUrl: string; token: string; key: string } | Fail> {
  try {
    const admin = await adminOrNull();
    if (!admin || !can(admin, 'platform:manage', { type: 'platform' }))
      return { ok: false, error: 'Only a platform admin can upload an ad.' };
    if (!MEDIA_MIME_TYPES[file.type.toLowerCase()])
      return { ok: false, error: 'Images only — JPEG, PNG, WebP or AVIF' };
    if (!(file.size > 0 && file.size <= MAX_MEDIA_BYTES))
      return { ok: false, error: 'Up to 10 MB' };
    const key = newStorageKey({ kind: 'ad', id: admin.userId }, file.type);
    return { ok: true, ...(await signUpload(key)), key };
  } catch (err) {
    console.error('[site-ads] sign failed', err instanceof Error ? err.message : err);
    return { ok: false, error: 'That image could not be uploaded just now.' };
  }
}

export async function saveSiteAdAction(input: SiteAdInput): Promise<{ ok: true } | Fail> {
  try {
    const admin = await adminOrNull();
    if (!admin) return { ok: false, error: 'Only a platform admin can change the ads.' };
    const { replacedKey } = await saveSiteAd(getConsoleDb(), admin, input);
    // After the commit: a failed delete leaves an unused file, never a broken ad.
    if (replacedKey && !(await deleteObject(replacedKey)))
      console.error('[site-ads] old image kept', replacedKey);
    revalidatePath('/site-ads');
    await revalidateWeb();
    return { ok: true };
  } catch (err) {
    if (err instanceof SiteAdError) return { ok: false, error: err.message };
    console.error('[site-ads] save failed', err instanceof Error ? err.message : err);
    return { ok: false, error: 'Could not save that just now.' };
  }
}
