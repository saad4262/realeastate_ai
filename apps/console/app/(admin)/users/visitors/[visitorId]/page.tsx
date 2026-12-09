import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LocalTime } from '@repo/ui';
import { GUIDE_FREE_QUESTIONS, searchWords } from '@repo/core/activity';
import { getSiteVisitor, PlatformError } from '@repo/core/platform';
import { BarList, Stat } from '@/components/admin/tables';
import styles from '@/components/admin/admin.module.css';
import { getConsoleDb } from '@/lib/db';
import { recordPlatformView, requirePlatformAdmin } from '@/lib/require-platform-admin';

const CHANNEL: Record<string, string> = { sale: 'buy', rent: 'rent', sold: 'sold', leased: 'leased' };

/**
 * One visitor who is not signed in (ADR 0111): where they look and what they opened. Their guide chats are counted
 * here, never shown (ADR 0112): once they sign up, a chat is the user's, on the user's page.
 */
export default async function VisitorPage({ params }: { params: Promise<{ visitorId: string }> }) {
  const { visitorId } = await params;
  const { admin } = await requirePlatformAdmin();
  await recordPlatformView(admin, 'visitor', visitorId);
  let v;
  try {
    v = await getSiteVisitor(getConsoleDb(), admin, visitorId);
  } catch (err) {
    if (err instanceof PlatformError && err.code === 'not_found') notFound();
    throw err;
  }
  const name = `Visitor ${v.id.slice(0, 8)}`;

  return (
    <div className={styles.wrap}>
      <div className={styles.crumbs}>
        <Link href="/users/visitors">Not signed in</Link> <span aria-hidden>/</span> <span>{name}</span>
      </div>
      <div className={styles.headText}>
        <h1 className={styles.title}>{name}</h1>
        <p className={styles.sub}>
          First seen <LocalTime iso={v.firstSeenAt.toISOString()} /> · last seen <LocalTime iso={v.lastSeenAt.toISOString()} />
          {v.ipHash && v.ipGroup > 1 ? <> · <Link href={`/users/visitors?ip=${v.ipHash}`}>{v.ipGroup} visitors on the same address</Link></> : null}
          {v.userId ? <> · signed in on this browser as <Link href={`/users/${v.userId}`}>{v.userName ?? 'a user'}</Link></> : null}
                </p>
        {v.firstTouch ? (
          <p className={styles.sub}>
            {/* ADR 0114: the ad that first brought this browser, as its own words. */}
            First came from an ad: {[v.firstTouch.source, v.firstTouch.medium, v.firstTouch.campaign].filter(Boolean).join(' · ') || 'unnamed'}
            {v.firstTouch.clickId ? ` (${v.firstTouch.clickId === 'gclid' ? 'Google' : 'Meta'} click)` : ''}
            {v.firstTouch.landing ? <> · landed on {v.firstTouch.landing}</> : null}
          </p>
        ) : null}
      </div>

      <div className={styles.stats}>
        <Stat label="Searches" value={v.searches} />
        <Stat label="Listings opened" value={v.views} />
        <Stat label={`Guide questions (of ${GUIDE_FREE_QUESTIONS} free)`} value={v.guideQuestions} />
        <Stat label="Guide chats" value={v.chats} />
        <Stat label="Searches by the guide" value={v.guideSearches} />
      </div>

      <section className={styles.card}>
        <div className={styles.cardBody}>
          <h2 className={styles.h2}>Where they look</h2>
          <p className={styles.sub}>Suburbs, by searches and listings opened.</p>
        </div>
        <BarList
          empty="No searches recorded."
          rows={v.topSuburbs.map((r) => ({
            key: `${r.suburb}-${r.state}`,
            label: `${r.suburb}${r.state ? `, ${r.state}` : ''}`,
            title: r.suburb,
            value: r.searches + r.views,
            detail: `${r.searches} searches · ${r.views} views`,
          }))}
        />
      </section>

      <section className={styles.card}>
        <div className={styles.cardBody}>
          <h2 className={styles.h2}>Recent activity</h2>
          <p className={styles.sub}>Searches and listings opened, newest first. A visitor’s older searches may show no filters: those were not kept at the time.</p>
        </div>
        {v.activity.length === 0 ? (
          <p className={styles.empty}>Nothing recorded yet.</p>
        ) : (
          <table className={styles.table}>
            <tbody>
              {v.activity.map((a, i) => (
                <tr key={`${a.at.toISOString()}-${i}`}>
                  <td><LocalTime iso={a.at.toISOString()} /></td>
                  <td data-label="What">
                    {a.kind === 'search' ? (
                      <>
                        Searched {a.channel ? `to ${CHANNEL[a.channel] ?? a.channel} ` : ''}in <strong>{a.suburb ?? 'anywhere'}</strong>
                        {searchWords(a.query) ? <div className={styles.muted}>{searchWords(a.query)}</div> : null}
                      </>
                    ) : a.kind === 'suburb_view' ? (
                      <>Looked at the <strong>{a.suburb ?? 'a suburb'}</strong> market</>
                    ) : (
                      <>
                        {a.kind === 'property_view' ? 'Looked up the address' : 'Opened'} <strong>{a.address ?? 'a listing'}</strong>
                        {a.agencyName ? <div className={styles.muted}>{a.agencyName}</div> : null}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
