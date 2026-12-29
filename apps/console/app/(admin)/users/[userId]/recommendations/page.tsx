import { pct, seekerRecommendations, type SeekerRecommendation } from '@repo/core/platform';
import os from '@/components/admin/os.module.css';
import { Stamp } from '@/components/admin/os-time';
import { SeekerFrame, SoonButton } from '@/components/admin/seeker-frame';
import { openSeeker } from '@/lib/admin-seeker';
import { getConsoleDb } from '@/lib/db';

const STATE: Record<SeekerRecommendation['state'], { label: string; cls: string }> = {
  enquired: { label: 'Enquired', cls: os.pillGood! },
  saved: { label: 'Saved', cls: os.pillGood! },
  viewed: { label: 'Clicked · Viewed', cls: os.pillBlue! },
  sent: { label: 'Sent · Not opened', cls: os.pillGrey! },
};

/**
 * Recommendations (ADR 0146): the listings their saved-search alerts sent them, and what they did with each. The
 * alerts are the platform's recommendations to a seeker; there is no separate scoring, so none is drawn.
 */
export default async function SeekerRecommendationsPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const { admin, header: h } = await openSeeker(userId);
  const r = await seekerRecommendations(getConsoleDb(), admin, userId);
  const acted = r.listings.filter((l) => l.state !== 'sent').length;
  const rate = pct(acted, r.listings.length);

  return (
    <SeekerFrame
      h={h}
      tab="recommendations"
      actions={
        <>
          <SoonButton>Refresh Matches</SoonButton>
          <SoonButton primary>Send Weekly Digest</SoonButton>
        </>
      }
    >
      <section className={os.aiRow}>
        <span className={os.icon} style={{ marginTop: 2 }} aria-hidden>auto_awesome</span>
        <div>
          <p className={os.strong}>Recommendation Engine · Saved-Search Alerts</p>
          <p style={{ marginTop: 2 }}>
            {r.listings.length === 0
              ? 'Their alerts have not sent any listing yet.'
              : `${r.listings.length} ${r.listings.length === 1 ? 'listing has' : 'listings have'} been sent by their alerts; ${r.emailed30d} alert ${r.emailed30d === 1 ? 'email' : 'emails'} went out in the last 30 days and ${r.opened30d} ${r.opened30d === 1 ? 'was' : 'were'} opened. Click-through on sent listings: ${rate ?? 0}%.`}
          </p>
        </div>
      </section>

      <section className={os.tableWrap}>
        {r.listings.length === 0 ? (
          <p className={os.empty}>No recommendations sent.</p>
        ) : (
          <table className={`${os.table} ${os.tableWide} ${os.tableTall}`} style={{ minWidth: 980 }}>
            <thead>
              <tr><th>Matched Listing</th><th>Price Guide</th><th>Alert</th><th>Times Sent</th><th>First Sent</th><th>User State</th></tr>
            </thead>
            <tbody>
              {r.listings.map((l) => (
                <tr key={l.listingId}>
                  <td className={os.strong}>
                    {l.address ?? 'A listing'}
                    {l.specs ? <div className={os.feedSub} style={{ fontWeight: 400 }}>{l.specs}</div> : null}
                  </td>
                  <td className={os.mono}>{l.priceDisplay ?? '—'}</td>
                  <td>{l.alertName}</td>
                  <td><span className={l.timesSent > 1 ? os.pillBlue : os.pillGrey}>{l.timesSent}×</span></td>
                  <td className={os.mono}><Stamp at={l.firstSentAt} style="dayTime" /></td>
                  <td><span className={STATE[l.state].cls}>{STATE[l.state].label}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </SeekerFrame>
  );
}
