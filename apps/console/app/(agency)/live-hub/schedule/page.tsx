import { hubEvents, isHubAgentKey } from '@repo/core/live-hub';
import { hubTimeZone } from '@/components/live-hub/load';
import { ScheduleView, type ScheduleMode } from '@/components/live-hub/schedule';
import { ymd } from '@/components/live-hub/format';
import s from '@/components/live-hub/live-hub.module.css';
import { getConsoleDb } from '@/lib/db';
import { requireConsoleAccess } from '@/lib/require-console-access';

export const dynamic = 'force-dynamic';

type SP = Promise<Record<string, string | string[] | undefined>>;

const DAY = 86_400_000;
/** Date arithmetic on YYYY-MM-DD, at UTC noon so no clock change moves the day. */
const at = (d: string) => new Date(`${d}T12:00:00Z`);
const add = (d: string, n: number) => new Date(at(d).getTime() + n * DAY).toISOString().slice(0, 10);
/** Monday on or before the day. */
const monday = (d: string) => add(d, -((at(d).getUTCDay() + 6) % 7));

/**
 * LIVE HUB → Scheduled timeline (mock scheduled-timeline-1.html): everything the AI did, is doing and will do on a
 * day, a week or a month, in the agency's clock. The view and the date are the URL; the filters are the island's.
 */
export default async function LiveHubSchedule({ searchParams }: { searchParams: SP }) {
  const { actor } = await requireConsoleAccess('agency');
  const sp = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
  const mode: ScheduleMode = first(sp.view) === 'week' ? 'week' : first(sp.view) === 'month' ? 'month' : 'day';
  const timeZone = await hubTimeZone(actor);
  const today = ymd(new Date(), timeZone);
  const asked = /^\d{4}-\d{2}-\d{2}$/.test(first(sp.date)) && !Number.isNaN(at(first(sp.date)).getTime()) ? first(sp.date) : today;

  let start = asked;
  let days = 1;
  if (mode === 'week') {
    start = monday(asked);
    days = 7;
  } else if (mode === 'month') {
    start = monday(`${asked.slice(0, 8)}01`);
    days = 42;
  }
  const result = await hubEvents(getConsoleDb(), actor, { date: start, days });
  const agent = first(sp.agent);

  return (
    <div className={s.content} style={{ gap: 'var(--panel-gap)' }}>
      {result ? (
        <ScheduleView
          mode={mode}
          date={asked}
          start={start}
          days={days}
          today={today}
          timeZone={result.timeZone}
          now={new Date()}
          initialAgent={isHubAgentKey(agent) ? agent : 'all'}
          events={result.events}
        />
      ) : (
        <>
          <h1 className={s.h1Title}>Scheduled Timeline</h1>
          <div className={s.panel}>
            <p className={s.empty}>Your role does not show the agency&apos;s automatic work.</p>
          </div>
        </>
      )}
    </div>
  );
}
