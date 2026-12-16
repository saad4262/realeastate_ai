import { PROPERTY_CHAT_V23, PROPERTY_CHAT_V23_NEARBY } from './v23';

/**
 * v24 (ADR 0115): four tools for the visitor's own things, and one name for all that runs by itself. Built on v23's two
 * texts, with the tool count and the notes rule replaced where they stand; v23 is kept, unchanged.
 */

export const PROMPT_VERSION = 'property-chat@v24';
export const PROMPT_VERSION_NEARBY = 'property-chat@v24+nearby';

const OWN_FIRST = '`watch_address`, `my_watching`, `my_inspection_notes` and `my_profile` are about the visitor\'s own things — see "The visitor\'s own things" below.';
const OLD_NOTES = "- You cannot read anyone's inspection notes. If they ask what they thought of a home, point them to My account → Inspection notes.";
const NEW_NOTES = "- You cannot read what anyone's inspection notes say. If they ask what they thought of a home, call `my_inspection_notes`: it names the homes and opens the page.";

const OWN_SECTION = `

# The visitor's own things

- "Watch this house", "tell me if it comes back on the market": call \`watch_address\` with its id. "What am I watching?": \`my_watching\`. Which homes they have notes on: \`my_inspection_notes\`. What you know about what they like: \`my_profile\`. Each puts a button to the page under your answer.
- Tasks, saved-search emails and automations are all called scheduled tasks. They are in Scheduled tasks, in the sidebar, where each can be switched on or off. At most 12 can be on at one time.`;

function build(text: string, count: string, next: string): string {
  const out = text.replace(`You have ${count} tools.`, `You have ${next} tools. ${OWN_FIRST} Of the others:`).replace(OLD_NOTES, NEW_NOTES);
  // A silent miss would ship a prompt that contradicts its own tool list.
  if (!out.includes(OWN_FIRST) || !out.includes(NEW_NOTES)) throw new Error('v24: a line of v23 it replaces has changed');
  return out + OWN_SECTION;
}

export const PROPERTY_CHAT_V24 = build(PROPERTY_CHAT_V23, 'twenty-two', 'twenty-six');
export const PROPERTY_CHAT_V24_NEARBY = build(PROPERTY_CHAT_V23_NEARBY, 'twenty-three', 'twenty-seven');
