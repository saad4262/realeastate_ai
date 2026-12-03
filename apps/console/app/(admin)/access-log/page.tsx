import Link from 'next/link';
import { LocalTime } from '@repo/ui';
import { listPlatformViewLog, type PlatformViewRow } from '@repo/core/platform';
import styles from '@/components/admin/admin.module.css';
import { getConsoleDb } from '@/lib/db';
import { recordPlatformView, requirePlatformAdmin } from '@/lib/require-platform-admin';

const PAGE = 50;
const UUID = /^[0-9a-f-]{36}$/i;

/** Where the page pointed, when the log row names one thing. */
function target(r: PlatformViewRow) {
  if (r.area === 'visitor' && r.refId) return <Link href={`/users/visitors/${r.refId}`}>Visitor {r.refId.slice(0, 8)}</Link>;
  if (r.subjectUserId && !r.agencyId) return <Link href={`/users/${r.subjectUserId}`}>{r.subjectName ?? 'A user'}</Link>;
  if (r.subjectName) return <span>{r.subjectName}</span>;
  return null;
}

/** Every page a platform admin opened (ADR 0049: each read is logged), newest first. `?admin=` shows one admin's. */
export default async function AccessLogPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { admin } = await requirePlatformAdmin();
  await recordPlatformView(admin, 'access-log');
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const rawAdmin = one(sp.admin)?.trim() ?? '';
  const who = UUID.test(rawAdmin) ? rawAdmin : '';
  const pageNo = Math.max(1, Number(one(sp.page)) || 1);
  const { rows, total } = await listPlatformViewLog(getConsoleDb(), admin, { ...(who ? { adminUserId: who } : {}), limit: PAGE, offset: (pageNo - 1) * PAGE });
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const href = (p: number) => `/access-log?${new URLSearchParams({ ...(who ? { admin: who } : {}), page: String(p) })}`;

  return (
    <div className={styles.wrap}>
      <div className={styles.head}>
        <div className={styles.headText}>
          <h1 className={styles.title}>Access log</h1>
          <p className={styles.sub}>
            {total.toLocaleString('en-AU')} {total === 1 ? 'page' : 'pages'} opened by platform admins{who ? ' — one admin' : ''}. Every
            page of this console is recorded here before it shows anything; an agency sees its own part on its profile.
          </p>
        </div>
        {who ? <Link className={styles.btn} href="/access-log">Every admin</Link> : null}
      </div>
      <section className={styles.card}>
        {rows.length === 0 ? (
          <p className={styles.empty}>Nothing recorded yet.</p>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Admin</th>
                  <th>Page</th>
                  <th>Agency</th>
                  <th>About</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.at.toISOString()}-${i}`}>
                    <td><LocalTime iso={r.at.toISOString()} /></td>
                    <td data-label="Admin"><Link href={`/access-log?admin=${r.adminUserId}`}>{r.adminName}</Link></td>
                    <td data-label="Page">{r.area}</td>
                    <td data-label="Agency">{r.agencyId ? <Link href={`/agencies/${r.agencyId}`}>{r.agencyName ?? 'An agency'}</Link> : <span className={styles.muted}>—</span>}</td>
                    <td data-label="About">{target(r) ?? <span className={styles.muted}>—</span>}</td>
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
