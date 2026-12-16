import { describe, expect, it } from 'vitest';
import { roomMessage } from './allowance';

describe('the shared limit on what runs by itself (ADR 0122)', () => {
  it('lets a twelfth start and refuses a thirteenth, new or switched back on', () => {
    expect(roomMessage({ active: 11, kept: 11 }, true)).toBeNull();
    expect(roomMessage({ active: 12, kept: 12 }, true)).toMatch(/12 running/);
    expect(roomMessage({ active: 12, kept: 12 }, false)).toMatch(/12 running/);
  });
  it('paused ones do not count, but 50 in all is the end of adding, not of switching on', () => {
    expect(roomMessage({ active: 3, kept: 49 }, true)).toBeNull();
    expect(roomMessage({ active: 3, kept: 50 }, true)).toMatch(/Delete one/);
    expect(roomMessage({ active: 3, kept: 50 }, false)).toBeNull();
  });
});
