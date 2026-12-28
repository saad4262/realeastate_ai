import Link from 'next/link';
import { roleMatrix, rosterStats, ROLE_SUMMARY, teamInsights } from '@repo/core/team-workspace';
import { getTeamThread, listTeamThreads } from '@repo/core/team-messages';
import { getConsoleDb } from '../../../lib/db';
import { loadActor } from '../../../lib/load-actor';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';
import { requireConsoleAccess } from '../../../lib/require-console-access';
import { getTeamRoster } from '../../../lib/team-roster';
import { MemberTable, roleLabel } from './member-table';
import { QuickInvite } from './quick-invite';
import { RolePreview } from './role-preview';

const ROLES = ['owner', 'admin', 'agent', 'property_manager', 'assistant', 'read_only'] as const;

/**
 * ADR 0144: Agency Dashboard, the first tab of the client's Stitch "Agency & Team Management". Every number is from
 * the roster (one statement), the invites and the org (lib/team-roster, shared with the tab bar).
 */
export default async function TeamDashboard() {
  const [{ agencyName }, { roster, invites, org }] = await Promise.all([
    requireConsoleAccess('agency'),
    getTeamRoster(),
  ]);
  // The newest conversation's last three messages, as the design's "Agents Online · Task Chat" card (read-only here).
  const chat = await latestChat();
  const now = new Date();
  const s = rosterStats(roster, invites);
  const insights = teamInsights(roster, invites, now);
  const online = roster.filter((r) => r.online);
  const office = org.offices[0] ?? null;
  const roleCounts = ROLES.map((role) => ({
    role,
    count: roster.filter((r) => r.role === role && r.status === 'active').length,
  }));
  const top = (xs: { label: string; count: number }[]) =>
    xs
      .slice(0, 3)
      .map((x) => `${x.count} ${x.label}`)
      .join(' · ');

  return (
    <div className={`${f.root} ${w.page}`}>
      <header className={w.head}>
        <div className={w.headMain}>
          <span className={w.headIcon} aria-hidden>
            <span className={f.glyph} style={{ fontSize: 22 }}>
              corporate_fare
            </span>
          </span>
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <h1 className={w.h1}>Agency &amp; Team Management</h1>
              {agencyName ? <span className={w.chip}>{agencyName}</span> : null}
            </div>
            <p className={w.sub}>
              {office ? `${office.name} — ` : ''}one workspace for agents, staff, roles and team
              chat.
            </p>
          </div>
        </div>
        <div className={w.actions}>
          <Link href="/team/chat" className={f.btn}>
            <span className={w.dot} aria-hidden />
            Team Chat ({s.online} Online)
          </Link>
          <QuickInvite trigger="user" teams={org.teams.map((t) => ({ id: t.id, name: t.name }))} />
        </div>
      </header>

      <section className={w.stats} aria-label="Team at a glance">
        <div className={w.stat}>
          <span className={w.statIcon} aria-hidden>
            <span className={f.glyph}>group</span>
          </span>
          <div>
            <p className={w.statLabel}>Total Users</p>
            <p className={w.statValue}>{s.totalUsers}</p>
            <p className={`${w.statNote} ${w.statNoteOk}`}>
              {s.online} Online · {s.pending} Pending
            </p>
          </div>
        </div>
        <div className={w.stat}>
          <span className={`${w.statIcon} ${w.statIconOk}`} aria-hidden>
            <span className={f.glyph}>badge</span>
          </span>
          <div>
            <p className={w.statLabel}>Active Agents</p>
            <p className={w.statValue}>{s.agents}</p>
            <p className={w.statNote}>{top(s.agentsByPosition) || 'Positions not set yet'}</p>
          </div>
        </div>
        <div className={w.stat}>
          <span className={`${w.statIcon} ${w.statIconMuted}`} aria-hidden>
            <span className={f.glyph}>support_agent</span>
          </span>
          <div>
            <p className={w.statLabel}>Staff Members</p>
            <p className={w.statValue}>{s.staff}</p>
            <p className={w.statNote}>{top(s.staffByDepartment) || 'Departments not set yet'}</p>
          </div>
        </div>
        <div className={w.stat}>
          <span className={`${w.statIcon} ${w.statIconWarn}`} aria-hidden>
            <span className={f.glyph}>domain</span>
          </span>
          <div>
            <p className={w.statLabel}>{org.offices.length > 1 ? 'Offices' : 'Single Office'}</p>
            <p className={w.statValue}>{org.offices.length || '—'}</p>
            <p className={w.statNote}>
              {office
                ? `${office.name} · ${org.teams.length} Team${org.teams.length === 1 ? '' : 's'}`
                : 'No office set'}
            </p>
          </div>
        </div>
      </section>

      <div className={w.cols}>
        <section className={w.card}>
          <div className={w.cardHead}>
            <h2 className={w.cardTitle}>Agency Management &amp; Control</h2>
            <span className={w.cardSub}>
              One agency, one database, isolated from every other agency
            </span>
          </div>
          <div className={`${w.cardBody} ${w.tiles}`}>
            <div className={w.tile}>
              <span className={w.tileLabel}>Manage Users</span>
              <span className={w.tileValue}>{s.totalUsers} accounts</span>
              <Link href="/team/agents" className={w.link}>
                View directory →
              </Link>
            </div>
            <div className={w.tile}>
              <span className={w.tileLabel}>Permissions</span>
              <span className={w.tileValue}>{ROLES.length} roles</span>
              <Link href="/team/roles" className={w.link}>
                See the matrix →
              </Link>
            </div>
            <div className={w.tile}>
              <span className={w.tileLabel}>Office &amp; Teams</span>
              <span className={w.tileValue}>
                {org.offices.length} Office · {org.teams.length} Teams
              </span>
              <Link href="/team/teams" className={w.link}>
                Manage teams →
              </Link>
            </div>
            <div className={w.tile}>
              <span className={w.tileLabel}>Security &amp; Audit</span>
              <span className={w.tileValue}>Sign-ins and changes</span>
              <Link href="/settings/audit" className={w.link}>
                Recent logs →
              </Link>
            </div>
          </div>
        </section>
        <div className={w.stack}>
          <section className={w.card}>
            <div className={w.cardHead}>
              <h2 className={w.cardTitle}>Agency Insights</h2>
            </div>
            <div className={w.cardBody}>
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
                <p className={w.insightText}>
                  Everyone has been in recently, no licence is lapsing, and no invite is waiting.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>

      <section className={w.card}>
        <div className={`${w.cardHead} ${w.cardHeadRule}`}>
          <div>
            <h2 className={w.cardTitle}>
              Active Agents &amp; Staff Directory{office ? ` (${office.name})` : ''}
            </h2>
            <p className={w.cardSub}>Open anyone&apos;s workspace with the eye, or message them.</p>
          </div>
          <div className={w.links}>
            <Link href="/team/agents" className={w.link}>
              All {s.agents} Agents →
            </Link>
            <Link href="/team/staff" className={w.link}>
              All {s.staff} Staff →
            </Link>
          </div>
        </div>
        <MemberTable
          rows={roster.filter((r) => r.status === 'active')}
          variant="dashboard"
          now={now}
          invites={invites}
        />
      </section>

      <div className={w.cols}>
        <div className={w.stack}>
          <RolePreview rows={roleMatrix('agent').slice(0, 4)} roleName="Sales agent" />
        </div>
        <aside className={w.stack}>
          <section className={w.card}>
            <div className={w.cardHead}>
              <h2 className={w.cardTitle}>
                <span
                  className={w.dot}
                  style={{ display: 'inline-block', marginRight: 8 }}
                  aria-hidden
                />
                Online Now · Team Chat
              </h2>
              <Link href="/team/chat" className={w.link}>
                Open →
              </Link>
            </div>
            <div className={w.cardBody}>
              {online.length ? (
                <div className={w.people}>
                  {online.map((r) => (
                    <Link key={r.userId} href={`/team/chat?with=${r.userId}`} className={w.person}>
                      <span className={w.dot} aria-hidden />
                      {r.name.split(' ')[0]}
                    </Link>
                  ))}
                </div>
              ) : (
                <p className={w.insightText}>Nobody else is in the console right now.</p>
              )}
              {chat ? (
                <div className={w.list} style={{ marginTop: 12 }}>
                  {chat.messages.map((msg) => (
                    <Link key={msg.id} href={`/team/chat?thread=${chat.id}`} className={w.listRow} style={{ textDecoration: 'none', display: 'block' }}>
                      <strong style={{ fontWeight: 500 }}>{msg.mine ? 'You' : msg.senderName}</strong>
                      <span className={w.muted} style={{ display: 'block' }}>
                        {msg.text.length > 140 ? `${msg.text.slice(0, 140)}…` : msg.text}
                      </span>
                    </Link>
                  ))}
                  <span className={w.listRow} style={{ fontSize: 11 }}>
                    <span className={w.muted}># {chat.subject}</span>
                  </span>
                </div>
              ) : null}
            </div>
          </section>

          <section className={w.card}>
            <div className={w.cardHead}>
              <h2 className={w.cardTitle}>Roles in Use</h2>
              <Link href="/team/roles" className={w.link}>
                Matrix →
              </Link>
            </div>
            <div className={w.cardBody}>
              <div className={w.list}>
                {roleCounts.map(({ role, count }) => (
                  <div key={role} className={w.listRow}>
                    <span>
                      <strong style={{ fontWeight: 500 }}>{roleLabel(role)}</strong>
                      <span className={w.muted} style={{ display: 'block' }}>
                        {ROLE_SUMMARY[role]}
                      </span>
                    </span>
                    <span className={f.pill}>
                      {count} user{count === 1 ? '' : 's'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

async function latestChat() {
  const session = await requireConsoleAccess('agency');
  const actor = (await loadActor(session.actor.userId)) ?? session.actor;
  try {
    const db = getConsoleDb();
    const list = await listTeamThreads(db, actor, { limit: 1 });
    const first = list.rows[0];
    if (!first) return null;
    const view = await getTeamThread(db, actor, first.id);
    return { id: view.id, subject: view.subject, messages: view.messages.slice(-3) };
  } catch {
    return null;
  }
}
