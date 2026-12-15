import { describe, expect, it } from 'vitest';
import { withSpoken } from './use-dictation';

describe('withSpoken', () => {
  it('adds what was heard after what was typed, and never past the box’s limit', () => {
    const heard = [[{ transcript: 'three bedrooms' }], [{ transcript: ' in Carlton ' }]];
    expect(withSpoken('', heard, 100)).toBe('three bedrooms in Carlton');
    expect(withSpoken('Find me ', heard, 100)).toBe('Find me three bedrooms in Carlton');
    expect(withSpoken('Find me', [], 100)).toBe('Find me');
    expect(withSpoken('Find me', heard, 10)).toBe('Find me th');
  });
});
