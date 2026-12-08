import { describe, expect, it } from 'vitest';
import { LEAD_IN_MAX_CHARS, leadInHold } from './lead-in';

describe('leadInHold', () => {
  it('holds a short opening and drops it when the round calls a tool', () => {
    const h = leadInHold();
    expect(h.push("Now I'll ")).toBe('');
    expect(h.push('search for homes.')).toBe('');
    expect(h.end(true)).toBe('');
  });

  it('gives a short opening back when the round ends in words', () => {
    const h = leadInHold();
    h.push('Hello there.');
    expect(h.end(false)).toBe('Hello there.');
  });

  it('lets go once the text is long, then streams every delta as it comes', () => {
    const h = leadInHold();
    const long = 'x'.repeat(LEAD_IN_MAX_CHARS + 1);
    expect(h.push(long)).toBe(long);
    expect(h.push(' more')).toBe(' more');
    expect(h.end(true)).toBe('');
  });

  it('lets go at a paragraph break: a first paragraph is an answer', () => {
    const h = leadInHold();
    expect(h.push('Short point.\n\nNext')).toBe('Short point.\n\nNext');
  });
});
