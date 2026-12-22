/**
 * Words for times, in the agency's clock. Formatting only: every time came from the database.
 */

/** "2m ago", "3h ago", "Yesterday", "12 Dec". */
export function ago(at: Date, now: Date, timeZone: string): string {
  const s = Math.max(0, Math.round((now.getTime() - at.getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d}d ago`;
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone }).format(at);
}

/** "09:00 AM", the design's clock. */
export function clock(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone }).format(at);
}

/** "Sat, Dec 19, 2026". */
export function longDay(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone }).format(at);
}

/** YYYY-MM-DD of an instant in a time zone. */
export function ymd(at: Date, timeZone: string): string {
  const p = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).formatToParts(at);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
