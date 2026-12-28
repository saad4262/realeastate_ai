'use server';

import { revalidatePath } from 'next/cache';
import { createMemberTask, editMemberJob, MemberJobError, MemberTaskError, setAgentTarget, setMemberTaskStatus } from '@repo/core/team-workspace';
import { getConsoleDb } from '../../../../lib/db';
import { requireConsoleAccess } from '../../../../lib/require-console-access';

export type WorkspaceActionResult = { ok: true } | { ok: false; error: string };

/** ADR 0144: position, department, reports to, extension, hours, channel, mandate, approval authority, REIV, CPD. */
export async function editMemberJobAction(userId: string, patch: unknown): Promise<WorkspaceActionResult> {
  const { actor } = await requireConsoleAccess('agency');
  try {
    await editMemberJob(getConsoleDb(), actor, userId, patch);
    revalidatePath('/team', 'layout');
    return { ok: true };
  } catch (err) {
    if (err instanceof MemberJobError) return { ok: false, error: err.message };
    console.error('[team] job edit failed', err instanceof Error ? err.message : err);
    return { ok: false, error: 'That did not save. Please try again.' };
  }
}

/** ADR 0144: an agent's target for this quarter (null clears it). */
export async function setAgentTargetAction(userId: string, metric: string, target: number | null): Promise<WorkspaceActionResult> {
  const { actor } = await requireConsoleAccess('agency');
  try {
    await setAgentTarget(getConsoleDb(), actor, userId, { metric, target });
    revalidatePath('/team', 'layout');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'That did not save.' };
  }
}

/** ADR 0144: give someone a task (from their Responsibilities tab or from Team Chat). */
export async function createMemberTaskAction(input: unknown): Promise<WorkspaceActionResult> {
  const { actor } = await requireConsoleAccess('agency');
  try {
    await createMemberTask(getConsoleDb(), actor, input);
    revalidatePath('/team', 'layout');
    return { ok: true };
  } catch (err) {
    if (err instanceof MemberTaskError) return { ok: false, error: err.message };
    console.error('[team] task failed', err instanceof Error ? err.message : err);
    return { ok: false, error: 'That did not save. Please try again.' };
  }
}

export async function setMemberTaskStatusAction(taskId: string, status: string): Promise<WorkspaceActionResult> {
  const { actor } = await requireConsoleAccess('agency');
  try {
    await setMemberTaskStatus(getConsoleDb(), actor, taskId, status);
    revalidatePath('/team', 'layout');
    return { ok: true };
  } catch (err) {
    if (err instanceof MemberTaskError) return { ok: false, error: err.message };
    return { ok: false, error: 'That did not save. Please try again.' };
  }
}
