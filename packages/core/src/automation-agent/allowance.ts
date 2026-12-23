import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';

/**
 * One allowance for everything a console member has running by itself (ADR 0131, the user 2026-12-23, as the buyer's ADR 0122):
 * tasks, repeating sends, workflows and scheduled AI skills together, 12 on at a time per person. Off and finished ones do not
 * count; neither do a workflow's own runs (system tasks) or a task that is only a reminder. It is the OWNER's allowance: an
 * admin turning someone's routine on uses that person's.
 */
export const MAX_ACTIVE_AUTOMATIONS = 12;

export const roomMessage = (active: number): string | null =>
  active >= MAX_ACTIVE_AUTOMATIONS
    ? `${MAX_ACTIVE_AUTOMATIONS} automations are already on for this person, the most at one time. Turn one off or let a task finish first.`
    : null;

/** What is on for this person now. One statement over four indexed tables. */
export async function activeAutomationCount(db: DbOrTx, userId: string): Promise<number> {
  const [row] = (await db.execute(sql`
    select
      (select count(*) from assistant_task t
        where t.user_id = ${userId}::uuid and t.status = 'active'
          and not exists (select 1 from proposed_action w where w.task_id = t.id and w.origin = 'workflow')
          and exists (select 1 from proposed_action s where s.task_id = t.id and s.task_seq is not null and s.tool <> 'remind'))
      + (select count(*) from automation where user_id = ${userId}::uuid and status = 'active')
      + (select count(*) from workflow where owner_id = ${userId}::uuid and status = 'active')
      + (select count(*) from agent_skill where user_id = ${userId}::uuid and enabled and archived_at is null)
      as n`)) as unknown as { n: number | string }[];
  return Number(row?.n ?? 0);
}

/**
 * Run `write`, which turns one thing on for `userId`, only when there is room. The count and the write are one transaction
 * (a savepoint inside the caller's) behind a lock per person, so two approvals at once cannot both take the last place.
 * `refuse` throws the caller's own kind of error.
 */
export async function withAutomationRoom<T>(
  db: DbOrTx,
  userId: string,
  refuse: (message: string) => never,
  write: (tx: DbOrTx) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 131))`);
    const no = roomMessage(await activeAutomationCount(tx, userId));
    if (no) refuse(no);
    return write(tx);
  });
}
