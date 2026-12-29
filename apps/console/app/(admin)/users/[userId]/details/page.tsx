import Link from 'next/link';
import { listAccountCustomerRecords, seekerConsent } from '@repo/core/platform';
import { UserControls } from '@/components/admin/controls';
import os from '@/components/admin/os.module.css';
import { Stamp } from '@/components/admin/os-time';
import { SeekerFrame } from '@/components/admin/seeker-frame';
import { openSeeker } from '@/lib/admin-seeker';
import { getConsoleDb } from '@/lib/db';

/** Personal Details (ADR 0146): what they gave at sign-up, their account and settings, the agencies that hold them, and Block. */
export default async function SeekerDetailsPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const { admin, header: h } = await openSeeker(userId);
  const db = getConsoleDb();
  const [consent, records] = await Promise.all([seekerConsent(db, admin, userId), listAccountCustomerRecords(db, admin, userId)]);
  const alerts = consent.alerts.filter((a) => a.status === 'active' && !a.unsubscribedAt);
  const NO = <span className={os.muted}>No data yet</span>;
  const sw = (key: string) => consent.switches.find((s) => s.key === key)?.on ?? false;

  return (
    <SeekerFrame h={h} tab="details" actions={<Link href={`/users/${h.id}/consent`} className={os.btn}>Privacy Request</Link>}>
      <div className={os.okBanner}>
        <span className={os.icon} aria-hidden>shield</span>
        <div>
          <p className={os.strong}>Data Minimisation Enforced (OAIC APP 3)</p>
          <p className={os.muted}>
            Only property-search-relevant contact and account details provided by the user are stored. Employment history, family information, and
            precise GPS location are intentionally not collected.
          </p>
        </div>
      </div>

      <div className={os.split2}>
        <section className={os.card}>
          <h2 className={os.title} style={{ marginBottom: 12 }}>User-Provided Identity &amp; Contact</h2>
          <dl className={os.dlLoose}>
            <div className={os.dlRowLoose}><dt>Full Name</dt><dd className={os.strong}>{h.name}</dd></div>
            <div className={os.dlRowLoose}><dt>Preferred Name</dt><dd>{NO}</dd></div>
            <div className={os.dlRowLoose}><dt>Email Address</dt><dd className={os.mono}>{h.email}</dd></div>
            <div className={os.dlRowLoose}><dt>Phone Number</dt><dd className={h.phone ? os.mono : undefined}>{h.phone ?? NO}</dd></div>
            <div className={os.dlRowLoose}>
              <dt>Email Verification</dt>
              <dd><span className={h.verifiedEmail ? os.pillGood : os.pillGrey}>{h.verifiedEmail ? 'Verified' : 'Not verified'}</span></dd>
            </div>
            <div className={os.dlRowLoose}>
              <dt>Phone Verification</dt>
              <dd>{NO}</dd>
            </div>
            <div className={os.dlRowLoose}><dt>User-Provided Suburb / Postcode</dt><dd>{NO}</dd></div>
          </dl>
        </section>

        <section className={os.card}>
          <h2 className={os.title} style={{ marginBottom: 12 }}>Account, Communication &amp; Privacy Settings</h2>
          <dl className={os.dlLoose}>
            <div className={os.dlRowLoose}><dt>Preferred Language</dt><dd>{NO}</dd></div>
            <div className={os.dlRowLoose}><dt>Preferred Communication Channel</dt><dd>{NO}</dd></div>
            <div className={os.dlRowLoose}><dt>Timezone</dt><dd>{NO}</dd></div>
            <div className={os.dlRowLoose}><dt>Registration Date</dt><dd className={os.mono}><Stamp at={h.createdAt} style="dayTime" /></dd></div>
            <div className={os.dlRowLoose}>
              <dt>Account Status</dt>
              <dd>
                <span className={h.blocked ? os.pillBad : os.pillGood}>{h.blocked ? `Blocked${h.blockedReason ? ` · ${h.blockedReason}` : ''}` : 'Active · Good Standing'}</span>
              </dd>
            </div>
            <div className={os.dlRowLoose}>
              <dt>Notification Preferences</dt>
              <dd>{alerts.length ? alerts.map((a) => `${a.name} (${a.cadence})`).join(' · ') : NO}</dd>
            </div>
            <div className={os.dlRowLoose}>
              <dt>Privacy Preferences</dt>
              <dd>
                <Link href={`/users/${h.id}/consent`} className={os.link}>
                  Personalisation {sw('personal_profile') ? 'On' : 'Off'} · SMS: No data yet
                </Link>
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <section className={os.cardFlush}>
        <div className={os.cardBarPanel}>
          <div>
            <h2 className={os.title}>Customer At</h2>
            <p className={os.note}>Agencies that hold this person as a customer: by their account, a lead from it, or the same email.</p>
          </div>
        </div>
        {records.length === 0 ? (
          <p className={os.empty}>No agency has them as a customer.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className={`${os.table} ${os.tableWide}`} style={{ fontSize: 12 }}>
              <thead><tr><th>Agency</th><th>Name</th><th>Phone</th><th>Address</th><th className={os.right}>Leads</th></tr></thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.contactId}>
                    <td><Link className={os.nameLink} href={`/agencies/${r.agencyId}/customers/${r.contactId}`}>{r.agencyName}</Link></td>
                    <td>{r.name}</td>
                    <td className={os.mono}>{r.phone ?? '—'}</td>
                    <td>{r.address ?? '—'}</td>
                    <td className={`${os.mono} ${os.right}`}>{r.leads}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <UserControls userId={h.id} name={h.name} blocked={h.blocked} reason={h.blockedReason} />
    </SeekerFrame>
  );
}
