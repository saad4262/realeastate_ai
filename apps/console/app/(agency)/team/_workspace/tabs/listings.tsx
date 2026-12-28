import Link from 'next/link';
import { loadMemberListings } from '@repo/core/team-workspace';
import type { Actor } from '@repo/core/permissions';
import w from '@/components/team/workspace.module.css';
import { getConsoleDb } from '../../../../../lib/db';
import { Card, money, Stat, StatusPill } from './ui';

export async function ListingsTab({ actor, userId }: { actor: Actor; userId: string }) {
  const d = await loadMemberListings(getConsoleDb(), actor, userId);
  return (
    <>
      <section className={w.stats}>
        <Stat icon="campaign" label="Active Campaigns" value={d.active} />
        <Stat icon="handshake" tone="warn" label="Under Offer" value={d.underOffer} />
        <Stat icon="sell" tone="ok" label="Sold (Last 90d)" value={d.soldLast90} />
        <Stat
          icon="account_balance"
          tone="muted"
          label="Total Portfolio Value"
          value={money(d.portfolioValue)}
          note="Top of each live price guide"
        />
      </section>
      <Card title="Assigned Listings" sub="Every listing they are named on, live ones first." flush>
        {d.rows.length ? (
          <div className={w.tableWrap}>
            <table className={w.table}>
              <thead>
                <tr>
                  <th>Property</th>
                  <th>Listing ID</th>
                  <th>Role</th>
                  <th>Price Guide</th>
                  <th>Status</th>
                  <th>Enquiries</th>
                  <th>Inspections</th>
                  <th>Offers</th>
                  <th className={w.right}>Workspace</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((l) => (
                  <tr key={l.listingId}>
                    <td>{l.address}</td>
                    <td className={`${w.mono} ${w.nowrap}`}>{l.number ?? '—'}</td>
                    <td className={w.nowrap}>
                      {l.role}
                      {l.coAgents.length ? (
                        <span className={w.muted} style={{ display: 'block' }}>
                          with {l.coAgents.join(', ')}
                        </span>
                      ) : null}
                    </td>
                    <td className={w.nowrap}>
                      {l.status === 'sold' && l.soldPrice
                        ? `Sold · ${money(l.soldPrice)}`
                        : (l.priceDisplay ?? '—')}
                    </td>
                    <td className={w.nowrap}>
                      <StatusPill status={l.status} />
                    </td>
                    <td>{l.enquiries}</td>
                    <td>{l.inspections}</td>
                    <td>{l.offers}</td>
                    <td className={w.right}>
                      <Link href={`/live-listings/${l.listingId}/edit?tab=overview`} className={w.link}>
                        Open →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={w.empty}>They are not named on any listing yet.</p>
        )}
      </Card>
    </>
  );
}
