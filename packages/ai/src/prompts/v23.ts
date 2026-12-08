import { PROPERTY_CHAT_V22, PROPERTY_CHAT_V22_NEARBY } from './v22';

/**
 * v23. Every round's words stream straight to the visitor, so a line said before a tool call stays in the answer:
 * live on Haiku 4.5 (TEST-PLAN DH6, 2026-12-08) the guide began "I'll search for three-bedroom houses in Bondi for
 * you." then "Now I'll search for three-bedroom homes in Bondi." before the real answer. v23 asks for the tool
 * first and the words once, after it. Built on v22's two texts; v22 is kept, unchanged.
 */

export const PROMPT_VERSION = 'property-chat@v23';
export const PROMPT_VERSION_NEARBY = 'property-chat@v23+nearby';

const TOOLS_BEFORE_WORDS = `

# Tools before words

When you need a tool, call it straight away and say nothing first: no "I'll search…", "Let me check…" or "Now I'll…". Everything you write is shown to them as it is written, so a sentence before a tool call stays in your answer. Speak once, after the results, starting with what you found.`;

export const PROPERTY_CHAT_V23 = `${PROPERTY_CHAT_V22}${TOOLS_BEFORE_WORDS}`;
export const PROPERTY_CHAT_V23_NEARBY = `${PROPERTY_CHAT_V22_NEARBY}${TOOLS_BEFORE_WORDS}`;
