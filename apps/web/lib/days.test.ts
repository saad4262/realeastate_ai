import { describe, expect, it } from 'vitest';
import { soldAgo } from './days';

const now = new Date('2026-12-25T02:00:00Z'); // 1 pm in Sydney

describe('soldAgo', () => {
  it('names the gap in days, then months, then years', () => {
    expect(soldAgo(new Date('2026-12-25T00:00:00Z'), now)).toBe('today');
    expect(soldAgo(new Date('2026-12-24T00:00:00Z'), now)).toBe('yesterday');
    expect(soldAgo(new Date('2026-12-23T00:00:00Z'), now)).toBe('2 days ago');
    expect(soldAgo(new Date('2026-10-16T00:00:00Z'), now)).toBe('2 months ago');
    expect(soldAgo(new Date('2024-03-11T00:00:00Z'), now)).toBe('2 years ago');
  });

  it('never says "in 2 days" for a date past today', () => {
    expect(soldAgo(new Date('2026-12-27T00:00:00Z'), now)).toBe('today');
  });
});
