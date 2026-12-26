import { and, eq, sql } from 'drizzle-orm';
import { lead, mailThread, type DbOrTx } from '@repo/db';
import { can, isAgencyAdminRole, type Actor } from '../permissions';
import { threadScopeFilters } from './threads';
import { joinLiveStamp } from './live-stamp';

/**
 * "Has anything arrived for me?" — for an open console to refresh itself the
 * moment the webhook stores an email (ADR 0035, instant delivery).
 *
 * The inbox used to refresh only when ITS OWN pull from Resend stored
 * something; once the webhook stores mail first, that pull finds nothing new
 * and the screen would sit stale. This asks the database instead.
 *
 * A stamp, not data: the newest activity on the conversations this person may
 * see (the inbox's own scope, `threadScopeFilters`), on the team conversations
 * they are on, in their bell, and on their texts and the agency's Pages (ADR 0135). It changes when any of them does; the
 * browser compares it with the last one and refreshes. It says nothing a
 * screen would not — no ids, no text. One statement.
 */
export async function consoleLiveStamp(db: DbOrTx, actor: Actor): Promise<string> {
  if (!actor.agencyId || !actor.membershipRole) return '';
  const agencyId = actor.agencyId;
  const team = sql<string | null>`(
    select max(x.created_at)::text from team_message x
    join team_thread_member me on me.thread_id = x.thread_id and me.user_id = ${actor.userId}
    where x.agency_id = ${agencyId}
  )`;
  const bell = sql<string | null>`(
    select max(n.created_at)::text from notification n
    where n.user_id = ${actor.userId} and n.agency_id = ${agencyId}
  )`;
  // ADR 0135: texts and the agency's Page messages, so the Communication Centre refreshes as they arrive. Each in the
  // reader's own scope: every number for an owner or admin, else their own; Pages only for those who read them.
  const everyNumber = isAgencyAdminRole(actor.membershipRole) && can(actor, 'sms:read', { type: 'sms', agencyId });
  const texts = sql`(select max(m.created_at)::text from sms_message m where m.agency_id = ${agencyId}${
    everyNumber ? sql`` : sql` and m.phone_number_id in (select pn.id from phone_number pn where pn.agency_id = ${agencyId} and pn.user_id = ${actor.userId})`
  })`;
  const pages = can(actor, 'social:read', { type: 'social', agencyId })
    ? sql`(select max(m.sent_at)::text from social_message m where m.agency_id = ${agencyId})`
    : sql`null`;
  const chats = sql<string | null>`concat_ws(',', ${texts}, ${pages})`;

  if (!can(actor, 'mail:read', { type: 'mail_thread', agencyId })) {
    const [row] = await db.execute<{ team: string | null; bell: string | null; chats: string | null }>(sql`select ${team} as team, ${bell} as bell, ${chats} as chats`);
    return joinLiveStamp({ mail: '-', team: row?.team ?? '', bell: row?.bell ?? '', chats: row?.chats ?? '' });
  }
  const [row] = await db
    .select({
      mail: sql<string | null>`max(${mailThread.lastMessageAt})::text`,
      threads: sql<number>`count(*)::int`,
      team,
      bell,
      chats,
    })
    .from(mailThread)
    .leftJoin(lead, eq(lead.id, mailThread.leadId))
    .where(and(...threadScopeFilters(db, actor)));
  return joinLiveStamp({ mail: `${row?.mail ?? ''}:${row?.threads ?? 0}`, team: row?.team ?? '', bell: row?.bell ?? '', chats: row?.chats ?? '' });
}
