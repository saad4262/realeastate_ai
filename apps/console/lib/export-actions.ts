'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ExportError, requestFullExport, safeExportNext, sendExportCode, verifyExportCode } from '@repo/core/exports';
import { noticeMailFromEnv } from '@repo/core/email';
import { getConsoleDb } from './db';
import { loadActor } from './load-actor';
import { requireActionUserId } from './auth-account';

/** The two pages that ask; the redirect never goes anywhere else. */
const PAGES = ['/settings/data', '/my-data'] as const;

type Member = NonNullable<Awaited<ReturnType<typeof loadActor>>>;

/** One core call as the signed-in member, then back to the page; a refusal comes back as a message. */
async function run(page: string, next: string | null, call: (actor: Member) => Promise<unknown>): Promise<void> {
  const back = (PAGES as readonly string[]).includes(page) ? page : '/my-data';
  const userId = await requireActionUserId();
  const actor = await loadActor(userId);
  const q = new URLSearchParams();
  // A quick CSV link that was waiting for the code (ADR 0108), kept only if it is one of ours.
  const n = safeExportNext(next);
  if (n) q.set('next', n);
  if (!actor) q.set('error', 'Database is not configured.');
  else {
    try {
      await call(actor);
    } catch (err) {
      if (!(err instanceof ExportError)) throw err;
      q.set('error', err.message);
    }
  }
  revalidatePath(back);
  const s = q.toString();
  redirect(s ? `${back}?${s}` : back);
}

/**
 * "Prepare my data" (ADR 0104 phase 3). The actor comes from the session; can('data:export'), the email code's window
 * (ADR 0108), the one-at-a-time rule and the daily limit are core's.
 */
export async function requestExportAction(page: string): Promise<void> {
  await run(page, null, (actor) => requestFullExport(getConsoleDb(), actor));
}

/** ADR 0108: email a 6-digit code to the member's own address. */
export async function sendExportCodeAction(page: string, next: string | null): Promise<void> {
  await run(page, next, (actor) => sendExportCode(getConsoleDb(), actor, noticeMailFromEnv()?.mailer ?? null));
}

/** ADR 0108: check the code; a right one opens 15 minutes of exports for this member. */
export async function verifyExportCodeAction(page: string, next: string | null, form: FormData): Promise<void> {
  const code = String(form.get('code') ?? '');
  await run(page, next, (actor) => verifyExportCode(getConsoleDb(), actor, code));
}
