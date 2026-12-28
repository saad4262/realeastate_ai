import { roleMatrix, type MemberProfile } from '@repo/core/team-workspace';
import { can, type Actor } from '@repo/core/permissions';
import { HrAccessToggle } from '../hr-vault';
import w from '@/components/team/workspace.module.css';
import { roleLabel } from '../../member-table';
import { MatrixTable } from '../../role-preview';
import { Card, Field, when } from './ui';

/** ADR 0144: their role's matrix (read from can()), and their sign-in security. The role is changed on Details → Edit. */
export function AccessTab({ actor, m }: { actor: Actor; m: MemberProfile }) {
  const ownerHere = can(actor, 'hr:delegate', { type: 'hr', agencyId: actor.agencyId });
  const rows = roleMatrix(m.role);
  return (
    <div className={w.cols}>
      <Card
        title={`Module-by-Module Permissions (${roleLabel(m.role)})`}
        sub={`Data scope: ${rows.find((r) => r.key === 'leads')?.scope ?? '—'}. Change the role on Personal Details → Edit.`}
        flush
      >
        <MatrixTable rows={rows} />
      </Card>
      <Card title="Security & Session Status">
        <dl className={w.fields} style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
          <Field
            label="Two-factor sign-in (MFA)"
            value={m.security.mfaEnabled ? 'Enabled (authenticator app)' : 'Not set up'}
          />
          <Field
            label="Signed-in devices"
            value={`${m.security.sessions} active session${m.security.sessions === 1 ? '' : 's'}`}
          />
          <Field label="Last sign-in activity" value={when(m.security.lastSignInAt)} />
          <Field
            label="Last seen in the console"
            value={m.online ? 'Online now' : when(m.lastSeenAt)}
          />
          {m.role === 'admin' ? (
            <Field label="HR vault (ADR 0145)" value={m.hrAccess ? 'May open it' : 'Not allowed'} />
          ) : null}
        </dl>
        {m.role === 'admin' && ownerHere ? (
          <div style={{ marginTop: 12 }}>
            <HrAccessToggle userId={m.userId} on={m.hrAccess} />
          </div>
        ) : null}
      </Card>
    </div>
  );
}
