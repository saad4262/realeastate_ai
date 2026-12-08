import { describe, expect, it } from 'vitest';
import { PROPERTY_CHAT_V22, PROPERTY_CHAT_V22_NEARBY } from './v22';
import { PROMPT_VERSION, PROMPT_VERSION_NEARBY, PROPERTY_CHAT_V23, PROPERTY_CHAT_V23_NEARBY } from './v23';

describe('prompt v23 (a sentence before a tool call stayed in the answer, DH6 live)', () => {
  it('keeps all of v22 and adds the rule to both texts', () => {
    expect([PROMPT_VERSION, PROMPT_VERSION_NEARBY]).toEqual(['property-chat@v23', 'property-chat@v23+nearby']);
    expect(PROPERTY_CHAT_V23.startsWith(PROPERTY_CHAT_V22)).toBe(true);
    expect(PROPERTY_CHAT_V23_NEARBY.startsWith(PROPERTY_CHAT_V22_NEARBY)).toBe(true);
    for (const p of [PROPERTY_CHAT_V23, PROPERTY_CHAT_V23_NEARBY]) {
      expect(p).toContain('# Tools before words');
      expect(p).toContain('call it straight away and say nothing first');
    }
  });
});
