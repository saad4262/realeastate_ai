'use server';

import { acceptScheduleDraft, requireDraftSecret, ScheduleError } from '@repo/core/schedules';
import { ensureConsumerAccount } from '../../../lib/account';
import { getWebDb } from '../../../lib/db';

export type AcceptResult = { ok: true; id: string } | { ok: false; error: string };

/**
 * Turn a proposed schedule into a real one.
 *
 * The browser sends the signed token and nothing else — not the search, not
 * the frequency, not a user id. What gets stored is what the signature
 * covers, so the row can only be the schedule that was on the card; and
 * whose it is comes from the session, the way ADR 0006 requires.
 */
export async function acceptScheduleDraftAction(token: string, threadId: string | null): Promise<AcceptResult> {
  try {
    const user = await ensureConsumerAccount();
    if (!user) return { ok: false, error: 'Sign in to start this schedule.' };

    const { id } = await acceptScheduleDraft(getWebDb(), { userId: user.id }, token, requireDraftSecret(), { threadId: threadId && String(threadId) });
    return { ok: true, id };
  } catch (err) {
    if (err instanceof ScheduleError) return { ok: false, error: err.message };
    return { ok: false, error: 'That could not be started. Try asking the guide again.' };
  }
}
