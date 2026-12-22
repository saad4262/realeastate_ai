import { cookies } from 'next/headers';
import { listDashboards } from '@repo/core/dashboards';
import { HUB_PINS_COOKIE, parseHubPins, pinnedDashboards } from '@repo/core/live-hub';
import { DashboardsPage } from '@/components/live-hub/dashboards';
import { AUDIENCE_SHORT, hubTimeZone } from '@/components/live-hub/load';
import s from '@/components/live-hub/live-hub.module.css';
import { getConsoleDb } from '@/lib/db';
import { requireConsoleAccess } from '@/lib/require-console-access';

export const dynamic = 'force-dynamic';

/** LIVE HUB → Custom Dashboard: every dashboard this person may open, and the Home's shortlist. */
export default async function LiveHubDashboards() {
  const { actor } = await requireConsoleAccess('agency');
  const [rows, timeZone, jar] = await Promise.all([listDashboards(getConsoleDb(), actor), hubTimeZone(actor), cookies()]);
  const pins = pinnedDashboards(rows, parseHubPins(jar.get(HUB_PINS_COOKIE)?.value));
  const onHome = new Set(pins.chosen ? pins.rows.map((r) => r.id) : []);
  const day = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone });
  return (
    <div className={s.content}>
      <DashboardsPage
        chosen={pins.chosen}
        rows={rows.map((d) => ({
          id: d.id,
          title: d.title,
          audience: AUDIENCE_SHORT[d.audience],
          widgetCount: d.widgetCount,
          widgets: d.preview.map((w) => w.title),
          created: day.format(d.createdAt),
          pinned: onHome.has(d.id),
        }))}
      />
    </div>
  );
}
