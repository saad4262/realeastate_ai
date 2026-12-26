import { describe, expect, it } from 'vitest';
import { changedLiveParts, joinLiveStamp, LIVE_PARTS } from './live-stamp';

const stamp = (o: Partial<Record<(typeof LIVE_PARTS)[number], string>> = {}) =>
  joinLiveStamp({ mail: '2026-12-26 10:00:00+00:3', team: '2026-12-26 09:00:00+00', bell: '', chats: '2026-12-26 08:00:00+00,2026-12-25 07:00:00+00', ...o });

describe('the live stamp (P1-3)', () => {
  it('names only the part that moved', () => {
    expect([...changedLiveParts(stamp(), stamp({ chats: '2026-12-26 10:05:00+00,2026-12-25 07:00:00+00' }))]).toEqual(['chats']);
    expect([...changedLiveParts(stamp(), stamp({ mail: '2026-12-26 10:01:00+00:3' }))]).toEqual(['mail']);
    expect([...changedLiveParts(stamp(), stamp({ bell: '2026-12-26 10:02:00+00', team: 'x' }))]).toEqual(['team', 'bell']);
    expect(changedLiveParts(stamp(), stamp()).size).toBe(0);
  });
  it('a stamp not in this shape counts as everything moved', () => {
    expect(changedLiveParts('old-format', stamp())).toEqual(new Set(LIVE_PARTS));
  });
  it('a member who may not read mail has "-" for mail, still four parts', () => {
    expect(stamp({ mail: '-' }).split('|')).toHaveLength(4);
  });
});
