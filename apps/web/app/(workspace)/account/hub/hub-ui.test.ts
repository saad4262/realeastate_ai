import { describe, expect, it } from 'vitest';
import { activityBucket } from './hub-ui';

describe('activityBucket', () => {
  const now = new Date('2026-12-22T03:00:00Z'); // 2 pm Sydney
  const back = (days: number) => new Date(now.getTime() - days * 86_400_000);
  it('groups by Sydney calendar day', () => {
    expect(activityBucket(new Date('2026-12-21T14:00:00Z'), now)).toBe('Today'); // 1 am Sydney, same day
    expect(activityBucket(new Date('2026-12-21T12:00:00Z'), now)).toBe('Yesterday'); // 11 pm Sydney the day before
    expect(activityBucket(back(7), now)).toBe('Last week');
    expect(activityBucket(back(8), now)).toBe('Last month');
    expect(activityBucket(back(31), now)).toBe('Last month');
    expect(activityBucket(back(32), now)).toBe('Later');
  });
});
