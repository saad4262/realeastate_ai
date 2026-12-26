/**
 * The open console's "anything new?" stamp (ADR 0035), as parts: built by consoleLiveStamp on the server, compared in
 * the browser. Client-safe — no database here.
 *
 * P1-3: the browser refreshes a page only when a part that page shows has moved, instead of on any change.
 */
export const LIVE_PARTS = ['mail', 'team', 'bell', 'chats'] as const;
export type LivePart = (typeof LIVE_PARTS)[number];

/** `|` never occurs inside a part: timestamps, counts, `:` and `,`. */
export function joinLiveStamp(parts: Record<LivePart, string>): string {
  return LIVE_PARTS.map((p) => parts[p]).join('|');
}

/** The parts that differ between two stamps; every part when either stamp is not in this shape. */
export function changedLiveParts(before: string, after: string): Set<LivePart> {
  const a = before.split('|');
  const b = after.split('|');
  if (a.length !== LIVE_PARTS.length || b.length !== LIVE_PARTS.length) return new Set(LIVE_PARTS);
  return new Set(LIVE_PARTS.filter((_, i) => a[i] !== b[i]));
}
