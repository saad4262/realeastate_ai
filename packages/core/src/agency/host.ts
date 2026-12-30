import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { agency, platformAction, type Db, type DbOrTx } from '@repo/db';
import { agencyHostBase, agencyOrigin, isAllowedAgencySlug, RESERVED_AGENCY_SLUGS, type AgencyHostBase } from '@repo/auth/agency-host';
import { enqueueJob, type JobHandler } from '../jobs';
import { queueAgencyEmail } from '../platform/emails';

/**
 * An agency's own host, brought up after it is registered (ADR 0113): `agency.host` jobs on the urgent lane.
 *
 * The job (1) makes sure the hosting serves `{slug}.<root>` — a call to Vercel's API, or nothing when a wildcard
 * domain already covers every host (`AGENCY_HOST_PROVISIONER=none`) — and then (2) asks the new host's own
 * `/api/health` over its own address. Only an answer from there sets `agency.host_ready_at`, and only then is anybody
 * sent to it: a domain Vercel accepted but has no certificate for yet would show a browser error, not a page.
 *
 * Idempotent: Vercel's "already on this project" is success, and a second run after `host_ready_at` is a no-op.
 * Retried with the queue's backoff; dead after the last attempt, where Failed work shows it and can replay it.
 */
export const AGENCY_HOST_JOB_KIND = 'agency.host';
/** About 3 hours with the queue's backoff (1, 5, 15, 60 minutes): a certificate normally takes a minute. */
const HOST_JOB_ATTEMPTS = 8;
const HTTP_TIMEOUT_MS = 8_000;

export type HostFetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Puts a hostname on the hosting. Throws when it cannot (the job retries). */
export type HostProvisioner = { readonly name: string; ensure(hostname: string): Promise<void> };

export class HostProvisionError extends Error {}

/** A wildcard domain already serves every `{slug}.<root>`: nothing to add. */
export const wildcardProvisioner: HostProvisioner = { name: 'none', ensure: async () => {} };

/**
 * Vercel REST API (read 2026-12-10): `POST /v10/projects/{id}/domains` adds it; 409 when it is already on this
 * project OR on another one, so a 409 is followed by `GET /v9/projects/{id}/domains/{name}` — 200 means ours.
 * `verified: false` gets one `POST /v9/projects/{id}/domains/{name}/verify`; still unverified is a retry.
 */
