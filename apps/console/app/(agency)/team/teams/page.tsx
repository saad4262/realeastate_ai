import Link from 'next/link';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';
import { getTeamRoster } from '../../../../lib/team-roster';
import { workspaceHref } from '../member-table';
import { NewTeam, TeamEditor } from './team-editor';

/** ADR 0144: Teams & Office — the office, and the agency's teams with their lead and members. */
export default async function TeamsPage() {
  const { roster, org } = await getTeamRoster();
  const active = roster.filter((r) => r.status === 'active');
  const byId = new Map(active.map((r) => [r.userId, r]));
  const people = active.map((r) => ({ userId: r.userId, name: r.name, kind: r.memberKind }));
  const office = org.offices[0] ?? null;
  const inNoTeam = active.filter((r) => !org.teams.some((t) => t.memberIds.includes(r.userId)));
  return (
    <div className={`${f.root} ${w.page}`}>
      <header className={w.head}>
        <div>
          <h1 className={w.h1}>Teams &amp; Office</h1>
          <p className={w.sub}>
            {office ? `${office.name} — ` : ''}
            {active.length} user{active.length === 1 ? '' : 's'} across {org.teams.length} team
            {org.teams.length === 1 ? '' : 's'}. A team groups people and names a lead; what they
            may do is their role.
          </p>
        </div>
        <span className={w.chip}>
          {org.offices.length > 1 ? `${org.offices.length} offices` : 'Single Branch Mode'}
        </span>
      </header>

      <div className={w.cols}>
        <div className={w.stack}>
          {org.teams.map((t) => (
            <section key={t.id} className={w.card}>
              <div className={w.cardHead}>
                <div>
                  <h2 className={w.cardTitle}>{t.name}</h2>
                  <p className={w.cardSub}>
                    {t.memberCount} member{t.memberCount === 1 ? '' : 's'}
                    {t.leadName ? ` · Lead: ${t.leadName}` : ' · No lead yet'}
                  </p>
                </div>
              </div>
              <div className={w.cardBody}>
                {t.memberIds.length ? (
                  <div className={w.people}>
                    {t.memberIds.map((id) => {
                      const r = byId.get(id);
                      return r ? (
                        <Link key={id} href={workspaceHref(r)} className={w.person}>
                          <span className={`${w.dot} ${r.online ? '' : w.dotAway}`} aria-hidden />
                          {r.name}
                          {id === t.leadUserId ? ' · Lead' : ''}
                        </Link>
                      ) : null;
                    })}
                  </div>
                ) : (
                  <p className={w.insightText}>Nobody in this team yet.</p>
                )}
                <TeamEditor
                  teamId={t.id}
                  name={t.name}
                  memberIds={t.memberIds}
                  leadUserId={t.leadUserId}
                  people={people}
                />
              </div>
            </section>
          ))}
          <section className={w.card}>
            <div className={w.cardHead}>
              <h2 className={w.cardTitle}>Add a team</h2>
            </div>
            <div className={w.cardBody}>
              <NewTeam />
            </div>
          </section>
        </div>
        <aside className={w.stack}>
          <section className={w.card}>
            <div className={w.cardHead}>
              <h2 className={w.cardTitle}>Office</h2>
              <Link href="/settings/profile" className={w.link}>
                Edit →
              </Link>
            </div>
            <div className={w.cardBody}>
              {org.offices.length ? (
                org.offices.map((o) => (
                  <div key={o.id} style={{ marginBottom: 8 }}>
                    <p className={w.fieldValue}>
                      <strong style={{ fontWeight: 500 }}>{o.name}</strong>
                    </p>
                    <p className={w.muted}>
                      {[o.address, o.phone].filter(Boolean).join(' · ') || 'No address recorded'}
                    </p>
                  </div>
                ))
              ) : (
                <p className={w.insightText}>No office set.</p>
              )}
            </div>
          </section>
          <section className={w.card}>
            <div className={w.cardHead}>
              <h2 className={w.cardTitle}>Not in a Team ({inNoTeam.length})</h2>
            </div>
            <div className={w.cardBody}>
              {inNoTeam.length ? (
                <div className={w.people}>
                  {inNoTeam.map((r) => (
                    <Link key={r.userId} href={workspaceHref(r)} className={w.person}>
                      {r.name}
                    </Link>
                  ))}
                </div>
              ) : (
                <p className={w.insightText}>Everyone is in a team.</p>
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
