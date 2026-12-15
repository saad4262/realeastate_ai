'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ChatError, deleteThread, renameThread } from '@repo/core/chat';
import { getWebDb } from '../../../lib/db';
import { currentChatOwner } from '../../../lib/sidebar';

/**
 * Rename or delete one saved conversation.
 *
 * Identity from the session (or, signed out, the browser's visitor cookie, ADR 0112), never from the client. The id
 * does arrive from the browser, which is why core re-reads the row and asks whose it is rather than trusting it.
 */
export async function renameThreadAction(threadId: string, title: string): Promise<{ ok: true; title: string } | { ok: false; error: string }> {
  const owner = await currentChatOwner();
  if (!owner) return { ok: false, error: 'Sign in to change this.' };
  try {
    const saved = await renameThread(getWebDb(), owner, String(threadId), String(title));
    revalidatePath('/chat');
    return { ok: true, title: saved };
  } catch (err) {
    if (err instanceof ChatError) return { ok: false, error: err.message };
    throw err;
  }
}

/** `stay`: pressed in the sidebar, beside whatever is open; the History screen goes back to its list. */
export async function deleteThreadAction(threadId: string, stay = false): Promise<{ ok: boolean }> {
  const owner = await currentChatOwner();
  if (!owner) return { ok: false };

  try {
    await deleteThread(getWebDb(), owner, String(threadId));
  } catch (err) {
    if (err instanceof ChatError) return { ok: false };
    throw err;
  }

  revalidatePath('/chat');
  if (stay === true) return { ok: true };
  // Back to the list, which no longer contains the row.
  redirect('/chat?history=1');
}
