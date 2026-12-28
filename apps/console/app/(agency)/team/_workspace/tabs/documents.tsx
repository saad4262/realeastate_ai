import { loadHr, mayOpenHr, type MemberProfile } from '@repo/core/team-workspace';
import type { Actor } from '@repo/core/permissions';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';
import { getConsoleDb } from '../../../../../lib/db';
import { HrDocumentActions, HrDocumentForm, HrEditForm, RevealField } from '../hr-vault';
import { Card, day } from './ui';

const STATUS: Record<string, [string, string | undefined]> = {
  on_file: ['On file', f.pill],
  verified: ['Verified', f.pillOk],
  signed: ['Signed', f.pillOk],
  expired: ['Expired', f.pillWarn],
};

function renewal(expiresOn: string | null): string | null {
  if (!expiresOn) return null;
  const days = Math.ceil((new Date(`${expiresOn}T00:00:00Z`).getTime() - Date.now()) / 86_400_000);
  return days < 0 ? 'Expired' : days <= 90 ? `Renewal in ${days}d` : null;
}

/**
 * ADR 0145: Documents & Compliance — the owner-only HR vault. Opening it is audited (in core). Anyone who may not
 * open it is told who can, and sees nothing of what is in it.
 */
export async function DocumentsTab({ actor, m }: { actor: Actor; m: MemberProfile }) {
  const db = getConsoleDb();
  if (!(await mayOpenHr(db, actor))) {
    return (
      <Card title="Documents & Compliance" sub="Owner-only HR vault">
        <p className={w.insightText}>
          Only the agency owner, and admins the owner allows, can open {m.name}&apos;s HR vault
          (employment files, police check, emergency contact, bank and super).
        </p>
      </Card>
    );
  }
  const hr = await loadHr(db, actor, m.userId);
  const verified = hr.documents.filter(
    (d) => d.status === 'verified' || d.status === 'signed',
  ).length;
  return (
    <div className={w.cols}>
      <div className={w.stack}>
        <Card
          title={
            m.kind === 'staff' ? 'Staff Employment & Compliance Files' : 'Compliance Documents'
          }
          sub={`${verified}/${hr.documents.length} verified · private bucket, owner-only, every open logged`}
          aside={<HrDocumentForm userId={m.userId} />}
          flush
        >
          {hr.documents.length || (m.kind === 'agent' && m.profile.licenceNumber) ? (
            <div className={w.tableWrap}>
              <table className={w.table}>
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Category</th>
                    <th>Reference / Number</th>
                    <th>Expiry / Renewal</th>
                    <th>Status</th>
                    <th className={w.right}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {m.kind === 'agent' && m.profile.licenceNumber ? (
                    <tr>
                      <td className={w.name}>Estate agent licence (from their profile)</td>
                      <td>Licensing</td>
                      <td className={w.mono}>{m.profile.licenceNumber}</td>
                      <td className={w.nowrap}>
                        {m.profile.licenceExpiry ? day(m.profile.licenceExpiry) : '—'}
                      </td>
                      <td>
                        <span className={f.pill}>Recorded</span>
                      </td>
                      <td className={w.right}>—</td>
                    </tr>
                  ) : null}
                  {hr.documents.map((d) => {
                    const [label, cls] = STATUS[d.status] ?? [d.status, f.pill];
                    const r = renewal(d.expiresOn);
                    return (
                      <tr key={d.id}>
                        <td className={w.name}>{d.title}</td>
                        <td>{d.category}</td>
                        <td className={w.mono}>{d.reference ?? '—'}</td>
                        <td className={w.nowrap}>
                          {d.expiresOn ? day(d.expiresOn) : 'Ongoing'}
                          {r ? (
                            <span className={f.pillWarn} style={{ marginLeft: 6 }}>
                              {r}
                            </span>
                          ) : null}
                        </td>
                        <td>
                          <span className={cls}>{label}</span>
                        </td>
                        <td className={w.right}>
                          <HrDocumentActions
                            userId={m.userId}
                            documentId={d.id}
                            hasFile={d.hasFile}
                            title={d.title}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={w.empty}>
              No HR files yet. Add the employment agreement, police check or CPD certificate.
            </p>
          )}
        </Card>
      </div>
      <aside className={w.stack}>
        <Card
          title="Personal & Payroll (HR vault)"
          sub={hr.updatedAt ? `Last changed ${day(hr.updatedAt)}` : 'Nothing stored yet'}
        >
          <dl className={w.fields} style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
            <div>
              <dt className={w.fieldLabel}>Emergency contact</dt>
              <dd className={w.fieldValue} style={{ marginLeft: 0 }}>
                {hr.emergencyName ? (
                  `${hr.emergencyName}${hr.emergencyRelation ? ` (${hr.emergencyRelation})` : ''}`
                ) : (
                  <span className={w.muted}>Not set</span>
                )}
              </dd>
            </div>
            <RevealField
              userId={m.userId}
              field="emergencyPhone"
              label="Emergency phone"
              masked="•••• ••• •••"
              isSet={hr.set.emergencyPhone}
            />
            <RevealField
              userId={m.userId}
              field="homeAddress"
              label="Residential address (HR only)"
              masked="On file"
              isSet={hr.set.homeAddress}
            />
            <RevealField
              userId={m.userId}
              field="bankBsb"
              label="BSB"
              masked="•••-•••"
              isSet={hr.set.bankBsb}
            />
            <RevealField
              userId={m.userId}
              field="bankAccount"
              label="Bank account"
              masked={`•••• ${hr.bankAccountLast4 ?? ''}`}
              isSet={hr.set.bankAccount}
            />
            <div>
              <dt className={w.fieldLabel}>Superannuation · pay</dt>
              <dd className={w.fieldValue} style={{ marginLeft: 0 }}>
                {[hr.payType, hr.superFund].filter(Boolean).join(' · ') || (
                  <span className={w.muted}>Not set</span>
                )}
              </dd>
            </div>
            <div>
              <dt className={w.fieldLabel}>Leave balance</dt>
              <dd className={w.fieldValue} style={{ marginLeft: 0 }}>
                {hr.leaveAnnualDays !== null || hr.leavePersonalDays !== null ? (
                  `${hr.leaveAnnualDays ?? 0} days annual · ${hr.leavePersonalDays ?? 0} days personal`
                ) : (
                  <span className={w.muted}>Not set</span>
                )}
              </dd>
            </div>
          </dl>
          <div style={{ marginTop: 14 }}>
            <HrEditForm
              userId={m.userId}
              keyConfigured={hr.keyConfigured}
              initial={{
                emergencyName: hr.emergencyName ?? '',
                emergencyRelation: hr.emergencyRelation ?? '',
                superFund: hr.superFund ?? '',
                payType: hr.payType ?? '',
                leaveAnnualDays: hr.leaveAnnualDays === null ? '' : String(hr.leaveAnnualDays),
                leavePersonalDays:
                  hr.leavePersonalDays === null ? '' : String(hr.leavePersonalDays),
              }}
            />
          </div>
        </Card>
      </aside>
    </div>
  );
}
