import Link from 'next/link';
import { LocalTime } from '@repo/ui';
import { GUIDE_FREE_QUESTIONS } from '@repo/core/activity';
import { listSiteVisitors } from '@repo/core/platform';
import { UserTabs } from '@/components/admin/user-tabs';
import styles from '@/components/admin/admin.module.css';
import { getConsoleDb } from '@/lib/db';
import { recordPlatformView, requirePlatformAdmin } from '@/lib/require-platform-admin';

const PAGE = 50;
const HASH = /^[0-9a-f]{32}$/;

/** Visitors to the public site who are not signed in (ADR 0111), last seen first. `?ip=` shows one address's visitors. */
export default async function VisitorsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { admin } = await requirePlatformAdmin();
  await recordPlatformView(admin, 'visitors');
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const rawIp = one(sp.ip)?.trim() ?? '';
  const ip = HASH.test(rawIp) ? rawIp : '';
  const pageNo = Math.max(1, Number(one(sp.page)) || 1);
  const { rows, total } = await listSiteVisitors(getConsoleDb(), admin, { ...(ip ? { ipHash: ip } : {}), limit: PAGE, offset: (pageNo - 1) * PAGE });
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const href = (p: number) => `/users/visitors?${new URLSearchParams({ ...(ip ? { ip } : {}), page: String(p) })}`;

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <div className={styles.headText}>
          <h1 className={styles.title}>Users</h1>
          <p className={styles.sub}>
            {total} {total === 1 ? 'visitor' : 'visitors'} not signed in{ip ? ' from one address' : ''}, known by a browser cookie. Their IP is
            kept only scrambled, to group visitors on one connection. After {GUIDE_FREE_QUESTIONS} guide questions they are asked to sign up.
          </p>
        </div>
        {ip ? <Link className={styles.btn} href="/users/visitors">Show every visitor</Link> : null}
      </div>
      <UserTabs />
      <section className={styles.card}>
        {rows.length === 0 ? (
          <p className={styles.empty}>No visitors recorded yet.</p>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Visitor</th>
                  <th className={styles.num}>Searches</th>
                  <th className={styles.num}>Listings opened</th>
                  <th className={styles.num}>Guide questions</th>
                  <th className={styles.num}>Guide chats</th>
                  <th>Same address</th>
                  <th>First seen</th>
                  <th>Last seen</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((v) => (
                  <tr key={v.id}>
                    <td>
                      <Link className={styles.name} href={`/users/visitors/${v.id}`}>Visitor {v.id.slice(0, 8)}</Link>
                      {v.userId ? <div className={styles.muted}>Signed in as <Link href={`/users/${v.userId}`}>{v.userName ?? 'a user'}</Link></div> : null}
                    </td>
                    <td data-label="Searches" className={styles.num}>{v.searches}</td>
                    <td data-label="Listings opened" className={styles.num}>{v.views}</td>
                    <td data-label="Guide questions" className={styles.num}>
                      {v.guideQuestions}
                      {v.guideQuestions >= GUIDE_FREE_QUESTIONS ? <> <span className={styles.badgeWarn}>asked to sign up</span></> : null}
                    </td>
                    <td data-label="Guide chats" className={styles.num}>{v.chats}</td>
                    <td data-label="Same address">
                      {v.ipHash && v.ipGroup > 1 ? <Link href={`/users/visitors?ip=${v.ipHash}`}>{v.ipGroup} visitors</Link> : <span className={styles.muted}>—</span>}
                    </td>
                    <td data-label="First seen"><LocalTime iso={v.firstSeenAt.toISOString()} /></td>
                    <td data-label="Last seen"><LocalTime iso={v.lastSeenAt.toISOString()} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {pages > 1 ? (
        <div className={styles.filters}>
          {pageNo > 1 ? <Link className={styles.btn} href={href(pageNo - 1)}>← Previous</Link> : null}
          <span className={styles.muted}>Page {pageNo} of {pages}</span>
          {pageNo < pages ? <Link className={styles.btn} href={href(pageNo + 1)}>Next →</Link> : null}
        </div>
      ) : null}
    </div>
  );
}
