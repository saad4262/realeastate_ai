'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ScheduleError } from '@repo/core/schedules';
import { deleteTask, setTaskSkipEmpty, setTaskStatus } from '@repo/core/tasks';
import { ensureConsumerAccount } from '../../../../lib/account';
import { getWebDb } from '../../../../lib/db';

/**
 * A task's report page writes (ADR 0080, C8 decisions 5–7). The actor from the session only; `can()` decides. Tasks are
 * made in the chat (ADR 0122).
 */

async function own(form: FormData, fn: (actor: { userId: string }, id: string) => Promise<void>): Promise<void> {
  const user = await ensureConsumerAccount();
  if (!user) redirect(`/login?next=/account/tasks/${encodeURIComponent(String(form.get('id') ?? ''))}`);
  const id = String(form.get('id') ?? '');
  try {
    await fn({ userId: user.id }, id);
  } catch (err) {
    // Switched back on with 12 already running: say so on the page.
    if (err instanceof ScheduleError && err.code === 'limit') redirect(`/account/tasks/${id}?error=${encodeURIComponent(err.message)}`);
    if (!(err instanceof ScheduleError)) console.error('[tasks] change failed', err instanceof Error ? err.message : err);
  }
  revalidatePath(`/account/tasks/${id}`);
}

export async function pauseTaskAction(form: FormData) {
  await own(form, (a, id) => setTaskStatus(getWebDb(), a, id, 'paused'));
}
export async function resumeTaskAction(form: FormData) {
  await own(form, (a, id) => setTaskStatus(getWebDb(), a, id, 'active'));
}
export async function skipEmptyAction(form: FormData) {
  await own(form, (a, id) => setTaskSkipEmpty(getWebDb(), a, id, form.get('skipEmpty') === 'on'));
}
export async function deleteTaskAction(form: FormData) {
  await own(form, (a, id) => deleteTask(getWebDb(), a, id));
  redirect('/chat?agent=tasks');
}
