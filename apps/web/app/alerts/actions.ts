'use server';

import { createSchedule, ScheduleError } from '@repo/core/schedules';
import { ensureConsumerAccount } from '../../lib/account';
import { getWebDb } from '../../lib/db';

export type ScheduleActionResult = { ok: true } | { ok: false; error: string };

/**
 * The actor, from the session and nowhere else.
 *
 * ADR 0006's lesson, applied here: an earlier version of the console's
 * equivalent took `userId` from the client, which let a caller mint a
 * membership for somebody else. A saved search sends email in its owner's
 * name, so the same mistake here would let one person aim mail at another.
 *
 * `ensureConsumerAccount` rather than a bare header read, because the
 * `search_schedule.user_id` foreign key needs the `public.user` row to
 * exist — and for a magic-link signup this action can be the first thing
 * that touches the database.
 */
async function actor() {
  const user = await ensureConsumerAccount();
  if (!user) throw new ScheduleError('Sign in to save a search', 'refused');
  return { userId: user.id };
}

function toResult(err: unknown): ScheduleActionResult {
  if (err instanceof ScheduleError) return { ok: false, error: err.message };
  return { ok: false, error: 'Something went wrong. Try again.' };
}

/**
 * Save the search on screen, in one click (the user, 2026-12-21): named by what was searched, emailed every day
 * at 8 PM Sydney time (the old form's own default). The timing is decided here, never by the browser; it is
 * changed later under Scheduled tasks. Both arguments are untrusted: createSchedule parses them with zod.
 */
export async function createScheduleAction(searchPath: string, name: string): Promise<ScheduleActionResult> {
  try {
    await createSchedule(getWebDb(), await actor(), {
      searchPath,
      name: typeof name === 'string' ? name.slice(0, 120) || undefined : undefined,
      cadence: 'daily',
      sendAtMinute: 20 * 60,
      timezone: 'Australia/Sydney',
    });
    return { ok: true };
  } catch (err) {
    return toResult(err);
  }
}
