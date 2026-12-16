import { describe, expect, it } from 'vitest';
import { PROPERTY_CHAT_TOOLS, PROPERTY_CHAT_TOOLS_WITHOUT_NEARBY } from '../tools';
import { PROMPT_VERSION, PROPERTY_CHAT_V24, PROPERTY_CHAT_V24_NEARBY } from './v24';

describe('prompt v24 (ADR 0122)', () => {
  it('counts the tools it is sent with, names the four new ones, and has no date', () => {
    expect(PROMPT_VERSION).toBe('property-chat@v24');
    expect(PROPERTY_CHAT_TOOLS_WITHOUT_NEARBY).toHaveLength(26);
    expect(PROPERTY_CHAT_V24).toContain('You have twenty-six tools.');
    expect(PROPERTY_CHAT_TOOLS).toHaveLength(27);
    expect(PROPERTY_CHAT_V24_NEARBY).toContain('You have twenty-seven tools.');
    for (const p of [PROPERTY_CHAT_V24, PROPERTY_CHAT_V24_NEARBY]) {
      for (const t of ['watch_address', 'my_watching', 'my_inspection_notes', 'my_profile']) expect(p).toContain(`\`${t}\``);
      expect(p).not.toContain('My account → Inspection notes');
      expect(p).toContain('At most 12');
      expect(p).not.toMatch(/\b20\d\d-\d\d-\d\d\b/);
    }
  });
});
