'use server';

import { revalidatePath } from 'next/cache';
import {
  createMemberTask,
  createTeam,
  handoverWork,
  HandoverError,
  deleteTeam,
  editMemberJob,
  renameTeam,
  setTeamMembers,
  TeamWriteError,
  MemberJobError,
  MemberTaskError,
  setAgentTarget,
  setMemberTaskStatus,
} from '@repo/core/team-workspace';
import { getConsoleDb } from '../../../../lib/db';
import { revalidateWeb } from '../../../../lib/revalidate-web';
import { requireConsoleAccess } from '../../../../lib/require-console-access';

export type WorkspaceActionResult = { ok: true } | { ok: false; error: string };

/** ADR 0144: position, department, reports to, extension, hours, channel, mandate, approval authority, REIV, CPD. */
export async function editMemberJobAction(
  userId: string,
  patch: unknown,
): Promise<WorkspaceActionResult> {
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
export async function setAgentTargetAction(
  userId: string,
  metric: string,
  target: number | null,
): Promise<WorkspaceActionResult> {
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

export async function setMemberTaskStatusAction(
  taskId: string,
  status: string,
): Promise<WorkspaceActionResult> {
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

async function teamWrite(
  fn: (
    db: ReturnType<typeof getConsoleDb>,
    actor: Awaited<ReturnType<typeof requireConsoleAccess>>['actor'],
  ) => Promise<unknown>,
): Promise<WorkspaceActionResult> {
  const { actor } = await requireConsoleAccess('agency');
  try {
    await fn(getConsoleDb(), actor);
    revalidatePath('/team', 'layout');
    return { ok: true };
  } catch (err) {
    if (err instanceof TeamWriteError) return { ok: false, error: err.message };
    console.error('[team] team write failed', err instanceof Error ? err.message : err);
    return { ok: false, error: 'That did not save. Please try again.' };
  }
}

/** ADR 0144, Teams & Office. */
export async function createTeamAction(name: string) {
  return teamWrite((db, actor) => createTeam(db, actor, name));
}
export async function renameTeamAction(teamId: string, name: string) {
  return teamWrite((db, actor) => renameTeam(db, actor, teamId, name));
}
export async function deleteTeamAction(teamId: string) {
  return teamWrite((db, actor) => deleteTeam(db, actor, teamId));
}
export async function setTeamMembersAction(
  teamId: string,
  userIds: string[],
  leadUserId: string | null,
) {
  return teamWrite((db, actor) => setTeamMembers(db, actor, teamId, { userIds, leadUserId }));
}

/** ADR 0144, Handover Records: give an agent's work to another agent; both stay. The public ads of moved listings refresh. */
export async function handoverWorkAction(fromUserId: string, input: unknown): Promise<{ ok: true; summary: string } | { ok: false; error: string }> {
  const { actor } = await requireConsoleAccess('agency');
  try {
    const r = await handoverWork(getConsoleDb(), actor, fromUserId, input);
    for (const id of r.listingIds) await revalidateWeb(id).catch(() => undefined);
    revalidatePath('/team', 'layout');
    const parts = [r.contacts && `${r.contacts} contacts`, r.leads && `${r.leads} leads`, r.listings && `${r.listings} listings`].filter(Boolean).join(', ');
    return { ok: true, summary: `${parts || 'Nothing to move'}${r.offersKept ? ` · ${r.offersKept} offer(s) stay with them (offers go only to an owner or admin)` : ''}` };
  } catch (err) {
    if (err instanceof HandoverError) return { ok: false, error: err.message };
    console.error('[team] handover failed', err instanceof Error ? err.message : err);
    return { ok: false, error: 'That did not save. Please try again.' };
  }
}
