'use server';

import { revalidatePath } from 'next/cache';
import {
  addHrDocument,
  HrError,
  prepareHrUpload,
  removeHrDocument,
  revealHr,
  saveHr,
  setHrAccess,
} from '@repo/core/team-workspace';
import { getConsoleDb } from '../../../../lib/db';
import { requireConsoleAccess } from '../../../../lib/require-console-access';

type Result<T = undefined> = { ok: true; value: T } | { ok: false; error: string };

async function run<T>(
  fn: (
    db: ReturnType<typeof getConsoleDb>,
    actor: Awaited<ReturnType<typeof requireConsoleAccess>>['actor'],
  ) => Promise<T>,
  refresh = false,
): Promise<Result<T>> {
  const { actor } = await requireConsoleAccess('agency');
  try {
    const value = await fn(getConsoleDb(), actor);
    if (refresh) revalidatePath('/team', 'layout');
    return { ok: true, value };
  } catch (err) {
    if (err instanceof HrError) return { ok: false, error: err.message };
    // Never the error object: a decrypt or storage failure must not carry a value or a key into the log.
    console.error('[hr] failed', err instanceof Error ? err.name : 'error');
    return { ok: false, error: 'That did not work. Please try again.' };
  }
}

/** ADR 0145: the HR vault. Every check is in core (can(): hr:read / hr:write / hr:delegate); every call is audited there. */
export async function revealHrAction(userId: string, field: string) {
  return run((db, actor) => revealHr(db, actor, userId, field));
}
export async function saveHrAction(userId: string, patch: unknown) {
  return run((db, actor) => saveHr(db, actor, userId, patch), true);
}
export async function prepareHrUploadAction(userId: string, file: { type: string; size: number }) {
  return run((db, actor) => prepareHrUpload(db, actor, userId, file));
}
export async function addHrDocumentAction(
  userId: string,
  doc: unknown,
  uploadedKey: string | null,
) {
  return run((db, actor) => addHrDocument(db, actor, userId, doc, uploadedKey), true);
}
export async function removeHrDocumentAction(userId: string, documentId: string) {
  return run((db, actor) => removeHrDocument(db, actor, userId, documentId), true);
}
export async function setHrAccessAction(userId: string, on: boolean) {
  return run((db, actor) => setHrAccess(db, actor, userId, on), true);
}
