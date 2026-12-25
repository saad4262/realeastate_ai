/** Calendar days between two instants, as Sydney counts them: this is an Australian site, and a server has no day of its own. */
const SYDNEY_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' });

export function daysApart(earlier: Date, later: Date): number {
  // `en-CA` renders YYYY-MM-DD, which Date.parse reads as midnight UTC: whole days in the named zone, not 24-hour blocks.
  return Math.round((Date.parse(SYDNEY_DAY.format(later)) - Date.parse(SYDNEY_DAY.format(earlier))) / 86_400_000);
}

const AGO = new Intl.RelativeTimeFormat('en-AU', { numeric: 'auto' });

/** "today", "yesterday", "5 days ago", "3 months ago", "2 years ago": how long ago a sale settled, for /sold's card. */
export function soldAgo(sold: Date, now: Date): string {
  const days = Math.max(daysApart(sold, now), 0);
  if (days < 31) return AGO.format(-days, 'day');
  if (days < 365) return AGO.format(-Math.floor(days / 30.44), 'month');
  return AGO.format(-Math.floor(days / 365.25), 'year');
}
