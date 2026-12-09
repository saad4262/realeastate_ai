import Link from 'next/link';
import { LocalTime } from '@repo/ui';
import { listDeadJobs, listFailedWorkflowEvents } from '@repo/core/platform';
import { ReplayButton } from '@/components/admin/controls';
import styles from '@/components/admin/admin.module.css';
import { getConsoleDb } from '@/lib/db';
import { recordPlatformView, requirePlatformAdmin } from '@/lib/require-platform-admin';

/** Background work that failed every attempt (PLATFORM-PLAN 3.1): what it was, why, and a replay once the cause is fixed. */
export default async function FailedWorkPage({ searchParams }: { searchParams: Promise<{ agency?: string }> }) {
  const { admin } = await requirePlatformAdmin();
  // ADR 0113: `?agency=` narrows to one agency (its Logs tab links here); core ignores anything that is not a uuid.
  const raw = (await searchParams).agency?.trim() ?? '';
  const agencyId = /^[0-9a-f-]{36}$/i.test(raw) ? raw : null;
  await recordPlatformView(admin, 'failed-work', agencyId);
  const db = getConsoleDb();
  const [jobs, events] = await Promise.all([listDeadJobs(db, admin, 100, agencyId), listFailedWorkflowEvents(db, admin, 100, agencyId)]);
  const agencyCell = (id: string | null, name: string | null) =>
    id ? <Link href={`/agencies/${id}`}>{name ?? 'An agency'}</Link> : <span className={styles.muted}>Platform</span>;
  const error = (e: string | null) => <span className={styles.muted}>{e ? (e.length > 160 ? `${e.slice(0, 160)}…` : e) : '—'}</span>;

  return (
    <div className={styles.wrap}>
      <div className={styles.headText}>
        <h1 className={styles.title}>Failed work{agencyId ? <> · one agency (<Link href="/failed-work">all</Link>)</> : null}</h1>
        <p className={styles.sub}>
          Jobs and workflow events that failed every retry. Nothing here runs again on its own: fix the cause, then replay. A replay is
          recorded on the agency’s page.
        </p>
      </div>

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <h2 className={styles.h2}>Jobs</h2>
          <span className={styles.sub}>{jobs.length === 100 ? 'The newest 100' : `${jobs.length} failed`}</span>
        </div>
        {jobs.length === 0 ? (
          <p className={styles.empty}>No failed jobs.</p>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Agency</th>
                  <th className={styles.num}>Tries</th>
                  <th>Last error</th>
                  <th>Failed</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td>{j.kind}</td>
                    <td data-label="Agency">{agencyCell(j.agencyId, j.agencyName)}</td>
                    <td data-label="Tries" className={styles.num}>{j.attempts}</td>
                    <td data-label="Last error">{error(j.lastError)}</td>
                    <td data-label="Failed"><LocalTime iso={j.finishedAt.toISOString()} /></td>
                    <td><ReplayButton kind="job" id={j.id} label={`the ${j.kind} job`} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <h2 className={styles.h2}>Workflow events</h2>
          <span className={styles.sub}>{events.length === 100 ? 'The newest 100' : `${events.length} failed`}</span>
        </div>
        {events.length === 0 ? (
          <p className={styles.empty}>No failed workflow events.</p>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Agency</th>
                  <th className={styles.num}>Tries</th>
                  <th>Last error</th>
                  <th>Failed</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id}>
                    <td>{e.kind}</td>
                    <td data-label="Agency">{agencyCell(e.agencyId, e.agencyName)}</td>
                    <td data-label="Tries" className={styles.num}>{e.attempts}</td>
                    <td data-label="Last error">{error(e.lastError)}</td>
                    <td data-label="Failed"><LocalTime iso={e.failedAt.toISOString()} /></td>
                    <td><ReplayButton kind="event" id={e.id} label={`the ${e.kind} event`} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
