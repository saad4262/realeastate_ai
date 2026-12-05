import { createHmac } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';

/**
 * A visitor to the public site who is not signed in (ADR 0111): the `lah_vid` cookie names them, the IP is kept
 * only as an HMAC, and the property guide answers them `GUIDE_FREE_QUESTIONS` times before it asks them to sign up.
 */

export const VISITOR_COOKIE = 'lah_vid';
export const GUIDE_FREE_QUESTIONS = 5;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The cookie's value when it is a uuid, else null — it comes from the browser. */
export function visitorIdFrom(cookie: string | undefined | null): string | null {
  const v = cookie?.trim();
  return v && UUID.test(v) ? v.toLowerCase() : null;
}

/** Groups visitors from one address without storing it. Null with no secret or no IP. */
export function hashVisitorIp(ip: string | null | undefined, secret: string | null): string | null {
  const v = ip?.trim();
  if (!v || v === 'unknown' || !secret) return null;
  return createHmac('sha256', secret).update(`site-visitor-ip:${v}`).digest('hex').slice(0, 32);
}

export type SiteVisitor = { id: string; ipHash: string | null };

/**
 * The visit: the row made or its last visit moved on. One statement; an existing row is written at most once a
 * minute, since the presence ping (ADR 0112) calls this every minute from every open tab.
 */
export async function touchSiteVisitor(db: DbOrTx, v: SiteVisitor): Promise<void> {
  await db.execute(sql`
    insert into site_visitor (id, ip_hash) values (${v.id}, ${v.ipHash})
    on conflict (id) do update set last_seen_at = now(), ip_hash = coalesce(excluded.ip_hash, site_visitor.ip_hash)
    where site_visitor.last_seen_at < now() - interval '60 seconds'`);
}

/**
 * Takes one free question, or none when they are used up. One statement, so two tabs cannot both take the last.
 * Taken before the model runs: a turn that then fails still counts.
 */
export async function takeGuideQuestion(db: DbOrTx, v: SiteVisitor): Promise<{ allowed: boolean; used: number }> {
  const rows = await db.execute<{ guide_questions: number }>(sql`
    insert into site_visitor (id, ip_hash, guide_questions) values (${v.id}, ${v.ipHash}, 1)
    on conflict (id) do update set guide_questions = site_visitor.guide_questions + 1, last_seen_at = now(),
      ip_hash = coalesce(excluded.ip_hash, site_visitor.ip_hash)
    where site_visitor.guide_questions < ${GUIDE_FREE_QUESTIONS}
    returning guide_questions`);
  const [row] = [...rows];
  return row ? { allowed: true, used: Number(row.guide_questions) } : { allowed: false, used: GUIDE_FREE_QUESTIONS };
}

/**
 * Someone signed in on this browser: the visitor becomes theirs, and so do its anonymous activity and its guide
 * chats (ADR 0112) with their messages. One statement. A browser already claimed by someone else stays theirs;
 * nothing of it moves (sign-out deletes the cookie, so that is a browser kept from before ADR 0112).
 */
export async function claimSiteVisitor(db: DbOrTx, visitorId: string, userId: string): Promise<void> {
  await db.execute(sql`
    with v as (
      update site_visitor set user_id = ${userId} where id = ${visitorId} and (user_id is null or user_id = ${userId}) returning id
    ),
    a as (
      update site_activity a set user_id = ${userId} from v where a.visitor_id = v.id and a.user_id is null
    ),
    t as (
      update chat_thread t set user_id = ${userId} from v where t.visitor_id = v.id and t.user_id is null returning t.id
    )
    update chat_message m set user_id = ${userId} from t where m.thread_id = t.id and m.user_id is null`);
}
