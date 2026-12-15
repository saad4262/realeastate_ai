import { listCustomerMeetings } from '@repo/core/appointments';
import { listCustomerThreads } from '@repo/core/mail';
import { getWebDb } from './db';
import type { WebUser } from './session';

/** One row in the bell's popup. `key` changes when the thing changes, so a new email in an old thread shows as new. */
export type Notice = { key: string; kind: 'meeting' | 'email'; title: string; detail: string; at: string; href: string };

/**
 * What the bell shows: the buyer's next meetings and the agencies' latest emails, the same two reads as
 * /account/meetings (which stays the full page). Both core reads decide who may see what (can(), proved address).
 */
export async function loadNotifications(user: WebUser | null): Promise<{ items: Notice[] }> {
  if (!user) return { items: [] };
  const who = { userId: user.id, email: user.email ?? '' };
  const db = getWebDb();
  const [meetings, threads] = await Promise.all([
    listCustomerMeetings(db, who, { limit: 3 }),
    listCustomerThreads(db, who, { limit: 5 }),
  ]);
  const items: Notice[] = [
    ...meetings.rows
      .filter((m) => m.status !== 'cancelled')
      .map((m) => ({
        key: `meeting:${m.id}`,
        kind: 'meeting' as const,
        title: m.title,
        detail: m.agencyName,
        at: m.startsAt.toISOString(),
        href: '/account/meetings',
      })),
    ...threads.rows.map((t) => ({
      key: `email:${t.id}:${t.lastActivityAt.getTime()}`,
      kind: 'email' as const,
      title: t.subject,
      detail: t.agencyName,
      at: t.lastActivityAt.toISOString(),
      href: `/account/messages/${t.id}`,
    })),
  ];
  return { items };
}
