import { beforeEach, describe, expect, it, vi } from 'vitest';

const reads = { meetings: [] as unknown[], threads: [] as unknown[], runs: [] as unknown[], seenAt: null as Date | null, calls: 0 };
const counted = <T>(value: () => T) => async () => (reads.calls++, value());
vi.mock('./db', () => ({ getWebDb: () => ({}) }));
vi.mock('@repo/core/appointments', () => ({ listCustomerMeetings: counted(() => ({ rows: reads.meetings })) }));
vi.mock('@repo/core/mail', () => ({ listCustomerThreads: counted(() => ({ rows: reads.threads })) }));
vi.mock('@repo/core/tasks', () => ({ finishedRuns: counted(() => reads.runs) }));
vi.mock('@repo/core/notifications', () => ({ notificationsSeenAt: counted(() => reads.seenAt) }));

const { loadNotifications } = await import('./notifications');
const me = { id: 'u1', email: 'me@x.test', label: null };
const day = (n: number) => new Date(Date.UTC(2026, 0, n));

describe('loadNotifications', () => {
  beforeEach(() => Object.assign(reads, { meetings: [], threads: [], runs: [], seenAt: null, calls: 0 }));

  it('signed out: nothing, and nothing read', async () => {
    expect(await loadNotifications(null)).toEqual({ items: [] });
    expect(reads.calls).toBe(0);
  });

  it('a task’s report and a failed run open that run', async () => {
    reads.runs = [
      { id: 'r2', taskId: 't1', taskName: 'Weekly homes', at: day(9), failed: true, found: 0 },
      { id: 'r1', taskId: 't1', taskName: 'Weekly homes', at: day(2), failed: false, found: 3 },
    ];
    const { items } = await loadNotifications(me);
    expect(items.map((i) => [i.kind, i.detail, i.href, i.isNew])).toEqual([
      ['task', 'Could not run', '/account/tasks/t1?run=r2', true],
      ['task', '3 found', '/account/tasks/t1?run=r1', true],
    ]);
  });

  it('new means it happened after "Mark all read": a meeting by its invitation, not its start; an opened email never', async () => {
    reads.seenAt = day(5);
    reads.meetings = [
      { id: 'm1', title: 'Told before', agencyName: 'A', status: 'scheduled', startsAt: day(20), invitedAt: day(4) },
      { id: 'm2', title: 'Told since', agencyName: 'A', status: 'scheduled', startsAt: day(21), invitedAt: day(6) },
    ];
    const mail = (id: string, at: Date, unread: boolean) => ({ id, subject: id, agencyName: 'A', lastActivityAt: at, unread });
    reads.threads = [mail('opened', day(8), false), mail('waiting', day(7), true), mail('older', day(3), true)];
    reads.runs = [{ id: 'r1', taskId: 't1', taskName: 'Homes', at: day(6), failed: false, found: 1 }];
    const { items } = await loadNotifications(me);
    expect(items.map((i) => [i.key, i.isNew])).toEqual([
      ['meeting:m1', false],
      ['meeting:m2', true],
      ['email:opened', false],
      ['email:waiting', true],
      ['task:r1', true],
      ['email:older', false],
    ]);
  });
});
