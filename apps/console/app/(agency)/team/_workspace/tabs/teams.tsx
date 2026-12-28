import Link from 'next/link';
import type { MemberProfile } from '@repo/core/team-workspace';
import w from '@/components/team/workspace.module.css';
import { getTeamRoster } from '../../../../../lib/team-roster';
import { Card } from './ui';

/** ADR 0144: their teams, who shares their work (co-agents on their listings; who they report to and who reports to them), and the office. */
export async function TeamsTab({ m }: { m: MemberProfile }) {
  const { roster } = await getTeamRoster();
  const byId = new Map(roster.map((r) => [r.userId, r]));
  const partners = [
    ...(m.job.reportsTo ? [{ userId: m.job.reportsTo.userId, why: 'Reports to them' }] : []),
    ...m.directReports.map((d) => ({ userId: d.userId, why: 'Reports to this person' })),
  ];
  return (
    <div className={w.cols}>
      <div className={w.stack}>
        <Card
          title="Office & Team Membership"
          aside={
            <Link href="/team/teams" className={w.link}>
              Manage teams →
            </Link>
          }
        >
          {m.teams.length ? (
            <div className={w.list}>
              {m.teams.map((t) => (
                <div key={t.id} className={w.listRow}>
                  <span>
                    <strong style={{ fontWeight: 500 }}>{t.name}</strong>
                    <span className={w.muted} style={{ display: 'block' }}>
                      {t.memberCount} member{t.memberCount === 1 ? '' : 's'}
                      {t.leadName ? ` · Team lead: ${t.leadName}` : ''}
                      {m.office ? ` · ${m.office.name}` : ''}
                    </span>
                  </span>
                  {t.roleInTeam === 'lead' ? <span className={w.chip}>Team Lead</span> : null}
                </div>
              ))}
            </div>
          ) : (
            <p className={w.insightText}>Not in a team yet. Add them on Teams &amp; Office.</p>
          )}
        </Card>
        <Card title="Reporting Line & Handover Partners">
          {partners.length ? (
            <div className={w.list}>
              {partners.map((p) => {
                const r = byId.get(p.userId);
                return (
                  <div key={`${p.userId}-${p.why}`} className={w.listRow}>
                    <span>
                      <Link
                        href={
                          r?.memberKind === 'staff'
                            ? `/team/staff/${p.userId}`
                            : `/team/agents/${p.userId}`
                        }
                        className={w.name}
                      >
                        {r?.name ?? 'A colleague'}
                      </Link>
                      <span className={w.muted} style={{ display: 'block' }}>
                        {p.why}
                        {r?.positionTitle ? ` · ${r.positionTitle}` : ''}
                      </span>
                    </span>
                    <span className={w.chip}>{r?.online ? 'Online' : 'Away'}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className={w.insightText}>No reporting line set. Set “Reports to” on Details.</p>
          )}
        </Card>
      </div>
      <Card title="Office Location">
        {m.office ? (
          <>
            <p className={w.fieldValue}>
              <strong style={{ fontWeight: 500 }}>{m.office.name}</strong>
            </p>
            <p className={w.muted}>{m.office.address ?? 'No address recorded'}</p>
          </>
        ) : (
          <p className={w.insightText}>No office set for this member.</p>
        )}
      </Card>
    </div>
  );
}
