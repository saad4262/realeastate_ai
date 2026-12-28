import Link from 'next/link';
import { rosterStats, teamInsights } from '@repo/core/team-workspace';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';
import { getTeamRoster } from '../../../lib/team-roster';
import { MemberTable } from './member-table';
import { PendingInvites } from './pending-invites';
import { QuickInvite } from './quick-invite';

/**
 * ADR 0144: the Stitch "Agents" and "Staff" pages — header, four stat cards, the directory, the kind's pending
 * invites and its insights. One component, two kinds; the data is the shared per-request roster.
 */
export async function PeoplePage({ kind }: { kind: 'agent' | 'staff' }) {
  const { roster, invites, org } = await getTeamRoster();
  const now = new Date();
  const s = rosterStats(roster, invites);
  const rows = roster.filter((r) => r.memberKind === kind);
  const mine = invites.filter((i) => i.memberKind === kind);
  const insights = teamInsights(rows, mine, now);
  const office = org.offices[0] ?? null;
  const agent = kind === 'agent';
  const onlineN = rows.filter((r) => r.online).length;
  const activeN = rows.filter((r) => r.status === 'active').length;
  const byTeam = s.agentsByTeam;

  return (
    <div className={`${f.root} ${w.page}`}>
      <header className={w.head}>
        <div>
          <h1 className={w.h1}>{agent ? 'Agents' : 'Staff'}</h1>
          <p className={w.sub}>
            {agent
              ? `Real estate professionals${office ? ` at ${office.name}` : ''} — sales, leasing and property management.`
              : `Administration, marketing, finance and coordination${office ? ` at ${office.name}` : ''}.`}
          </p>
        </div>
        <div className={w.actions}>
          <Link href="/team/chat" className={f.btn}>
            <span className={w.dot} aria-hidden />
            {onlineN} {agent ? (onlineN === 1 ? 'Agent' : 'Agents') : 'Staff'} Online
          </Link>
          <QuickInvite trigger={kind} teams={org.teams.map((t) => ({ id: t.id, name: t.name }))} />
        </div>
      </header>

      <section className={w.stats} aria-label={agent ? 'Agents at a glance' : 'Staff at a glance'}>
        <div className={w.stat}>
          <span className={w.statIcon} aria-hidden>
            <span className={f.glyph}>{agent ? 'badge' : 'support_agent'}</span>
          </span>
          <div>
            <p className={w.statLabel}>Total {agent ? 'Agents' : 'Staff'}</p>
            <p className={w.statValue}>{rows.length}</p>
            <p className={w.statNote}>
              {activeN} Active · {mine.length} Pending
            </p>
          </div>
        </div>
        <div className={w.stat}>
          <span className={`${w.statIcon} ${w.statIconOk}`} aria-hidden>
            <span className={f.glyph}>wifi_tethering</span>
          </span>
          <div>
            <p className={w.statLabel}>Online Now</p>
            <p className={w.statValue}>{onlineN}</p>
            <p className={w.statNote}>Available in Team Chat</p>
          </div>
        </div>
        <div className={w.stat}>
          <span className={`${w.statIcon} ${w.statIconMuted}`} aria-hidden>
            <span className={f.glyph}>groups</span>
          </span>
          <div>
            <p className={w.statLabel}>{agent ? 'Agents by Team' : 'Departments'}</p>
            <p className={w.statValue}>{agent ? byTeam.length : s.staffByDepartment.length}</p>
            <p className={w.statNote}>
              {(agent ? byTeam : s.staffByDepartment)
                .slice(0, 3)
                .map((x) => `${x.count} ${x.label}`)
                .join(' · ') || (agent ? 'No teams yet' : 'Not set yet')}
            </p>
          </div>
        </div>
        <div className={w.stat}>
          <span className={`${w.statIcon} ${w.statIconWarn}`} aria-hidden>
            <span className={f.glyph}>domain</span>
          </span>
          <div>
            <p className={w.statLabel}>Office</p>
            <p className={w.statValue} style={{ fontSize: 16, lineHeight: '24px', marginTop: 6 }}>
              {office?.name ?? 'No office set'}
            </p>
            <p className={w.statNote}>
              {org.offices.length > 1 ? `${org.offices.length} offices` : 'Single branch'}
            </p>
          </div>
        </div>
      </section>

      {mine.length ? (
        <div id="pending-invites">
          <PendingInvites
            invites={mine.map((i) => ({ ...i, expiresAt: i.expiresAt.toISOString() }))}
          />
        </div>
      ) : null}

      <div className={w.stack}>
        <section className={w.card}>
          <div className={`${w.cardHead} ${w.cardHeadRule}`}>
            <div>
              <h2 className={w.cardTitle}>
                {agent ? 'Agent Directory' : `Staff Directory (${rows.length})`}
              </h2>
              <p className={w.cardSub}>
                Open a workspace with the eye:{' '}
                {agent ? '10 tabs per agent' : '8 tabs per staff member'}.
              </p>
            </div>
          </div>
          <MemberTable rows={rows} variant={agent ? 'agents' : 'staff'} now={now} />
        </section>
        <aside className={w.card}>
          <div className={w.cardHead}>
            <h2 className={w.cardTitle}>{agent ? 'Agent Insights' : 'Staff Workload'}</h2>
          </div>
          <div className={w.cardBody}>
            {agent ? null : (
              <div className={w.list} style={{ marginBottom: 12 }}>
                {rows
                  .filter((r) => r.openTasks)
                  .slice(0, 5)
                  .map((r) => (
                    <div key={r.userId} className={w.listRow}>
                      <span>{r.name}</span>
                      <span className={f.pill}>{r.openTasks} open</span>
                    </div>
                  ))}
              </div>
            )}
            {insights.length ? (
              <div className={w.list}>
                {insights.map((i) => (
                  <div key={i.text} className={w.listRow}>
                    <span>{i.text}</span>
                    {i.action ? (
                      <Link href={i.action.href} className={w.link}>
                        {i.action.label} →
                      </Link>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className={w.insightText}>Nothing needs attention right now.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
