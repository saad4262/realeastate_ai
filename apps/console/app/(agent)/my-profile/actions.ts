'use server';

import { revalidatePath } from 'next/cache';
import { OwnProfileError, saveOwnProfile } from '@repo/core/team';
import { getConsoleDb } from '../../../lib/db';
import { requireConsoleAccess } from '../../../lib/require-console-access';

export type SaveOwnProfileResult = { ok: true; changed: string[] } | { ok: false; error: string };

/** The signed-in member's own details (ADR 0141). Core asks `profile:edit_own` and makes every rule. */
export async function saveOwnProfileAction(patch: unknown): Promise<SaveOwnProfileResult> {
  // Outside the try: requireConsoleAccess redirects by throwing.
  const session = await requireConsoleAccess('agent');
  try {
    const r = await saveOwnProfile(getConsoleDb(), session.actor, patch);
    revalidatePath('/my-profile');
    return { ok: true, changed: r.changed };
  } catch (err) {
    if (err instanceof OwnProfileError) return { ok: false, error: err.message };
    console.error('[my-profile] save failed', err instanceof Error ? err.message : err);
    return { ok: false, error: 'That did not save. Please try again.' };
  }
}
