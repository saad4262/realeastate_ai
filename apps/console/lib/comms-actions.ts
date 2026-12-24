'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { markAllConversationsRead } from '@repo/core/comms';
import { ContactError, setContactClassification } from '@repo/core/contacts';
import { tokenKeysFromEnv } from '@repo/core/integrations';
import { linkSocialIdentity, sendSocialReply, SocialError } from '@repo/core/social';
import { getConsoleDb } from './db';
import { loadListingActor } from './load-actor';
import { requireActionUserId } from './auth-account';

/**
 * The Communication Centre's own actions (ADR 0135). Email and text replies use the inbox's and texts' actions as they
 * are (`sendReplyAction`, `sendSmsAction`); these are the rest. The actor is rebuilt from the session with listing
 * links (the inbox's scope); every check is core's.
 */

async function actor() {
  const userId = await requireActionUserId();
  const a = await loadListingActor(userId);
  if (!a) throw new Error('Database is not configured.');
  return a;
}

function refresh() {
  revalidatePath('/communication');
  revalidatePath('/my-communication');
}

export type SocialReplyResult = { ok: true; status: 'sent' | 'failed'; error: string | null } | { ok: false; error: string };

/** Answer a Facebook or Instagram sender. Recorded first; a refused send stays in the thread, marked. */
export async function sendSocialReplyAction(identityId: string, body: string): Promise<SocialReplyResult> {
  const who = await actor();
  const keys = tokenKeysFromEnv();
  if (!keys) return { ok: false, error: 'Connectors are not set up on this server (INTEGRATION_TOKEN_KEY).' };
  try {
    const r = await sendSocialReply(getConsoleDb(), who, String(identityId), String(body ?? ''), { keys });
    refresh();
    return { ok: true, status: r.status, error: r.error };
  } catch (err) {
    if (err instanceof SocialError) return { ok: false, error: err.message };
    console.error('[comms] social reply failed', err instanceof Error ? err.message : err);
    return { ok: false, error: 'Could not send the message' };
  }
}

/** Only back to the Communication Centre itself: the form's `back` is never an open redirect. */
function backOf(formData: FormData): string {
  const b = String(formData.get('back') ?? '');
  return /^\/(my-)?communication(\?[\w%=&:+.-]*)?$/.test(b) ? b : '/communication';
}
const withParam = (url: string, k: string, v: string) => `${url}${url.includes('?') ? '&' : '?'}${k}=${encodeURIComponent(v)}`;

export async function markAllReadAction(formData: FormData): Promise<void> {
  const back = backOf(formData);
  await markAllConversationsRead(getConsoleDb(), await actor());
  refresh();
  redirect(back);
}

/** The modal: client types (Renter = tenant) and action likelihood, saved together. Closes back to the conversation. */
export async function setClassificationAction(formData: FormData): Promise<void> {
  const back = backOf(formData);
  try {
    await setContactClassification(getConsoleDb(), await actor(), String(formData.get('contactId') ?? ''), {
      clientTypes: formData.getAll('type').map(String),
      likelihood: String(formData.get('likelihood') ?? '') || null,
    });
  } catch (err) {
    if (err instanceof ContactError) redirect(withParam(back, 'error', err.message));
    throw err;
  }
  refresh();
  redirect(back);
}

/** Tie a Facebook or Instagram sender to the contact with this email, or untie them (an empty email). Core checks can(). */
export async function tieSenderAction(formData: FormData): Promise<void> {
  const back = backOf(formData);
  try {
    const email = String(formData.get('email') ?? '').trim().slice(0, 300);
    await linkSocialIdentity(getConsoleDb(), await actor(), String(formData.get('identityId') ?? ''), email || null);
  } catch (err) {
    if (err instanceof SocialError) redirect(withParam(back, 'error', err.message));
    throw err;
  }
  refresh();
  redirect(back);
}
