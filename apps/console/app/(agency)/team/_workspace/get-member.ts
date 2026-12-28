import { cache } from 'react';
import { notFound } from 'next/navigation';
import { loadMember, MemberNotFound } from '@repo/core/team-workspace';
import { getConsoleDb } from '../../../../lib/db';
import { requireConsoleAccess } from '../../../../lib/require-console-access';

/** ADR 0144: one member for the workspace layout and its tab, once per request. Not in the agency → 404. */
export const getMember = cache(async (userId: string) => {
  const { actor } = await requireConsoleAccess('agency');
  try {
    return { actor, member: await loadMember(getConsoleDb(), actor, userId) };
  } catch (err) {
    if (err instanceof MemberNotFound) notFound();
    throw err;
  }
});
