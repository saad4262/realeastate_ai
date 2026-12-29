import { seekerConsent } from '@repo/core/platform';
import os from '@/components/admin/os.module.css';
import { Stamp } from '@/components/admin/os-time';
import { SeekerFrame, SoonButton } from '@/components/admin/seeker-frame';
import { openSeeker } from '@/lib/admin-seeker';
import { getConsoleDb } from '@/lib/db';

/**
 * Marketing & Consent (ADR 0146): their switches for what keeps, sends or learns from their data, each alert email and
 * its unsubscribe, and the platform's own record of looking at them (every admin view and block is logged).
 */
export default async function SeekerConsentPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const { admin, header: h } = await openSeeker(userId);
  const c = await seekerConsent(getConsoleDb(), admin, userId);

  return (
    <SeekerFrame
      h={h}
      tab="consent"
      actions={
        <>
          <SoonButton>Export Consent Receipt</SoonButton>
          <SoonButton danger>Process Erasure Request</SoonButton>
        </>
      }
    >
      <section className={os.split2}>
        <div className={os.cardCol}>
          <div className={os.cardHead}>
            <h2 className={os.title}>Channel &amp; Personalisation Consents</h2>
            <span className={os.pillGood}>Their own switches</span>
          </div>
          <div className={os.feed}>
            {c.switches.map((s) => (
              <div key={s.key} className={os.switchRow}>
                <div>
                  <p className={os.strong}>{s.name}</p>
                  <p className={os.feedSub}>
                    {s.changedAt ? <>Changed by them <Stamp at={s.changedAt} style="date" /></> : 'Never changed · the default'}
                  </p>
                </div>
                <span className={s.on ? os.pillGood : os.pillGrey}>{s.on ? 'Enabled' : 'Off'}</span>
              </div>
            ))}
            {c.alerts.map((a) => (
              <div key={a.id} className={os.switchRow}>
                <div>
                  <p className={os.strong}>Alert email: {a.name}</p>
                  <p className={os.feedSub}>
                    {a.unsubscribedAt ? (
                      <>Unsubscribed by them <Stamp at={a.unsubscribedAt} style="date" /></>
                    ) : (
                      <>Set up <Stamp at={a.createdAt} style="date" /> · {a.cadence}</>
                    )}
                  </p>
                </div>
                <span className={a.unsubscribedAt ? os.pillGrey : a.status === 'active' ? os.pillGood : os.pillWarn}>
                  {a.unsubscribedAt ? 'Opted Out' : a.status === 'active' ? 'Opted In' : a.status.charAt(0).toUpperCase() + a.status.slice(1)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className={os.cardCol}>
          <h2 className={os.title}>Privacy Governance &amp; Audit History</h2>
          <div className={os.quote}>
            <p className={os.strong} style={{ margin: 0 }}>OAIC / Australian Privacy Principles (APP)</p>
            <p className={os.muted} style={{ margin: '4px 0 0' }}>
              Their personal data reaches an agency only when they send that agency an enquiry. Every platform-team view of this record and every
              block or unblock is logged below.
            </p>
          </div>
          {c.governance.length === 0 ? (
            <p className={os.note}>Nothing logged yet.</p>
          ) : (
            <table className={`${os.table} ${os.tableBare}`} style={{ fontSize: 12 }}>
              <thead>
                <tr><th>Date</th><th>Event</th><th>By</th></tr>
              </thead>
              <tbody>
                {c.governance.slice(0, 12).map((g, i) => (
                  <tr key={i}>
                    <td className={os.mono}><Stamp at={g.at} style="dayTime" /></td>
                    <td>{g.event}</td>
                    <td className={os.muted}>{g.by ?? 'Platform admin'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </SeekerFrame>
  );
}
