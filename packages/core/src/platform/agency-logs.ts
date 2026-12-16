import { and, desc, eq } from 'drizzle-orm';
import { agency, job, type DbOrTx } from '@repo/db';
import { agencyOrigin } from '@repo/auth/agency-host';
import { AGENCY_HOST_JOB_KIND } from '../agency/host';
import { can, type Actor } from '../permissions';
import { PlatformError } from './admin';
import { listDeadJobs, listFailedWorkflowEvents, type DeadJob, type FailedWorkflowEvent } from './manage';

const UUID = /^[0-9a-f-]{36}$/i;

export type AgencyJobLine = { id: string; kind: string; status: string; attempts: number; maxAttempts: number; lastError: string | null; runAt: Date; finishedAt: Date | null; createdAt: Date };

export type AgencyLogs = {
  /** ADR 0113: the agency's own host — its address, whether it is up, and the job bringing it up. */
  host: { slug: string; origin: string | null; readyAt: Date | null; job: AgencyJobLine | null };
  /** This agency's newest background jobs, any state: what ran, what waits, what keeps failing. */
  recentJobs: AgencyJobLine[];
  deadJobs: DeadJob[];
  failedEvents: FailedWorkflowEvent[];
};

const JOB_LINE = {
  id: job.id, kind: job.kind, status: job.status, attempts: job.attempts, maxAttempts: job.maxAttempts,
  lastError: job.lastError, runAt: job.runAt, finishedAt: job.finishedAt, createdAt: job.createdAt,
};

/**
 * One agency's background work for the platform admin (ADR 0113: debug one agency without the others in the way).
 * Read-only, `platform:read` (the admin, never a view actor). Messages only — a job's payload is never shown.
 * Four statements in parallel, each on an index: agency by id, job_agency_idx (twice), and the dead-letter lists.
 */
export async function agencyLogs(db: DbOrTx, admin: Actor, agencyId: string, limit = 50): Promise<AgencyLogs | null> {
  if (!can(admin, 'platform:read', { type: 'platform' })) throw new PlatformError('forbidden', 'Only a platform admin may see this');
  if (!UUID.test(agencyId)) return null;
  const [[ag], recentJobs, [hostJob], deadJobs, failedEvents] = await Promise.all([
    db.select({ slug: agency.slug, readyAt: agency.hostReadyAt }).from(agency).where(eq(agency.id, agencyId)).limit(1),
    db.select(JOB_LINE).from(job).where(eq(job.agencyId, agencyId)).orderBy(desc(job.createdAt)).limit(Math.min(Math.max(limit, 1), 200)),
    db.select(JOB_LINE).from(job).where(and(eq(job.agencyId, agencyId), eq(job.kind, AGENCY_HOST_JOB_KIND))).orderBy(desc(job.createdAt)).limit(1),
    listDeadJobs(db, admin, 100, agencyId),
    listFailedWorkflowEvents(db, admin, 100, agencyId),
  ]);
  if (!ag) return null;
  return {
    host: { slug: ag.slug, origin: agencyOrigin(ag.slug), readyAt: ag.readyAt, job: (hostJob as AgencyJobLine | undefined) ?? null },
    recentJobs: recentJobs as AgencyJobLine[],
    deadJobs,
    failedEvents,
  };
}
