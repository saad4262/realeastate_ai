'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { tokenKeysFromEnv } from '@repo/core/integrations';
import { connectPage, disconnectPage, linkSocialIdentity, SocialError } from '@repo/core/social';
import { getConsoleDb } from './db';
import { loadActor } from './load-actor';
import { requireActionUserId } from './auth-account';

/**
 * The social inbox's form actions (ADR 0115). The actor is rebuilt from the session and can() decides in core; a Page
 * id from the form is only ever looked up among the Pages the agency's own Facebook connection manages. No token is
 * ever returned. Each answers by redirecting to /social with `?ok=` or `?error=`.
 */

async function actor() {
  const userId = await requireActionUserId();
  const a = await loadActor(userId);
  if (!a) redirect('/social?error=' + encodeURIComponent('Database is not configured.'));
  return a;
}

function keys() {
  const k = tokenKeysFromEnv();
  if (!k) redirect('/social?error=' + encodeURIComponent('Connectors are not set up on this server (INTEGRATION_TOKEN_KEY).'));
  return k;
}

const field = (formData: FormData, name: string) => {
  const v = formData.get(name);
  return typeof v === 'string' ? v.trim().slice(0, 200) : '';
};

const fail = (err: unknown, fallback: string) => `error=${encodeURIComponent(err instanceof SocialError ? err.message : fallback)}`;

export async function connectPageAction(formData: FormData): Promise<void> {
  const who = await actor();
  let q: string;
  try {
    const r = await connectPage(getConsoleDb(), who, field(formData, 'pageId'), { keys: keys() });
    q = `ok=${r.instagram ? 'connected_both' : 'connected'}`;
  } catch (err) {
    console.error('[social] connect failed', err instanceof Error ? err.message : err);
    q = fail(err, 'Could not connect that Page');
  }
  revalidatePath('/social');
  redirect(`/social?${q}`);
}

export async function disconnectPageAction(formData: FormData): Promise<void> {
  const who = await actor();
  let q: string;
  try {
    await disconnectPage(getConsoleDb(), who, field(formData, 'socialPageId'), { keys: keys() });
    q = 'ok=disconnected';
  } catch (err) {
    q = fail(err, 'Could not disconnect that Page');
  }
  revalidatePath('/social');
  redirect(`/social?${q}`);
}

/** Tie a sender to the contact with this email, or untie (empty email). */
export async function linkSenderAction(formData: FormData): Promise<void> {
  const who = await actor();
  let q: string;
  try {
    const email = field(formData, 'email');
    const r = await linkSocialIdentity(getConsoleDb(), who, field(formData, 'identityId'), email || null);
    q = r.contactId ? 'ok=linked' : 'ok=unlinked';
  } catch (err) {
    q = fail(err, 'Could not change who that is');
  }
  revalidatePath('/social');
  redirect(`/social?${q}`);
}
