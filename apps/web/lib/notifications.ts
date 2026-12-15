import { listCustomerMeetings } from '@repo/core/appointments';
import { listCustomerThreads } from '@repo/core/mail';
import { notificationsSeenAt } from '@repo/core/notifications';
import { finishedRuns } from '@repo/core/tasks';
import { getWebDb } from './db';
import type { WebUser } from './session';

/** One row in the bell's popup. `at` is the time it shows; `isNew` is whether it happened after the last "Mark all read". */
export type Notice = { key: string; kind: 'meeting' | 'email' | 'task'; title: string; detail: string; at: string; href: string; isNew: boolean };

/**
 * What the bell shows: the buyer's next meetings, then the agencies' latest emails and their own tasks' reports, newest
 * first. The core reads decide who may see what (can(), proved address).
 */
export async function loadNotifications(user: WebUser | null): Promise<{ items: Notice[] }> {
  if (!user) return { items: [] };
  const who = { userId: user.id, email: user.email ?? '' };
  const db = getWebDb();
  const [meetings, threads, runs, seenAt] = await Promise.all([
    listCustomerMeetings(db, who, { limit: 3 }),
    listCustomerThreads(db, who, { limit: 5 }),
    finishedRuns(db, who, 5),
    notificationsSeenAt(db, who),
  ]);
  const isNew = (happened: Date) => !seenAt || happened > seenAt;
  const latest: Notice[] = [
    ...threads.rows.map((t) => ({
      key: `email:${t.id}`,
      kind: 'email' as const,
      title: t.subject,
      detail: t.agencyName,
      at: t.lastActivityAt.toISOString(),
      href: `/account/messages/${t.id}`,
      // Opened already, or their own reply was the last word: nothing new.
      isNew: t.unread && isNew(t.lastActivityAt),
    })),
    ...runs.map((r) => ({
      key: `task:${r.id}`,
      kind: 'task' as const,
      title: r.taskName,
      detail: r.failed ? 'Could not run' : `${r.found} found`,
      at: r.at.toISOString(),
      href: `/account/tasks/${r.taskId}?run=${r.id}`,
      isNew: isNew(r.at),
    })),
  ];
  return {
    items: [
      ...meetings.rows
        .filter((m) => m.status !== 'cancelled')
        .map((m) => ({
          key: `meeting:${m.id}`,
          kind: 'meeting' as const,
          title: m.title,
          detail: m.agencyName,
          at: m.startsAt.toISOString(),
          href: '/account/meetings',
          isNew: isNew(m.invitedAt),
        })),
      ...latest.sort((a, b) => b.at.localeCompare(a.at)),
    ],
  };
}
