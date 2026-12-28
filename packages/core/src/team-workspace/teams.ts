import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { membership, team, teamMember, type Db } from '@repo/db';
import { recordAudit } from '../audit';
import { can, type Actor } from '../permissions';
import { TEAM_LEAD } from './org';

/**
 * ADR 0144, Teams & Office: an agency's functional teams (Sales, Property Management, Administration…). A team is
 * grouping and a lead, never a permission (can() reads the role). team:manage for every write; members and the
 * lead must be in the agency.
 */
export class TeamWriteError extends Error {
  constructor(
    readonly code: 'forbidden' | 'invalid' | 'not_found',
    message: string,
  ) {
    super(message);
  }
}

const nameSchema = z
  .string()
  .trim()
  .min(2, 'Give the team a name')
  .max(80, 'Keep the name under 80 characters');
export const teamMembersSchema = z
  .object({
    userIds: z.array(z.string().uuid()).max(200),
    leadUserId: z.string().uuid().nullable(),
  })
  .strict()
  .refine(
    (v) => !v.leadUserId || v.userIds.includes(v.leadUserId),
    'The lead must be one of the members',
  );

function gate(actor: Actor): string {
  const a = actor.agencyId;
  if (!a || !can(actor, 'team:manage', { type: 'team', agencyId: a }))
    throw new TeamWriteError('forbidden', 'Only an owner or admin can change teams');
  return a;
}

async function ownTeam(db: Db, agencyId: string, teamId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(teamId))
    throw new TeamWriteError('not_found', 'That team is not in this agency');
  const [t] = await db
    .select({ id: team.id, name: team.name })
    .from(team)
    .where(and(eq(team.id, teamId), eq(team.agencyId, agencyId)))
    .limit(1);
  if (!t) throw new TeamWriteError('not_found', 'That team is not in this agency');
  return t;
}

export async function createTeam(db: Db, actor: Actor, rawName: unknown): Promise<{ id: string }> {
  const a = gate(actor);
  const name = nameSchema.safeParse(rawName);
  if (!name.success)
    throw new TeamWriteError('invalid', name.error.issues[0]?.message ?? 'Give the team a name');
  const [dupe] = await db
    .select({ id: team.id })
    .from(team)
    .where(and(eq(team.agencyId, a), sql`lower(${team.name}) = lower(${name.data})`))
    .limit(1);
  if (dupe) throw new TeamWriteError('invalid', 'There is already a team with that name');
  const [row] = await db
    .insert(team)
    .values({ agencyId: a, name: name.data })
    .returning({ id: team.id });
  return { id: row!.id };
}

export async function renameTeam(
  db: Db,
  actor: Actor,
  teamId: string,
  rawName: unknown,
): Promise<void> {
  const a = gate(actor);
  await ownTeam(db, a, teamId);
  const name = nameSchema.safeParse(rawName);
  if (!name.success)
    throw new TeamWriteError('invalid', name.error.issues[0]?.message ?? 'Give the team a name');
  await db
    .update(team)
    .set({ name: name.data, updatedAt: sql`now()` })
    .where(and(eq(team.id, teamId), eq(team.agencyId, a)));
}

/** Delete a team. Its member rows go with it (FK cascade); listings that named it keep their row, team_id set null. */
export async function deleteTeam(db: Db, actor: Actor, teamId: string): Promise<void> {
  const a = gate(actor);
  await ownTeam(db, a, teamId);
  await db.delete(team).where(and(eq(team.id, teamId), eq(team.agencyId, a)));
}

/** Replace a team's members and lead in one transaction. Everyone named must be an active member of the agency. */
export async function setTeamMembers(
  db: Db,
  actor: Actor,
  teamId: string,
  raw: unknown,
): Promise<void> {
  const a = gate(actor);
  const t = await ownTeam(db, a, teamId);
  const p = teamMembersSchema.safeParse(raw);
  if (!p.success)
    throw new TeamWriteError(
      'invalid',
      p.error.issues[0]?.message ?? 'Those members are not valid',
    );
  const ids = [...new Set(p.data.userIds)];
  if (ids.length) {
    const found = await db
      .select({ userId: membership.userId })
      .from(membership)
      .where(
        and(
          eq(membership.agencyId, a),
          inArray(membership.userId, ids),
          isNull(membership.removedAt),
        ),
      );
    if (found.length !== ids.length)
      throw new TeamWriteError('invalid', 'Everyone in a team must be in the agency');
  }
  await db.transaction(async (tx) => {
    await tx.delete(teamMember).where(eq(teamMember.teamId, teamId));
    if (ids.length) {
      await tx
        .insert(teamMember)
        .values(
          ids.map((userId) => ({
            teamId,
            userId,
            roleInTeam: userId === p.data.leadUserId ? TEAM_LEAD : null,
          })),
        );
    }
    await recordAudit(tx, {
      agencyId: a,
      actorUserId: actor.userId,
      action: 'team_changed',
      refId: teamId,
      detail: { team: t.name, members: ids.length },
    });
  });
}
