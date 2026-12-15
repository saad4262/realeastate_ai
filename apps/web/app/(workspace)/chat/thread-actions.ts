'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ChatError, deleteThread, type ChatOwner } from '@repo/core/chat';
import { getWebDb } from '../../../lib/db';
import { currentWebUser } from '../../../lib/session';
import { cookieVisitorId } from '../../../lib/visitor';

/**
 * Delete one saved conversation.
 *
 * Identity from the session, never from the client — the same rule as
 * ADR 0006. The id does arrive from the browser, which is why
 * `deleteThread` re-reads the row and asks `can()` rather than trusting it.
 */
export async function deleteThreadAction(threadId: string): Promise<{ ok: boolean }> {
  const user = await currentWebUser();
  // Signed out, the browser's visitor cookie owns its chats (ADR 0112).
  const visitorId = user ? null : await cookieVisitorId();
  const owner: ChatOwner | null = user ? { userId: user.id } : visitorId ? { visitorId } : null;
  if (!owner) return { ok: false };

  try {
    await deleteThread(getWebDb(), owner, threadId);
  } catch (err) {
    if (err instanceof ChatError) return { ok: false };
    throw err;
  }

  revalidatePath('/chat');
  // Back to the list, which no longer contains the row.
  redirect('/chat?history=1');
}
