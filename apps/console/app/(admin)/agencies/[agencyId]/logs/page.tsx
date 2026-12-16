import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LocalTime } from '@repo/ui';
import { agencyLogs } from '@repo/core/platform';
import { ReplayButton } from '@/components/admin/controls';
import styles from '@/components/admin/admin.module.css';
import { getConsoleDb } from '@/lib/db';
import { recordPlatformView, requirePlatformView } from '@/lib/require-platform-admin';

/**
 * One agency's background work (ADR 0113): its own host, its jobs and its failed workflow events — to debug this
 * agency alone. Read-only but for Replay, which Failed work already offers and records.
 */
export default async function AgencyLogsPage({ params }: { params: Promise<{ agencyId: string }> }) {
  const { agencyId } = await params;
  const view = await requirePlatformView(agencyId);
  await recordPlatformView(view.actor, 'logs', agencyId);
  const logs = await agencyLogs(getConsoleDb(), view.admin, agencyId);
  if (!logs) notFound();

  const error = (e: string | null) => <span className={styles.muted}>{e ? (e.length > 160 ? `${e.slice(0, 160)}…` : e) : '—'}</span>;
  const { host } = logs;

  return (
    <>
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <h2 className={styles.h2}>Its own address</h2>
        </div>
        <p className={styles.sub}>
          {host.origin ? (
            <>
              <a href={host.origin} target="_blank" rel="noreferrer">{host.origin}</a>{' · '}
              {host.readyAt ? <>up since <LocalTime iso={host.readyAt.toISOString()} /></> : 'not up yet — members stay on agents./agency.'}
            </>
          ) : (
            <>Slug “{host.slug}”. Agency addresses are off on this server (AGENCY_HOST_BASE), or this slug cannot be one.</>
          )}
        </p>
        {host.job ? (
          <p className={styles.sub}>
            Setup job: {host.job.status}, try {host.job.attempts} of {host.job.maxAttempts}
            {host.job.lastError ? <> — {error(host.job.lastError)}</> : null}
            {host.job.status === 'dead' ? <> <ReplayButton kind="job" id={host.job.id} label="the address setup" /></> : null}
          </p>
        ) : null}
      </section>

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <h2 className={styles.h2}>Failed work</h2>
          <span className={styles.sub}>{logs.deadJobs.length + logs.failedEvents.length} waiting for a replay</span>
        </div>
        {logs.deadJobs.length + logs.failedEvents.length === 0 ? (
          <p className={styles.empty}>Nothing of this agency’s failed every retry.</p>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr><th>What</th><th className={styles.num}>Tries</th><th>Last error</th><th>Failed</th><th /></tr>
              </thead>
              <tbody>
                {logs.deadJobs.map((j) => (
                  <tr key={j.id}>
                    <td>Job: {j.kind}</td>
                    <td data-label="Tries" className={styles.num}>{j.attempts}</td>
                    <td data-label="Last error">{error(j.lastError)}</td>
                    <td data-label="Failed"><LocalTime iso={j.finishedAt.toISOString()} /></td>
                    <td><ReplayButton kind="job" id={j.id} label={`the ${j.kind} job`} /></td>
                  </tr>
                ))}
                {logs.failedEvents.map((e) => (
                  <tr key={e.id}>
                    <td>Workflow event: {e.kind}</td>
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

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <h2 className={styles.h2}>Recent background jobs</h2>
          <span className={styles.sub}>Newest {logs.recentJobs.length}</span>
        </div>
        {logs.recentJobs.length === 0 ? (
          <p className={styles.empty}>No background jobs yet.</p>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr><th>Job</th><th>State</th><th className={styles.num}>Tries</th><th>Last error</th><th>Queued</th></tr>
              </thead>
              <tbody>
                {logs.recentJobs.map((j) => (
                  <tr key={j.id}>
                    <td>{j.kind}</td>
                    <td data-label="State">{j.status}</td>
                    <td data-label="Tries" className={styles.num}>{j.attempts}/{j.maxAttempts}</td>
                    <td data-label="Last error">{error(j.lastError)}</td>
                    <td data-label="Queued"><LocalTime iso={j.createdAt.toISOString()} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className={styles.sub}>
        Every agency’s failures together: <Link href={`/failed-work?agency=${agencyId}`}>Failed work, this agency only</Link>.
      </p>
    </>
  );
}
