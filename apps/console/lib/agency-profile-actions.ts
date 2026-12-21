'use server';

import { revalidatePath } from 'next/cache';
import { AgencyProfileError, setAgencyAddress } from '@repo/core/agency';
import { getConsoleDb } from './db';
import { loadActor } from './load-actor';
import { requireActionUserId } from './auth-account';

/** Settings → Agency profile (ADR 0129): owner/admin, core decides. Live listings pick it up within a minute (their cache). */
export async function saveAgencyAddressAction(address: string): Promise<{ ok: true; address: string | null } | { ok: false; error: string }> {
  const actor = await loadActor(await requireActionUserId());
  if (!actor) return { ok: false, error: 'Database is not configured.' };
  try {
    const saved = await setAgencyAddress(getConsoleDb(), actor, address);
    revalidatePath('/settings/profile');
    return { ok: true, address: saved };
  } catch (err) {
    if (err instanceof AgencyProfileError) return { ok: false, error: err.message };
    throw err;
  }
}
