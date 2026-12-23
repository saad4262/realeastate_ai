/**
 * Small words the CRM workspace (Stitch "CRM and Contacts") draws: a person's initials, their short code, how long
 * ago, and when a follow-up falls. Pure; dates are read on Sydney time, the zone LocalTime renders on the server.
 */

const ZONE = 'Australia/Sydney';
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const SHORT = new Intl.DateTimeFormat('en-AU', { timeZone: ZONE, day: 'numeric', month: 'short' });
const CLOCK = new Intl.DateTimeFormat('en-AU', { timeZone: ZONE, hour: 'numeric', minute: '2-digit' });

/** "James Anderson" → "JA"; one word gives one letter. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0]!, words[words.length - 1]!] : words;
  return letters.map((w) => w[0]!.toUpperCase()).join('') || '?';
}

/** The design's "CT-008421": the id's last six characters, so it is stable and unique enough to read out. */
export function contactCode(id: string): string {
  return `CT-${id.replace(/-/g, '').slice(-6).toUpperCase()}`;
}

/** "Just now", "2h ago", "3d ago", "2w ago", then the date. */
export function shortAgo(at: Date, now: Date): string {
  const min = Math.max(Math.floor((now.getTime() - at.getTime()) / 60_000), 0);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)}h ago`;
  if (min < 7 * 24 * 60) return `${Math.floor(min / (24 * 60))}d ago`;
  if (min < 35 * 24 * 60) return `${Math.floor(min / (7 * 24 * 60))}w ago`;
  return SHORT.format(at);
}

export type FollowUp = { day: string; time: string | null; tone: 'overdue' | 'soon' | 'later' };

/** When a next action falls, as the directory's chip: overdue, today or tomorrow (with the time), or a date. */
export function followUp(at: Date, now: Date): FollowUp {
  const days = Math.round((Date.parse(DAY.format(at)) - Date.parse(DAY.format(now))) / 86_400_000);
  const time = CLOCK.format(at).replace(':00', '').replace(/\s/g, '');
  if (at < now) return { day: 'Overdue', time: SHORT.format(at), tone: 'overdue' };
  if (days === 0) return { day: 'Today', time, tone: 'soon' };
  if (days === 1) return { day: 'Tomorrow', time: null, tone: 'soon' };
  return { day: SHORT.format(at), time: null, tone: 'later' };
}

/** Change on last month, as the card says it; null when last month had nobody to compare with. */
export function percentChange(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 1000) / 10;
}
