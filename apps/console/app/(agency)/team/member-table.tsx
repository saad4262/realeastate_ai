import Link from 'next/link';
import { ROLE_LABELS, type AssignableRole } from '@repo/core/team/kinds';
import type { RosterRow } from '@repo/core/team-workspace';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';

/** "Owner" is never assignable, so it is not in ROLE_LABELS. */
export function roleLabel(role: string): string {
  return role === 'owner' ? 'Owner' : (ROLE_LABELS[role as AssignableRole] ?? role);
}

export function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((x) => x[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

/** "Online now", "Seen 3 h ago", "Seen 4 d ago", "Never". Server-rendered from the row's time. */
export function seenLabel(r: Pick<RosterRow, 'online' | 'lastSeenAt'>, now: Date): string {
  if (r.online) return 'Online now';
  if (!r.lastSeenAt) return 'Not seen yet';
  const mins = Math.floor((now.getTime() - new Date(r.lastSeenAt).getTime()) / 60_000);
  if (mins < 60) return `Seen ${Math.max(mins, 1)} min ago`;
  if (mins < 24 * 60) return `Seen ${Math.floor(mins / 60)} h ago`;
  return `Seen ${Math.floor(mins / (24 * 60))} d ago`;
}

export function workspaceHref(r: Pick<RosterRow, 'userId' | 'memberKind'>): string {
  return `/team/${r.memberKind === 'staff' ? 'staff' : 'agents'}/${r.userId}`;
}

function Avatar({ r }: { r: RosterRow }) {
  return (
    <span className={w.avatar} aria-hidden>
      {initialsOf(r.name)}
      <span className={`${w.presence} ${r.online ? '' : w.presenceAway}`} />
    </span>
  );
}

function StatusPill({ status }: { status: string }) {
  return (
    <span className={status === 'active' ? f.pillOk : f.pillWarn}>
      {status === 'active' ? 'Active' : status === 'suspended' ? 'Suspended' : status}
    </span>
  );
}

type Variant = 'dashboard' | 'agents' | 'staff';

/**
 * ADR 0144: the Stitch directory table. Dashboard: User & Presence · Position & Team · Access Role · Workload ·
 * Status · Actions. Agents adds Listings/Leads and Last login; Staff shows Department.
 */
export function MemberTable({
  rows,
  variant,
  now,
  invites = [],
}: {
  rows: RosterRow[];
  variant: Variant;
  now: Date;
  /** Dashboard only: pending invites as rows, as the design shows "Invited · Pending · Resend Invite". */
  invites?: { id: string; name: string; email: string; memberKind: 'agent' | 'staff' }[];
}) {
  if (!rows.length && !invites.length)
    return <p className={w.empty}>Nobody here yet. Add someone with the button above.</p>;
  return (
    <div className={w.tableWrap}>
      <table className={w.table}>
        <thead>
          <tr>
            <th>
              {variant === 'agents'
                ? 'Agent'
                : variant === 'staff'
                  ? 'Staff Member'
                  : 'User & Presence'}
            </th>
            <th>{variant === 'staff' ? 'Position & Department' : 'Position & Team'}</th>
            {variant === 'dashboard' ? <th>Access Role</th> : null}
            {variant === 'dashboard' ? <th>Workload</th> : null}
            {variant !== 'dashboard' ? <th>Status</th> : null}
            {variant !== 'dashboard' ? <th>Access Role</th> : null}
            {variant === 'agents' ? <th>Listings / Leads</th> : null}
            {variant === 'dashboard' ? <th>Status</th> : <th>Last Login</th>}
            <th className={w.right}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const href = workspaceHref(r);
            const workload =
              r.memberKind === 'staff'
                ? `${r.openTasks} open task${r.openTasks === 1 ? '' : 's'}`
                : `${r.activeListings} Listings · ${r.openLeads} Leads`;
            return (
              <tr key={r.userId}>
                <td>
                  <div className={w.who}>
                    <Avatar r={r} />
                    <div style={{ minWidth: 0 }}>
                      <Link href={href} className={w.name}>
                        {r.name}
                      </Link>
                      <p className={w.mono}>
                        {[r.memberNumber, r.online ? 'Online' : null].filter(Boolean).join(' · ') ||
                          r.email}
                      </p>
                    </div>
                  </div>
                </td>
                <td>
                  <p style={{ margin: 0 }}>
                    {r.positionTitle || (r.memberKind === 'staff' ? 'Staff' : 'Agent')}
                  </p>
                  <p className={w.muted}>
                    {(variant === 'staff' ? r.department : r.teams.join(', ')) || '—'}
                  </p>
                </td>
                {variant === 'dashboard' ? (
                  <td>
                    <span className={f.pill}>{roleLabel(r.role)}</span>
                  </td>
                ) : null}
                {variant === 'dashboard' ? <td className={w.nowrap}>{workload}</td> : null}
                {variant !== 'dashboard' ? (
                  <td className={w.nowrap}>
                    <StatusPill status={r.status} />
                  </td>
                ) : null}
                {variant !== 'dashboard' ? (
                  <td>
                    <span className={f.pill}>{roleLabel(r.role)}</span>
                  </td>
                ) : null}
                {variant === 'agents' ? (
                  <td
                    className={w.nowrap}
                  >{`${r.activeListings} Listings · ${r.openLeads} Leads`}</td>
                ) : null}
                {variant === 'dashboard' ? (
                  <td>
                    <StatusPill status={r.status} />
                  </td>
                ) : (
                  <td className={`${w.muted} ${w.nowrap}`}>{seenLabel(r, now)}</td>
                )}
                <td className={w.right}>
                  <span className={w.rowActions}>
                    <Link
                      href={href}
                      className={w.iconLink}
                      title={`Open ${r.name}'s workspace`}
                      aria-label={`Open ${r.name}'s workspace`}
                    >
                      <span className={f.glyph} aria-hidden>
                        visibility
                      </span>
                    </Link>
                    <Link
                      href={`/team/chat?with=${r.userId}`}
                      className={`${w.iconLink} ${w.iconLinkBlue}`}
                      title={`Message ${r.name}`}
                      aria-label={`Message ${r.name}`}
                    >
                      <span className={f.glyph} aria-hidden>
                        chat
                      </span>
                    </Link>
                  </span>
                </td>
              </tr>
            );
          })}
          {invites.map((i) => (
            <tr key={i.id}>
              <td>
                <div className={w.who}>
                  <span className={w.avatar} aria-hidden>
                    {initialsOf(i.name)}
                    <span className={`${w.presence} ${w.presenceAway}`} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <p className={w.name} title={i.email}>
                      {i.name}
                    </p>
                    <p className={w.mono}>Invited</p>
                  </div>
                </div>
              </td>
              <td>
                <p style={{ margin: 0 }}>{i.memberKind === 'staff' ? 'Staff' : 'Agent'}</p>
                <p className={w.muted}>—</p>
              </td>
              <td>—</td>
              <td className={w.nowrap}>0 Assigned</td>
              <td className={w.nowrap}>
                <span className={f.pillWarn}>Pending</span>
              </td>
              <td className={w.right}>
                <Link
                  href={`/team/${i.memberKind === 'staff' ? 'staff' : 'agents'}#pending-invites`}
                  className={f.btn}
                >
                  Resend Invite
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
