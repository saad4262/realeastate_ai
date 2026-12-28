import Link from 'next/link';
import type { MemberProfile } from '@repo/core/team-workspace';
import w from '@/components/team/workspace.module.css';
import { getTeamRoster } from '../../../../../lib/team-roster';
import { MemberEdit } from '../../member-edit';
import { JobForm, type JobValues } from '../job-form';
import { Card, day, Field } from './ui';

function jobValues(m: MemberProfile): JobValues {
  return {
    positionTitle: m.job.positionTitle ?? '',
    department: m.job.department ?? '',
    employmentType: m.job.employmentType ?? '',
    reportsTo: m.job.reportsTo?.userId ?? '',
    officeExtension: m.job.officeExtension ?? '',
    workingHours: m.job.workingHours ?? '',
    preferredChannel: m.job.preferredChannel ?? '',
    mandate: m.job.mandate ?? '',
    approvalAuthority: m.job.approvalAuthority.join('\n'),
    reivMembership: m.profile.reivMembership ?? '',
    cpdPoints: m.profile.cpdPoints === null ? '' : String(m.profile.cpdPoints),
    cpdRequired: m.profile.cpdRequired === null ? '' : String(m.profile.cpdRequired),
    cpdYear: m.profile.cpdYear === null ? '' : String(m.profile.cpdYear),
  };
}

function tenure(joinedAt: string | null): string | null {
  if (!joinedAt) return null;
  const months = Math.max(
    0,
    Math.floor((Date.now() - new Date(joinedAt).getTime()) / (30.44 * 86_400_000)),
  );
  return `${day(joinedAt)} (${Math.floor(months / 12)} yrs ${months % 12} mos)`;
}

/** ADR 0144 + 0145: the Details tab. Personal and payroll data is the owner-only HR vault, on Documents & Compliance. */
export async function DetailsTab({ m }: { m: MemberProfile }) {
  const { roster } = await getTeamRoster();
  const people = roster
    .filter((r) => r.status === 'active')
    .map((r) => ({ userId: r.userId, name: r.name }));
  const agent = m.kind === 'agent';
  const legal = [m.profile.firstName, m.profile.lastName].filter(Boolean).join(' ') || null;
  const docs = `/team/${agent ? 'agents' : 'staff'}/${m.userId}/documents`;
  return (
    <div className={w.cols}>
      <div className={w.stack}>
        <Card title="Contact & Identity">
          <dl className={w.fields}>
            <Field label="Full legal name" value={legal ?? m.name} />
            <Field label={agent ? 'Agent ID' : 'Staff ID'} value={m.memberNumber} mono />
            <Field label="Work email" value={m.email} />
            <Field label={agent ? 'Work mobile' : 'Work phone'} value={m.phone} />
            <Field
              label="Office extension"
              value={
                m.job.officeExtension
                  ? `${m.job.officeExtension}${m.office ? ` (${m.office.name})` : ''}`
                  : null
              }
            />
            <Field
              label={agent ? 'Preferred channel' : 'Working hours'}
              value={agent ? m.job.preferredChannel : m.job.workingHours}
            />
            {!agent ? <Field label="Office location" value={m.office?.name} /> : null}
          </dl>
        </Card>
        {agent ? (
          <Card
            title="Licensing & Accreditation"
            aside={m.profile.licenceNumber ? <span className={w.chip}>Licence on file</span> : null}
          >
            <dl className={w.fields}>
              <Field
                label="Estate agent licence"
                value={
                  m.profile.licenceNumber
                    ? `${m.profile.licenceNumber}${m.profile.licenceClass ? ` (${m.profile.licenceClass})` : ''}`
                    : null
                }
                mono
              />
              <Field
                label="Licence expiry"
                value={m.profile.licenceExpiry ? day(m.profile.licenceExpiry) : null}
              />
              <Field label="Institute membership" value={m.profile.reivMembership} />
              <Field
                label={`${m.profile.cpdYear ?? 'This year'}'s CPD points`}
                value={
                  m.profile.cpdPoints !== null
                    ? `${m.profile.cpdPoints}${m.profile.cpdRequired ? ` / ${m.profile.cpdRequired}` : ''} points`
                    : null
                }
              />
            </dl>
          </Card>
        ) : null}
        <Card title={agent ? 'Employment, Commission & Bio' : 'Employment Terms'}>
          <dl className={`${w.fields} ${agent ? w.fields3 : ''}`}>
            <Field label="Employment type" value={m.job.employmentType} />
            <Field label="Start date" value={tenure(m.joinedAt)} />
            {agent ? (
              <Field
                label="Commission split"
                value={
                  m.profile.commissionSplitAgent !== null
                    ? `${m.profile.commissionSplitAgent}% Agent / ${m.profile.commissionSplitAgency ?? 100 - m.profile.commissionSplitAgent}% Agency`
                    : null
                }
              />
            ) : null}
            {agent ? (
              <Field label="Primary suburbs" value={m.profile.territorySuburbs.join(', ')} />
            ) : null}
            {agent ? <Field label="Languages" value={m.profile.languages.join(', ')} /> : null}
            <Field label="Reports to" value={m.job.reportsTo?.name} />
            {agent ? <Field label="Public agent bio" value={m.profile.bio} wide /> : null}
          </dl>
        </Card>
        <div
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12 }}
        >
          <JobForm
            userId={m.userId}
            initial={jobValues(m)}
            agent={agent && m.profile.exists}
            people={people}
          />
          <MemberEdit
            target={{ kind: 'member', userId: m.userId }}
            isOwner={m.role === 'owner'}
            hasProfile={m.profile.exists}
            oldInvite={false}
            initial={{
              firstName: m.profile.firstName ?? '',
              lastName: m.profile.lastName ?? '',
              displayName: m.profile.displayName ?? m.name,
              email: m.email,
              phone: m.phone ?? '',
              licenceNumber: m.profile.licenceNumber ?? '',
              licenceExpiry: m.profile.licenceExpiry ? m.profile.licenceExpiry.slice(0, 10) : '',
              territory: m.profile.territorySuburbs.join(', '),
              operationalRole: '',
              commissionSplitAgent:
                m.profile.commissionSplitAgent === null
                  ? ''
                  : String(m.profile.commissionSplitAgent),
              role: m.role,
              memberKind: m.kind,
            }}
          />
        </div>
      </div>
      <aside className={w.stack}>
        <Card title="Emergency Contact" sub="Owner-only HR vault">
          <p className={w.insightText}>
            Kept in the HR vault: only the owner, and admins the owner allows, can open it.
          </p>
          <Link href={docs} className={w.link}>
            Open the HR vault →
          </Link>
        </Card>
        <Card
          title={agent ? 'Payroll & Trust Disbursement' : 'Payroll, Leave & Super'}
          sub="Owner-only HR vault"
        >
          <p className={w.insightText}>
            Bank account, superannuation{agent ? '' : ', leave balance'} and home address are
            encrypted in the HR vault.
          </p>
          <Link href={docs} className={w.link}>
            Open the HR vault →
          </Link>
        </Card>
      </aside>
    </div>
  );
}
