import { cache } from 'react';
import { listAgencyInvites } from '@repo/core/team';
import { loadOrg, loadRoster } from '@repo/core/team-workspace';
import { getConsoleDb } from './db';
import { requireConsoleAccess } from './require-console-access';

/**
 * ADR 0144: the roster, the pending invites and the offices/teams, once per request. The team layout (tab counts) and the page under it
 * both ask; `cache` makes that one statement each, not two.
 */
export const getTeamRoster = cache(async () => {
  const { actor } = await requireConsoleAccess('agency');
  const db = getConsoleDb();
  const [roster, invites, org] = await Promise.all([
    loadRoster(db, actor),
    listAgencyInvites(db, actor),
    loadOrg(db, actor),
  ]);
  return { actor, roster, invites, org };
});