export function vercelProvisioner(opts: { token: string; projectId: string; teamId?: string | null; fetch?: HostFetch }): HostProvisioner {
  const doFetch: HostFetch = opts.fetch ?? ((url, init) => fetch(url, init));
  const team = opts.teamId ? `?teamId=${encodeURIComponent(opts.teamId)}` : '';
  const project = encodeURIComponent(opts.projectId);
  const call = (method: string, path: string, body?: unknown) =>
    doFetch(`https://api.vercel.com${path}${team}`, {
      method,
      headers: { authorization: `Bearer ${opts.token}`, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
  const verified = async (res: Response) => ((await res.json().catch(() => null)) as { verified?: boolean } | null)?.verified === true;

  return {
    name: 'vercel',
    async ensure(hostname) {
      const domain = encodeURIComponent(hostname);
      let res = await call('POST', `/v10/projects/${project}/domains`, { name: hostname });
      if (res.status === 409) {
        res = await call('GET', `/v9/projects/${project}/domains/${domain}`);
        if (res.status === 404) throw new HostProvisionError(`${hostname} is on another Vercel project`);
      }
      if (!res.ok) throw new HostProvisionError(`Vercel answered ${res.status} for ${hostname}`);
      if (await verified(res)) return;
      const check = await call('POST', `/v9/projects/${project}/domains/${domain}/verify`);
      if (!check.ok || !(await verified(check))) throw new HostProvisionError(`${hostname} is not verified on Vercel yet`);
    },
  };
}

/** `AGENCY_HOST_PROVISIONER`: `vercel` (needs VERCEL_TOKEN and VERCEL_CONSOLE_PROJECT_ID) or `none` (a wildcard domain). */
export function hostProvisionerFromEnv(env: NodeJS.ProcessEnv = process.env, doFetch?: HostFetch): HostProvisioner {
  const kind = env.AGENCY_HOST_PROVISIONER?.trim() || 'none';
  if (kind === 'none') return wildcardProvisioner;
  if (kind !== 'vercel') throw new HostProvisionError(`AGENCY_HOST_PROVISIONER=${kind} is not known (vercel or none)`);
  const token = env.VERCEL_TOKEN?.trim();
  const projectId = env.VERCEL_CONSOLE_PROJECT_ID?.trim();
  if (!token || !projectId) throw new HostProvisionError('AGENCY_HOST_PROVISIONER=vercel needs VERCEL_TOKEN and VERCEL_CONSOLE_PROJECT_ID');
  return vercelProvisioner({ token, projectId, teamId: env.VERCEL_TEAM_ID?.trim() || null, ...(doFetch ? { fetch: doFetch } : {}) });
}

/** Queue the host of one agency (inside approveAgency's transaction, ADR 0148). A no-op while the feature is off. */
export async function enqueueAgencyHost(db: DbOrTx, a: { id: string; slug: string }, base: AgencyHostBase | null = agencyHostBase()): Promise<void> {
  if (!base || !isAllowedAgencySlug(a.slug)) return;
  await enqueueJob(db, { kind: AGENCY_HOST_JOB_KIND, lane: 'urgent', agencyId: a.id, dedupeKey: `${a.id}:${a.slug}`, maxAttempts: HOST_JOB_ATTEMPTS });
}

/**
 * The backfill and the safety net, one statement: every APPROVED agency (ADR 0148) without a ready host and without a
 * job for its current slug gets one. Agencies from before the feature, and any approval whose enqueue was missed.
 * A dead job keeps its dedupe key, so a failure is not retried behind the admin's back: replay it from Failed work.
 */
export async function enqueueMissingAgencyHosts(db: DbOrTx, base: AgencyHostBase | null = agencyHostBase()): Promise<number> {
  if (!base) return 0;
  const rows = await db.execute<{ id: string }>(sql`
    insert into job (kind, lane, agency_id, payload, dedupe_key, max_attempts)
    select ${AGENCY_HOST_JOB_KIND}, 'urgent', a.id, '{}'::jsonb, a.id::text || ':' || a.slug, ${HOST_JOB_ATTEMPTS}
    from agency a
    where a.host_ready_at is null and a.status <> 'suspended' and a.approved_at is not null
      and a.slug ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' and a.slug not like '%--%'
      and a.slug not in (${sql.join([...RESERVED_AGENCY_SLUGS].map((r) => sql`${r}`), sql`, `)})
    on conflict (kind, dedupe_key) where dedupe_key is not null do nothing
    returning id`);
  return rows.length;
}

/** ADR 0148: the email an approved agency gets when its own address answers. */
export function addressReadyEmail(name: string, origin: string): { subject: string; body: string } {
  return {
    subject: `${name} is approved — your agency's address is ready`,
    body: `Good news: ${name} has been verified and approved by the platform team.\n\nYour agency's own address is ready:\n${origin}/login\n\nSign in there with the email and password you registered with. Your team signs in at the same address.`,
  };
}

export type AgencyHostDeps = { provisioner?: HostProvisioner; fetch?: HostFetch; base?: AgencyHostBase | null; now?: () => Date };

/** The `agency.host` job. Throws to retry: no base configured, the hosting refused, or the host does not answer yet. */
export function agencyHostHandler(deps: AgencyHostDeps = {}): JobHandler {
  return async (db: Db, j) => {
    if (!j.agencyId) throw new HostProvisionError('agency.host job without an agency');
    const base = deps.base === undefined ? agencyHostBase() : deps.base;
    if (!base) throw new HostProvisionError('AGENCY_HOST_BASE is not set');
    const [row] = await db.select({ slug: agency.slug, readyAt: agency.hostReadyAt }).from(agency).where(eq(agency.id, j.agencyId)).limit(1);
    if (!row || row.readyAt) return; // gone (closed), or already up
    const origin = agencyOrigin(row.slug, base);
    if (!origin) throw new HostProvisionError(`slug "${row.slug}" cannot be a host`);

    await (deps.provisioner ?? hostProvisionerFromEnv()).ensure(new URL(origin).hostname);

    const doFetch: HostFetch = deps.fetch ?? ((url, init) => fetch(url, init));
    const res = await doFetch(`${origin}/api/health`, { redirect: 'manual', signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) }).catch((err: unknown) => {
      throw new HostProvisionError(`${origin} does not answer yet: ${err instanceof Error ? err.message : String(err)}`);
    });
    if (res.status !== 200) throw new HostProvisionError(`${origin}/api/health answered ${res.status}`);

    const agencyId = j.agencyId;
    await db.transaction(async (tx) => {
      const [set] = await tx
        .update(agency)
        .set({ hostReadyAt: (deps.now ?? (() => new Date()))() })
        .where(and(eq(agency.id, agencyId), isNull(agency.hostReadyAt), eq(agency.slug, row.slug)))
        .returning({ name: agency.name });
      if (!set) return;
      // ADR 0148: an agency a platform admin approved is told its own address now that it answers — once, with the
      // address set. Agencies from before approvals (no such record) get no email.
      const [approval] = await tx
        .select({ adminUserId: platformAction.adminUserId })
        .from(platformAction)
        .where(and(eq(platformAction.agencyId, agencyId), eq(platformAction.action, 'agency_approved')))
        .orderBy(desc(platformAction.createdAt))
        .limit(1);
      if (approval) await queueAgencyEmail(tx, approval.adminUserId, agencyId, addressReadyEmail(set.name, origin));
    });
  };
}

/**
 * The name an agency's own sign-in page shows (ADR 0113): public already (its listings carry it), so no can() —
 * the page sits in front of the session. Null: no agency has this slug, and the page says so.
 */
export async function agencyNameBySlug(db: DbOrTx, slug: string): Promise<string | null> {
  const [row] = await db.select({ name: agency.name }).from(agency).where(eq(agency.slug, slug)).limit(1);
  return row?.name ?? null;
}
