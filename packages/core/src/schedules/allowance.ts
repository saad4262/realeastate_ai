import { sql, type SQL } from 'drizzle-orm';
import type { Db, DbOrTx } from '@repo/db';

/**
 * One allowance for everything that runs by itself (ADR 0122): tasks, saved-search alerts and automations together, 12
 * active at a time per person. Paused ones do not count towards it; KEPT stops them piling up for ever.
 */
export const MAX_ACTIVE_SCHEDULED = 12;
export const MAX_KEPT_SCHEDULED = 50;

/** The sentence to refuse with, or null when there is room. Pure. */
export function roomMessage(have: { active: number; kept: number }, adding: boolean): string | null {
  if (have.active >= MAX_ACTIVE_SCHEDULED) return `You have ${MAX_ACTIVE_SCHEDULED} running, the most at one time. Switch one off in Scheduled tasks first.`;
  if (adding && have.kept >= MAX_KEPT_SCHEDULED) return `You have ${MAX_KEPT_SCHEDULED} scheduled tasks, on and off. Delete one to add another.`;
  return null;
}

/**
 * Run `write` only when there is room for one more active: the count and the write are one transaction behind a lock per
 * person, so two Accepts at once cannot both take the last place. `refuse` throws the caller's own kind of error.
 */
export async function withRoom<T>(db: Db, userId: string, opts: { adding: boolean; refuse: (message: string) => never }, write: (tx: DbOrTx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 115))`);
    const [have] = (await tx.execute(sql`
      select count(*) filter (where status = 'active')::int as active, count(*)::int as kept from (
        select status::text from search_schedule where user_id = ${userId} and status <> 'done'
        union all select status from buyer_automation where user_id = ${userId}) x`)) as unknown as { active: number; kept: number }[];
    const no = roomMessage({ active: Number(have?.active ?? 0), kept: Number(have?.kept ?? 0) }, opts.adding);
    if (no) opts.refuse(no);
    return write(tx);
  });
}

/** The chat something was set up in, only when it is this person's own: the id comes from the browser. */
export const ownThread = (userId: string, threadId: string | null | undefined): SQL | null =>
  threadId && /^[0-9a-f-]{36}$/i.test(threadId) ? sql`(select t.id from chat_thread t where t.id = ${threadId}::uuid and t.user_id = ${userId})` : null;
