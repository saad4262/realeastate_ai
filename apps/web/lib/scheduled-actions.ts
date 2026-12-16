'use server';

import { AutomationError, undoAutomationEvent } from '@repo/core/automation';
import { isConsumerSkillKey } from '@repo/core/consumer-skills/catalog';
import { deleteScheduled, SCHEDULED_KINDS, setScheduledStatus, type ScheduledKind } from '@repo/core/scheduled';
import { ScheduleError } from '@repo/core/schedules';
import type { Db } from '@repo/db';
import { ensureConsumerAccount } from './account';
import { getWebDb } from './db';
import { loadScheduled, type ScheduledData } from './scheduled';

export type ScheduledResult = { ok: true; data: ScheduledData } | { ok: false; error: string };

/**
 * The panel's buttons (ADR 0122). Whose it is comes from the session and `can()` decides in core; each answers with the
 * panel's rows as they now stand, so the chat beside it is never reloaded.
 */
async function change(agent: string, write: (db: Db, actor: { userId: string }) => Promise<void>): Promise<ScheduledResult> {
  try {
    const user = await ensureConsumerAccount();
    if (!user) return { ok: false, error: 'Sign in to change this.' };
    if (!isConsumerSkillKey(agent)) return { ok: false, error: 'No such agent.' };
    const db = getWebDb();
    await write(db, { userId: user.id });
    return { ok: true, data: await loadScheduled(db, user.id, agent) };
  } catch (err) {
    if (err instanceof ScheduleError || err instanceof AutomationError) return { ok: false, error: err.message };
    console.error('[scheduled] change failed', err instanceof Error ? err.message : err);
    return { ok: false, error: 'That did not work. Try again.' };
  }
}

const kindOf = (kind: string): ScheduledKind => {
  if (!(SCHEDULED_KINDS as readonly string[]).includes(kind)) throw new ScheduleError('No such task', 'not_found');
  return kind as ScheduledKind;
};

/** The rows again, after a card was accepted. */
export async function scheduledAction(agent: string): Promise<ScheduledResult> {
  return change(agent, async () => {});
}

export async function switchScheduledAction(agent: string, kind: string, id: string, on: boolean): Promise<ScheduledResult> {
  return change(agent, (db, actor) => setScheduledStatus(db, actor, kindOf(kind), id, on ? 'active' : 'paused'));
}

export async function deleteScheduledAction(agent: string, kind: string, id: string): Promise<ScheduledResult> {
  return change(agent, (db, actor) => deleteScheduled(db, actor, kindOf(kind), id));
}

export async function undoScheduledAction(agent: string, eventId: string): Promise<ScheduledResult> {
  return change(agent, (db, actor) => undoAutomationEvent(db, actor, eventId));
}
