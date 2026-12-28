import Link from 'next/link';
import { roleMatrix, ROLE_SUMMARY } from '@repo/core/team-workspace';
import type { MembershipRole } from '@repo/core/permissions';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';
import { getTeamRoster } from '../../../../lib/team-roster';
import { roleLabel, workspaceHref } from '../member-table';
import { MatrixTable } from '../role-preview';

const ROLES: MembershipRole[] = [
  'owner',
  'admin',
  'agent',
  'property_manager',
  'assistant',
  'read_only',
];

/**
 * ADR 0144: Roles & Permissions. The six roles are the only roles (the user's decision); each matrix is read from
 * can(), so it says exactly what the server does. A person's role is changed on their Details → Edit.
 */
export default async function RolesPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string }>;
}) {
  const { role: asked } = await searchParams;
  const role = (ROLES as string[]).includes(asked ?? '') ? (asked as MembershipRole) : 'agent';
  const { roster } = await getTeamRoster();
  const holders = (r: MembershipRole) =>
    roster.filter((m) => m.role === r && m.status === 'active');
  return (
    <div className={`${f.root} ${w.page}`}>
      <header className={w.head}>
        <div>
          <h1 className={w.h1}>Roles &amp; Permissions</h1>
          <p className={w.sub}>
            Server-enforced access across modules, actions and data scope. Every cell below is asked
            of the same rules the server runs.
          </p>
        </div>
        <div className={w.actions}>
          <button
            type="button"
            className={f.btn}
            disabled
            title="Roles are fixed for now: the six below cover every agency we have."
          >
            + Create Custom Role
          </button>
        </div>
      </header>
      <div className={w.cols} style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr)' }}>
        <section className={w.card}>
          <div className={w.cardHead}>
            <h2 className={w.cardTitle}>Permission Hierarchy &amp; Roles</h2>
          </div>
          <div className={w.cardBody}>
            <div className={w.list}>
              {ROLES.map((r) => {
                const n = holders(r).length;
                return (
                  <Link
                    key={r}
                    href={`/team/roles?role=${r}`}
                    className={w.listRow}
                    style={{
                      textDecoration: 'none',
                      background: r === role ? 'var(--blue-bg)' : undefined,
                    }}
                    aria-current={r === role ? 'true' : undefined}
                  >
                    <span>
                      <strong
                        style={{ fontWeight: 500, color: r === role ? 'var(--blue)' : undefined }}
                      >
                        {roleLabel(r)}
                        {r === role ? ' (Selected)' : ''}
                      </strong>
                      <span className={w.muted} style={{ display: 'block' }}>
                        {ROLE_SUMMARY[r]} · {n} user{n === 1 ? '' : 's'}
                      </span>
                    </span>
                    <span className={f.glyph} aria-hidden>
                      chevron_right
                    </span>
                  </Link>
                );
              })}
            </div>
            <p className={f.hint} style={{ marginTop: 10 }}>
              Custom roles are not available: every check in the platform is written against these
              six.
            </p>
          </div>
        </section>
        <div className={w.stack}>
          <section className={w.card}>
            <div className={`${w.cardHead} ${w.cardHeadRule}`}>
              <div>
                <h2 className={w.cardTitle}>Module Permission Matrix — {roleLabel(role)}</h2>
                <p className={w.cardSub}>
                  Yes = anyone&apos;s in the agency · Own / Assigned = only their own records · No ·
                  — = not part of this module
                </p>
              </div>
              <span className={f.pillBlue}>Server-enforced</span>
            </div>
            <MatrixTable rows={roleMatrix(role)} />
          </section>
          <section className={w.card}>
            <div className={w.cardHead}>
              <h2 className={w.cardTitle}>Who Holds {roleLabel(role)}</h2>
            </div>
            <div className={w.cardBody}>
              {holders(role).length ? (
                <div className={w.people}>
                  {holders(role).map((m) => (
                    <Link key={m.userId} href={`${workspaceHref(m)}/details`} className={w.person}>
                      {m.name}
                    </Link>
                  ))}
                </div>
              ) : (
                <p className={w.insightText}>Nobody holds this role.</p>
              )}
              <p className={f.hint} style={{ marginTop: 10 }}>
                To change someone&apos;s role, open them and use Edit on Personal Details.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
