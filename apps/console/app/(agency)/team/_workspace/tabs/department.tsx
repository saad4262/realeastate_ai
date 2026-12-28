import Link from 'next/link';
import type { MemberProfile } from '@repo/core/team-workspace';
import w from '@/components/team/workspace.module.css';
import { Card, Field } from './ui';

/** ADR 0144: the staff Department & Position tab. Edited with "Edit job details" on Personal & Employment Details. */
export function DepartmentTab({ m }: { m: MemberProfile }) {
  return (
    <div className={w.cols}>
      <div className={w.stack}>
        <Card
          title="Position Profile"
          aside={
            <Link href={`/team/staff/${m.userId}/details`} className={w.link}>
              Edit →
            </Link>
          }
        >
          <dl className={w.fields}>
            <Field label="Department" value={m.job.department} />
            <Field label="Position title" value={m.job.positionTitle} />
            <Field label="Direct supervisor" value={m.job.reportsTo?.name} />
            <Field
              label="Direct reports"
              value={
                m.directReports.length
                  ? `${m.directReports.length} staff member${m.directReports.length === 1 ? '' : 's'}`
                  : 'None'
              }
            />
            <Field label="Core operational mandate" value={m.job.mandate} wide />
          </dl>
        </Card>
        <Card title="Direct Reports">
          {m.directReports.length ? (
            <div className={w.list}>
              {m.directReports.map((d) => (
                <div key={d.userId} className={w.listRow}>
                  <span>
                    <strong style={{ fontWeight: 500 }}>{d.name}</strong>
                    <span className={w.muted} style={{ display: 'block' }}>
                      {d.positionTitle ?? '—'}
                    </span>
                  </span>
                  <span className={w.chip}>{d.online ? 'Online' : 'Away'}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className={w.insightText}>
              Nobody reports to them. Set “Reports to” on a colleague’s details.
            </p>
          )}
        </Card>
      </div>
      <Card title="Approval Authority">
        {m.job.approvalAuthority.length ? (
          <ul style={{ margin: 0, paddingLeft: 18 }} className={w.fieldValue}>
            {m.job.approvalAuthority.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        ) : (
          <p className={w.insightText}>
            Not written down yet. What they may approve is set by their role (Access &amp;
            Permissions); this list is for the team to read.
          </p>
        )}
      </Card>
    </div>
  );
}
