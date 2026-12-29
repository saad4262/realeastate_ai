import type { ReactNode } from 'react';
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
  const profile = c.switches.find((s) => s.key === 'personal_profile');
  const live = c.alerts.filter((a) => a.status === 'active' && !a.unsubscribedAt);
  const left = c.alerts.find((a) => a.unsubscribedAt);
  const first = c.alerts.at(-1);
  // The design's five channels. Email is their alert emails; the site keeps no push, SMS or cookie consent.
  const channels: { name: string; sub: ReactNode; state: string | null; cls: string }[] = [
    {
      name: 'Email Property Alerts & Weekly Digest',
      sub: live.length && first ? <>Opted in <Stamp at={first.createdAt} style="date" /></> : left?.unsubscribedAt ? <>Unsubscribed by them <Stamp at={left.unsubscribedAt} style="date" /></> : 'No data yet',
      state: live.length ? 'Opted In' : left ? 'Opted Out' : null,
      cls: live.length ? os.pillGood! : os.pillGrey!,
    },
    {
      name: 'Personalised AI Property Recommendations',
      sub: profile?.changedAt ? <>Uses stated preferences &amp; saved searches · changed <Stamp at={profile.changedAt} style="date" /></> : 'Uses stated preferences & saved searches',
      state: profile ? (profile.on ? 'Enabled' : 'Off') : null,
      cls: profile?.on ? os.pillGood! : os.pillGrey!,
    },
    { name: 'Push Notifications (Open Home Reminders)', sub: 'No data yet', state: null, cls: os.pillGrey! },
    { name: 'SMS Marketing & Auction Updates', sub: 'No data yet', state: null, cls: os.pillGrey! },
    { name: 'Analytics & Essential Cookies', sub: 'No data yet', state: null, cls: os.pillGrey! },
  ];
  const firstName = h.name.split(/\s+/)[0] ?? h.name;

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
            <span className={os.pillGrey}>Policy: No data yet</span>
          </div>
          <div className={os.feed}>
            {channels.map((ch) => (
              <div key={ch.name} className={os.switchRow}>
                <div>
                  <p className={os.strong}>{ch.name}</p>
                  <p className={os.feedSub}>{ch.sub}</p>
                </div>
                <span className={ch.state ? ch.cls : os.pillGrey}>{ch.state ?? 'No data yet'}</span>
              </div>
            ))}
            {/* Their other switches and each alert email: real records the design has no row for. */}
            {c.switches.filter((s) => s.key !== 'personal_profile').map((s) => (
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
            <p className={os.strong} style={{ margin: 0 }}>OAIC / Australian Privacy Principles (APP) Compliance</p>
            <p className={os.muted} style={{ margin: '4px 0 0' }}>
              All personal data is isolated from third-party agencies unless {firstName} submits an explicit property enquiry. No bulk export to
              external brokers.
            </p>
          </div>
          {c.governance.length === 0 ? (
            <p className={os.note}>No data yet.</p>
          ) : (
            <table className={`${os.table} ${os.tableBare}`} style={{ fontSize: 12 }}>
              <thead>
                <tr><th>Date</th><th>Event</th><th>Channel</th></tr>
              </thead>
              <tbody>
                {c.governance.slice(0, 12).map((g, i) => (
                  <tr key={i}>
                    <td className={os.mono}><Stamp at={g.at} style="dayTime" /></td>
                    <td>{g.event}</td>
                    <td className={os.muted}>Admin console · {g.by ?? 'Platform admin'}</td>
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
