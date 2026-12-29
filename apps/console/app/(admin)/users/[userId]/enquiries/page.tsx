import Link from 'next/link';
import { seekerEnquiries, type SeekerEnquiry } from '@repo/core/platform';
import os from '@/components/admin/os.module.css';
import { Stamp } from '@/components/admin/os-time';
import { SeekerFrame } from '@/components/admin/seeker-frame';
import { openSeeker } from '@/lib/admin-seeker';
import { getConsoleDb } from '@/lib/db';

const KIND: Record<string, string> = { enquiry: 'Enquiry', inspection: 'Inspection Request', appraisal: 'Appraisal Request', offer: 'Private Offer' };
const SOURCE: Record<string, string> = { website: 'Web Listing' };
const enqId = (id: string) => `ENQ-${id.replace(/-/g, '').slice(-6).toUpperCase()}`;
const mins = (m: number) => (m >= 60 * 24 ? `${Math.round(m / 1440)}d` : m >= 60 ? `${Math.round(m / 60)}h` : `${m} min`);

function State({ e }: { e: SeekerEnquiry }) {
  if (e.responseMinutes !== null) return <span className={os.pillGood}>Responded ({mins(e.responseMinutes)})</span>;
  if (e.status === 'closed') return <span className={os.pillGrey}>Closed</span>;
  if (e.status === 'new') return <span className={os.pillWarn}>Awaiting Reply</span>;
  return <span className={os.pillWarn}>{e.status.charAt(0).toUpperCase() + e.status.slice(1)}</span>;
}

/** Enquiries (ADR 0146): what they sent which agency, to which agent, and how fast the first reply went out. */
export default async function SeekerEnquiriesPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const { admin, header: h } = await openSeeker(userId);
  const rows = await seekerEnquiries(getConsoleDb(), admin, userId);
  const answered = rows.filter((r) => r.responseMinutes !== null);
  const avg = answered.length ? Math.round(answered.reduce((t, r) => t + r.responseMinutes!, 0) / answered.length) : null;

  return (
    <SeekerFrame
      h={h}
      tab="enquiries"
      actions={<span className={os.period} style={{ fontSize: 11 }}>Avg. agency response: {avg === null ? 'No data yet' : mins(avg)}</span>}
    >
      {rows.length === 0 ? (
        <section className={os.card}><p className={os.empty}>No data yet.</p></section>
      ) : (
        <section className={os.split2}>
          {rows.slice(0, 2).map((e) => (
            <div key={e.id} className={os.enqCard}>
              <div className={os.enqHead}>
                <div style={{ minWidth: 0 }}>
                  <div className={os.actions}>
                    <span className={`${os.mono} ${os.tileLabel}`}>{enqId(e.id)}</span>
                    <State e={e} />
                  </div>
                  <h2 className={os.enqTitle}>{e.address ?? 'A listing'}</h2>
                  <p className={os.note}>{e.agencyName}{e.agentName ? ` · Agent: ${e.agentName}` : ''}</p>
                </div>
                <span className={os.tagBlue}>{KIND[e.kind] ?? e.kind}</span>
              </div>
              <div className={os.quote}>{e.message ? `“${e.message}”` : <span className={os.muted}>No data yet</span>}</div>
              <div className={os.enqFoot}>
                <span>Submitted: <Stamp at={e.at} style="dayTime" /> · Source: {SOURCE[e.source] ?? e.source}</span>
                <Link href={`/agencies/${e.agencyId}/leads`} className={os.rowLinkMuted}>CRM Sync: Lead #LD-{e.id.replace(/-/g, '').slice(-4).toUpperCase()}</Link>
              </div>
            </div>
          ))}
        </section>
      )}

      <section className={os.cardFlush} style={{ fontSize: 12, lineHeight: '17px' }}>
        <div className={os.cardBarPanel}>
          <h2 className={os.title}>Enquiry History &amp; Agency Routing</h2>
        </div>
        {rows.length === 0 ? (
          <p className={os.empty}>No data yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className={`${os.table} ${os.tableWide}`} style={{ minWidth: 920 }}>
              <thead>
                <tr><th>Enquiry ID</th><th>Listing</th><th>Agency &amp; Agent</th><th>Type</th><th>Timestamp</th><th>Response</th><th>Status</th></tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td className={os.mono}>{enqId(e.id)}</td>
                    <td className={os.strong}>{e.address ?? 'A listing'}</td>
                    <td>
                      <Link href={`/agencies/${e.agencyId}`} className={os.rowLink} style={{ marginRight: 0 }}>{e.agencyName}</Link>
                      {e.agentName ? ` · ${e.agentName}` : ''}
                    </td>
                    <td>{KIND[e.kind] ?? e.kind}</td>
                    <td className={os.mono}><Stamp at={e.at} style="dayTime" /></td>
                    <td className={os.mono}>{e.responseMinutes === null ? 'No data yet' : mins(e.responseMinutes)}</td>
                    <td><State e={e} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </SeekerFrame>
  );
}
