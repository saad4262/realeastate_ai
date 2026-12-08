/**
 * The guide's "Now I'll search for…" before a tool call (prompt v23 asks for none, and the model still says it
 * sometimes: Haiku 4.5, 2026-12-08). Each round's opening words are held until they are clearly an answer: longer
 * than LEAD_IN_MAX_CHARS or past a paragraph break, or the round ends in words. A round that ends in a tool call
 * with only a short opening said nothing worth keeping, and it is dropped from the stream and so from the saved
 * answer. A reply without tools waits only for its first ~200 characters.
 */
export const LEAD_IN_MAX_CHARS = 200;

export function leadInHold() {
  let held = '';
  let open = false;
  return {
    /** What to send now for this delta: '' while the opening is still held. */
    push(text: string): string {
      if (open) return text;
      held += text;
      if (held.length <= LEAD_IN_MAX_CHARS && !held.includes('\n\n')) return '';
      open = true;
      const out = held;
      held = '';
      return out;
    },
    /** At the round's end: what is still held, or '' when the round called a tool (then it was a lead-in). */
    end(calledTool: boolean): string {
      const out = calledTool ? '' : held;
      held = '';
      return out;
    },
  };
}
