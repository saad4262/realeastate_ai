import { loadMemberPerformance, TARGET_LABELS, TARGET_METRICS } from '@repo/core/team-workspace';
import type { Actor } from '@repo/core/permissions';
import w from '@/components/team/workspace.module.css';
import { getConsoleDb } from '../../../../../lib/db';
import { TargetForm } from '../small-forms';
import { Card, day, money, Stat } from './ui';

export async function PerformanceTab({ actor, userId }: { actor: Actor; userId: string }) {
  const p = await loadMemberPerformance(getConsoleDb(), actor, userId);
  const change = p.lastQuarterVolume
    ? Math.round(((p.volume - p.lastQuarterVolume) / p.lastQuarterVolume) * 100)
    : null;
  const fmt = (metric: string, v: number) => (metric === 'volume' ? money(v) : String(v));
  return (
    <>
      <section className={w.stats}>
        <Stat
          icon="payments"
          label="Sales Volume (this quarter)"
          value={money(p.volume)}
          note={
            change === null
              ? 'No sales last quarter'
              : `${change >= 0 ? '+' : ''}${change}% vs last quarter`
          }
        />
        <Stat
          icon="sell"
          tone="ok"
          label="Homes Sold (this quarter)"
          value={p.sold}
          note={`${p.newListings} new listings · ${p.appraisals} appraisals`}
        />
        <Stat
          icon="timer"
          tone="muted"
          label="Avg Days on Market"
          value={p.avgDaysOnMarket ?? '—'}
          note="Their sales, last 12 months"
        />
        <Stat
          icon="star"
          tone="warn"
          label="Client Rating"
          value={p.rating ? `${p.rating.average} / 5` : '—'}
          note={p.rating ? `${p.rating.count} reviews` : 'No reviews yet'}
        />
      </section>
      <div className={w.cols}>
        <Card
          title={`Targets vs Actuals (quarter from ${day(p.quarterStart)})`}
          sub="The agency sets the targets; the actuals are counted from listings and leads."
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {TARGET_METRICS.map((metric) => {
              const t = p.targets.find((x) => x.metric === metric);
              const actual =
                metric === 'volume'
                  ? p.volume
                  : metric === 'listings'
                    ? p.newListings
                    : metric === 'appraisals'
                      ? p.appraisals
                      : p.sold;
              const pct =
                t && t.target ? Math.min(100, Math.round((actual / t.target) * 100)) : null;
              return (
                <div key={metric}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span className={w.fieldValue}>{TARGET_LABELS[metric]}</span>
                    <span className={w.muted}>
                      {t
                        ? `${fmt(metric, actual)} / ${fmt(metric, t.target)} target (${Math.round((actual / (t.target || 1)) * 100)}%)`
                        : `${fmt(metric, actual)} · no target`}
                    </span>
                  </div>
                  <div className={w.progress}>
                    <div className={w.progressBar} style={{ width: `${pct ?? 0}%` }} />
                  </div>
                  <div style={{ marginTop: 6 }}>
                    <TargetForm
                      userId={userId}
                      metric={metric}
                      label="Target"
                      current={t?.target ?? null}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
        <Card title="Recent Closed Deals" flush>
          {p.recentDeals.length ? (
            <div className={w.list} style={{ margin: '0 16px 16px' }}>
              {p.recentDeals.map((d) => (
                <div key={d.listingId} className={w.listRow}>
                  <span>
                    {d.address}
                    <span className={w.muted} style={{ display: 'block' }}>
                      Sold {day(d.soldAt)}
                      {d.daysOnMarket !== null ? ` · ${d.daysOnMarket} days on market` : ''}
                    </span>
                  </span>
                  <strong style={{ fontWeight: 500 }}>{money(d.soldPrice)}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className={w.empty}>No sales recorded yet.</p>
          )}
        </Card>
      </div>
    </>
  );
}
