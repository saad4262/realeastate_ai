/** Calendar days between two instants, as Sydney counts them: this is an Australian site, and a server has no day of its own. */
const SYDNEY_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' });

export function daysApart(earlier: Date, later: Date): number {
  // `en-CA` renders YYYY-MM-DD, which Date.parse reads as midnight UTC: whole days in the named zone, not 24-hour blocks.
  return Math.round((Date.parse(SYDNEY_DAY.format(later)) - Date.parse(SYDNEY_DAY.format(earlier))) / 86_400_000);
}
