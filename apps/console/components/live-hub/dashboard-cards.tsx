import Link from 'next/link';
import type { DashboardSummary } from '@repo/core/dashboards';
import { AUDIENCE_SHORT } from './load';
import { hubHref, type HubSurface } from './paths';
import s from './live-hub.module.css';

/**
 * The Home's "3. Custom Dashboard": the person's dashboards (Projects, ADR 0071) as the design's compact cards.
 * No figure is drawn here — each card names its widgets; View opens the dashboard, which computes them.
 */
export function DashboardCompact({ rows, surface, emptyText }: { rows: DashboardSummary[]; surface: HubSurface; emptyText: string }) {
  return (
    <div className={s.panel}>
      {rows.length === 0 ? <p className={s.empty}>{emptyText}</p> : null}
      {rows.map((d) => (
        <article key={d.id} className={s.card}>
          <div className={s.cardTop}>
            <div className={s.cardName}>
              <span className={`${s.i} ${s.i17} ${s.metaIcon}`} aria-hidden="true">dashboard</span>
              <span className={`${s.agentName} ${s.truncate}`}>{d.title}</span>
            </div>
            <span className={`${s.chip} ${s.toneOk}`} style={{ whiteSpace: 'nowrap' }}>{AUDIENCE_SHORT[d.audience]}</span>
          </div>
          <p className={`${s.rowTextVariant} ${s.truncate}`}>{d.preview.map((w) => w.title).join(' · ') || 'No widgets yet'}</p>
          <div className={s.cardFoot}>
            <span className={s.time}>
              {d.widgetCount} widget{d.widgetCount === 1 ? '' : 's'}
            </span>
            <Link href={hubHref(surface, `/projects/${d.id}`)} className={`${s.btn} ${s.btnSm} ${s.stretch}`}>
              <span className={`${s.i} ${s.i15} ${s.btnIcon}`} aria-hidden="true">visibility</span>
              <span>View</span>
            </Link>
          </div>
        </article>
      ))}
    </div>
  );
}
