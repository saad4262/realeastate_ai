'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { tokenKeysFromEnv } from '@repo/core/integrations';
import { AdTechError, saveMetaDestination } from '@repo/core/adtech';
import { ContactError, recordAdAudienceConsent, withdrawAdAudienceConsent } from '@repo/core/contacts';
import { getConsoleDb } from './db';
import { loadActor } from './load-actor';
import { requireActionUserId } from './auth-account';

/** ADR 0116's form actions. The actor comes from the session; can() decides in core; no token ever comes back. */

async function actor() {
  const userId = await requireActionUserId();
  const a = await loadActor(userId);
  if (!a) throw new AdTechError('forbidden', 'Database is not configured.');
  return a;
}

const field = (formData: FormData, name: string, max = 1000) => {
  const v = formData.get(name);
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
};

export async function saveMetaCapiAction(formData: FormData): Promise<void> {
  let q: string;
  try {
    const keys = tokenKeysFromEnv();
    if (!keys) throw new AdTechError('invalid', 'Connectors are not set up on this server (INTEGRATION_TOKEN_KEY).');
    await saveMetaDestination(getConsoleDb(), await actor(), keys, {
      datasetId: field(formData, 'datasetId', 40),
      accessToken: field(formData, 'accessToken') || null,
      testEventCode: field(formData, 'testEventCode', 40) || null,
      enabled: formData.get('enabled') === 'on',
    });
    q = 'ok=saved';
  } catch (err) {
    q = `error=${encodeURIComponent(err instanceof AdTechError ? err.message : 'Could not save that')}`;
  }
  revalidatePath('/settings/ads');
  redirect(`/settings/ads?${q}`);
}

export type ConsentResult = { ok: true } | { ok: false; error: string };

/** Record (`how` given) or withdraw (`how` empty → `reason`) a contact's ad-audience consent. */
export async function setAdAudienceConsentAction(contactId: string, on: boolean, note: string): Promise<ConsentResult> {
  try {
    const who = await actor();
    if (on) await recordAdAudienceConsent(getConsoleDb(), who, contactId, note);
    else await withdrawAdAudienceConsent(getConsoleDb(), who, contactId, note);
    revalidatePath(`/customers/${contactId}`);
    revalidatePath(`/my-contacts/${contactId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof ContactError || err instanceof AdTechError ? err.message : 'Could not change that' };
  }
}
