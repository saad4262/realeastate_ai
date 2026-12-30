import { and, desc, eq, isNotNull, ne, sql } from 'drizzle-orm';
import { agency, job, membership, platformAction, user, workflowEvent, type Db, type DbOrTx } from '@repo/db';
import { grantCredits } from '../billing/credits';
import { can, type Actor, type MembershipRole } from '../permissions';
import { PlatformError } from './admin';
import { queueAgencyEmail } from './emails';
import { enqueueAgencyHost } from '../agency/host';
import { agencyHostBase, type AgencyHostBase } from '@repo/auth/agency-host';

/**
 * The admin console's controls (ADR 0050): suspend or reactivate an agency,
 * its plan and trial, block or unblock one member, make someone owner.
 *
 * Only `platform:manage` (a platform admin, never a view). Each change and its
 * `platform_action` row are one transaction, so nothing changes unrecorded.
 * What a suspension or a block DOES is decided where people come in — the
 * console's actor loader (`accessBlock`), the public listing filter and the
 * background jobs' claim queries (`SUSPENDED_AGENCY_IDS`) — not here.
 */

const UUID = /^[0-9a-f-]{36}$/i;
const PLATFORM = { type: 'platform' } as const;

export type PlatformActionKind =
  | 'agency_suspended'
  | 'agency_reactivated'
  | 'agency_approved'
  | 'agency_rejected'
  | 'plan_changed'
  | 'member_blocked'
  | 'member_unblocked'
  | 'owner_changed'
  | 'user_blocked'
  | 'user_unblocked'
  | 'event_replayed'
  | 'job_replayed'
  | 'credits_granted';

function requireManager(admin: Actor): void {
  if (!can(admin, 'platform:manage', PLATFORM)) {
    throw new PlatformError('forbidden', 'Only a platform admin may change this');
  }
}

function reasonOf(raw: string): string {
  const reason = raw.trim().replace(/\s+/g, ' ');
  if (reason.length < 3) throw new PlatformError('invalid', 'Say why — at least a few words. It is kept with the change.');
  return reason.slice(0, 500);
}

async function record(
  tx: DbOrTx,
  admin: Actor,
  agencyId: string | null,
  action: PlatformActionKind,
  detail: Record<string, unknown>,
  subjectUserId: string | null = null,
): Promise<void> {
  await tx.insert(platformAction).values({ adminUserId: admin.userId, agencyId, subjectUserId, action, detail });
}

async function lockAgency(tx: DbOrTx, agencyId: string) {
  if (!UUID.test(agencyId)) throw new PlatformError('not_found', 'That agency was not found');
  const [row] = await tx
    .select({ id: agency.id, name: agency.name, slug: agency.slug, status: agency.status, plan: agency.plan, trialEndsAt: agency.trialEndsAt, approvedAt: agency.approvedAt })
    .from(agency)
    .where(eq(agency.id, agencyId))
    .limit(1)
    .for('update');
  if (!row) throw new PlatformError('not_found', 'That agency was not found');
  return row;
}

// ── The agency ────────────────────────────────────────────────────────────

/**
 * Suspend: nobody in it can use the console, its listings leave the public
 * site, and its workflows, skills, scheduled steps, imports and bulk email
 * wait. Nothing is deleted; reactivating puts it all back.
 */
export async function suspendAgency(db: Db, admin: Actor, agencyId: string, rawReason: string): Promise<void> {
  requireManager(admin);
  const reason = reasonOf(rawReason);
  await db.transaction(async (tx) => {
    const a = await lockAgency(tx, agencyId);
    if (a.status === 'suspended') throw new PlatformError('invalid', 'This agency is already suspended.');
    await tx
      .update(agency)
      .set({ status: 'suspended', suspendedAt: sql`now()`, suspendedReason: reason, updatedAt: sql`now()` })
      .where(eq(agency.id, a.id));
    await record(tx, admin, a.id, 'agency_suspended', { from: a.status, reason });
  });
}

/** The agency console's sign-in, for the approval email while agency hosts are off (ADR 0148). */
function consoleLoginUrl(env: NodeJS.ProcessEnv = process.env): string {
  return `${(env.NEXT_PUBLIC_AGENCY_URL?.trim() || 'http://agency.lvh.me:3001').replace(/\/+$/, '')}/login`;
}

/**
 * ADR 0148: let a waiting agency in. Clears a rejection, queues its own host (ADR 0113's job — the job emails the
 * owners when the address answers), and with agency hosts off emails them the console's sign-in at once. One
 * transaction: the approval, the record, the job and the email together or not at all.
 */
export async function approveAgency(db: Db, admin: Actor, agencyId: string, base: AgencyHostBase | null = agencyHostBase()): Promise<void> {
  requireManager(admin);
  await db.transaction(async (tx) => {
    const a = await lockAgency(tx, agencyId);
    if (a.approvedAt) throw new PlatformError('invalid', 'This agency is already approved.');
    await tx.update(agency).set({ approvedAt: sql`now()`, rejectedReason: null, updatedAt: sql`now()` }).where(eq(agency.id, a.id));
    await record(tx, admin, a.id, 'agency_approved', {});
    if (base) {
      await enqueueAgencyHost(tx, { id: a.id, slug: a.slug }, base);
    } else {
      await queueAgencyEmail(tx, admin.userId, a.id, {
        subject: `${a.name} is approved`,
        body: `Good news: ${a.name} has been verified and approved by the platform team.\n\nSign in to your agency console here:\n${consoleLoginUrl()}\n\nUse the email and password you registered with.`,
      });
    }
  });
}

/**
 * ADR 0148: decline a waiting agency, with the reason the owner is emailed and shown. Nothing is deleted: it stays
 * waiting and can still be approved.
 */
export async function rejectAgency(db: Db, admin: Actor, agencyId: string, rawReason: string): Promise<void> {
  requireManager(admin);
  const reason = reasonOf(rawReason);
  await db.transaction(async (tx) => {
    const a = await lockAgency(tx, agencyId);
    if (a.approvedAt) throw new PlatformError('invalid', 'This agency is already approved. Suspend it instead.');
    await tx.update(agency).set({ rejectedReason: reason, updatedAt: sql`now()` }).where(eq(agency.id, a.id));
    await record(tx, admin, a.id, 'agency_rejected', { reason });
    await queueAgencyEmail(tx, admin.userId, a.id, {
      subject: `${a.name}: registration not approved`,
      body: `The platform team could not approve ${a.name}.\n\nReason: ${reason}\n\nIf you think this is a mistake, contact the platform team.`,
    });
  });
}

/** Reactivate a suspended agency, as active or back on trial. */
export async function reactivateAgency(db: Db, admin: Actor, agencyId: string, to: 'active' | 'trial'): Promise<void> {
  requireManager(admin);
  if (to !== 'active' && to !== 'trial') throw new PlatformError('invalid', 'Reactivate as active or as a trial.');
  await db.transaction(async (tx) => {
    const a = await lockAgency(tx, agencyId);
    if (a.status !== 'suspended') throw new PlatformError('invalid', 'This agency is not suspended.');
    await tx
      .update(agency)
      .set({ status: to, suspendedAt: null, suspendedReason: null, updatedAt: sql`now()` })
      .where(eq(agency.id, a.id));
    await record(tx, admin, a.id, 'agency_reactivated', { to });
  });
}

export type PlanInput = { plan: string; status: 'active' | 'trial'; trialEndsAt: Date | null };

/**
 * The plan's name, active-or-trial, and when the trial ends. A suspended
 * agency keeps its suspension — reactivating is its own, deliberate step.
 */
export async function setAgencyPlan(db: Db, admin: Actor, agencyId: string, input: PlanInput): Promise<void> {
  requireManager(admin);
  const plan = input.plan.trim();
  if (plan.length < 1 || plan.length > 64) throw new PlatformError('invalid', 'Give the plan a name (up to 64 characters).');
  if (input.status !== 'active' && input.status !== 'trial') throw new PlatformError('invalid', 'Choose active or trial.');
  if (input.trialEndsAt && Number.isNaN(input.trialEndsAt.getTime())) throw new PlatformError('invalid', 'That trial end date is not a date.');
  const trialEndsAt = input.status === 'trial' ? input.trialEndsAt : null;
  await db.transaction(async (tx) => {
    const a = await lockAgency(tx, agencyId);
    const status = a.status === 'suspended' ? 'suspended' : input.status;
    await tx.update(agency).set({ plan, status, trialEndsAt, updatedAt: sql`now()` }).where(eq(agency.id, a.id));
    await record(tx, admin, a.id, 'plan_changed', {
      from: { plan: a.plan, status: a.status, trialEndsAt: a.trialEndsAt?.toISOString() ?? null },
      to: { plan, status, trialEndsAt: trialEndsAt?.toISOString() ?? null },
    });
  });
}

export const ADMIN_GRANT_MAX_CREDITS = 1_000_000;

/**
 * AI credits from the platform (ADR 0092 `source: 'admin'`): a goodwill top-up, a correction, a deal agreed outside
 * Stripe. In force from now for `days`; spent like any grant, and only reserved against on a paid plan.
 */
export async function grantAdminCredits(
  db: Db,
  admin: Actor,
  agencyId: string,
  input: { credits: number; days: number; reason: string },
  now = new Date(),
): Promise<void> {
  requireManager(admin);
  const reason = reasonOf(input.reason);
  if (!Number.isInteger(input.credits) || input.credits < 1 || input.credits > ADMIN_GRANT_MAX_CREDITS) {
    throw new PlatformError('invalid', `Credits must be a whole number from 1 to ${ADMIN_GRANT_MAX_CREDITS.toLocaleString('en-AU')}.`);
  }
  if (!Number.isInteger(input.days) || input.days < 1 || input.days > 366) throw new PlatformError('invalid', 'Choose 1 to 366 days.');
  const expiresAt = new Date(now.getTime() + input.days * 86_400_000);
  await db.transaction(async (tx) => {
    const a = await lockAgency(tx, agencyId);
    await grantCredits(tx, { agencyId: a.id, credits: input.credits, source: 'admin', validFrom: now, expiresAt });
    await record(tx, admin, a.id, 'credits_granted', { credits: input.credits, expiresAt: expiresAt.toISOString(), reason });
  });
}

// ── Members ───────────────────────────────────────────────────────────────

async function lockMember(tx: DbOrTx, agencyId: string, userId: string) {
  if (!UUID.test(agencyId) || !UUID.test(userId)) throw new PlatformError('not_found', 'That member was not found in this agency');
  const [row] = await tx
    .select({ id: membership.id, role: membership.role, status: membership.status, removedAt: membership.removedAt })
    .from(membership)
    .where(and(eq(membership.agencyId, agencyId), eq(membership.userId, userId)))
    .limit(1)
    .for('update');
  if (!row) throw new PlatformError('not_found', 'That member was not found in this agency');
  return row;
}

async function otherActiveOwners(tx: DbOrTx, agencyId: string, userId: string): Promise<number> {
  const [r] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(membership)
    .where(and(eq(membership.agencyId, agencyId), eq(membership.role, 'owner'), eq(membership.status, 'active'), ne(membership.userId, userId)));
  return Number(r?.n ?? 0);
}

/**
 * Block one member: they can no longer use the console, nor register an
 * agency of their own, and their bulk email waits. Their work stays where it
 * is. Not the agency's last owner — make someone else owner first.
 */
export async function blockMember(db: Db, admin: Actor, agencyId: string, userId: string, rawReason: string): Promise<void> {
  requireManager(admin);
  const reason = reasonOf(rawReason);
  await db.transaction(async (tx) => {
    const m = await lockMember(tx, agencyId, userId);
    if (m.status !== 'active') {
      throw new PlatformError('invalid', m.removedAt ? 'The agency already removed this member.' : 'This member is not active.');
    }
    if (m.role === 'owner' && (await otherActiveOwners(tx, agencyId, userId)) === 0) {
      throw new PlatformError('invalid', 'This is the agency’s only owner. Make someone else owner first.');
    }
    await tx.update(membership).set({ status: 'suspended', updatedAt: sql`now()` }).where(eq(membership.id, m.id));
    await record(tx, admin, agencyId, 'member_blocked', { reason, role: m.role }, userId);
  });
}

/** Undo a block. Refused if they have since become active in another agency (one active agency per person). */
export async function unblockMember(db: Db, admin: Actor, agencyId: string, userId: string): Promise<void> {
  requireManager(admin);
  await db.transaction(async (tx) => {
    const m = await lockMember(tx, agencyId, userId);
    if (m.status !== 'suspended' || m.removedAt) throw new PlatformError('invalid', 'This member is not blocked.');
    const [elsewhere] = await tx
      .select({ id: membership.id })
      .from(membership)
      .where(and(eq(membership.userId, userId), eq(membership.status, 'active')))
      .limit(1);
    if (elsewhere) throw new PlatformError('invalid', 'They are now active in another agency, so this membership cannot be unblocked.');
    await tx.update(membership).set({ status: 'active', updatedAt: sql`now()` }).where(eq(membership.id, m.id));
    await record(tx, admin, agencyId, 'member_unblocked', {}, userId);
  });
}

/**
 * Make an active member the owner. With `demoteOthers`, the agency's other
 * owners become admins — the usual "the owner changed hands"; without it the
 * agency has one more owner.
 */
export async function makeOwner(
  db: Db,
  admin: Actor,
  agencyId: string,
  userId: string,
  opts: { demoteOthers: boolean },
): Promise<void> {
  requireManager(admin);
  await db.transaction(async (tx) => {
    await lockAgency(tx, agencyId);
    const m = await lockMember(tx, agencyId, userId);
    if (m.status !== 'active') throw new PlatformError('invalid', 'Only an active member can be made owner.');
    if (m.role === 'owner' && !opts.demoteOthers) throw new PlatformError('invalid', 'They are already an owner.');
    await tx.update(membership).set({ role: 'owner', updatedAt: sql`now()` }).where(eq(membership.id, m.id));
    const demoted = opts.demoteOthers
      ? await tx
          .update(membership)
          .set({ role: 'admin', updatedAt: sql`now()` })
          .where(and(eq(membership.agencyId, agencyId), eq(membership.role, 'owner'), ne(membership.userId, userId)))
          .returning({ userId: membership.userId })
      : [];
    await record(tx, admin, agencyId, 'owner_changed', { from: m.role as MembershipRole, demoted: demoted.map((d) => d.userId) }, userId);
  });
}

// ── The record ────────────────────────────────────────────────────────────

export type PlatformActionRow = {
  at: Date;
  adminName: string;
  action: PlatformActionKind;
  subjectName: string | null;
  detail: Record<string, unknown>;
};

/** Every change the platform made to this agency, newest first. One statement. */
export async function listPlatformActions(db: Db, admin: Actor, agencyId: string, limit = 50): Promise<PlatformActionRow[]> {
  if (!can(admin, 'platform:read', PLATFORM)) throw new PlatformError('forbidden', 'Only a platform admin may open the admin console');
  if (!UUID.test(agencyId)) return [];
  const rows = await db
    .select({
      at: platformAction.createdAt,
      adminName: sql<string>`coalesce(nullif(${user.name}, ''), ${user.email})`,
      action: platformAction.action,
      detail: platformAction.detail,
      subjectName: sql<string | null>`(select coalesce(nullif(s.name, ''), s.email) from "user" s where s.id = ${platformAction.subjectUserId})`,
    })
    .from(platformAction)
    .innerJoin(user, eq(user.id, platformAction.adminUserId))
    .where(eq(platformAction.agencyId, agencyId))
    .orderBy(desc(platformAction.createdAt))
    .limit(Math.min(limit, 200));
  return rows.map((r) => ({
    at: new Date(r.at),
    adminName: r.adminName,
    action: r.action as PlatformActionKind,
    subjectName: r.subjectName ?? null,
    detail: (r.detail ?? {}) as Record<string, unknown>,
  }));
}

// ── Site users (ADR 0052) ─────────────────────────────────────────────────

/**
 * Turns a person's sign-in off or on at the auth provider (Supabase: a ban).
 * A port, like `AuthProvisioner`: core decides, the console supplies the call.
 * It is a network call, so it runs after the transaction, never inside it.
 */
export type AuthBan = { setBanned(userId: string, banned: boolean): Promise<void> };

async function lockSiteUser(tx: DbOrTx, userId: string) {
  if (!UUID.test(userId)) throw new PlatformError('not_found', 'That user was not found');
  const [row] = await tx.execute<{ id: string; blocked_at: string | null; member: boolean; admin: boolean }>(sql`
    select u.id, u.blocked_at,
      exists (select 1 from membership m where m.user_id = u.id) as member,
      exists (select 1 from platform_admin pa where pa.user_id = u.id) as admin
    from "user" u where u.id = ${userId} for update of u`);
  if (!row) throw new PlatformError('not_found', 'That user was not found');
  if (row.member || row.admin) {
    throw new PlatformError('invalid', 'This person belongs to an agency (or runs the platform) — block them from their agency page instead.');
  }
  return row;
}

/**
 * Block a public-site account: the database flag first (the site and the
 * alerts go by it at once), then the sign-in itself. If the second step fails
 * the block still stands; the caller is told so it can be retried.
 */
export async function blockSiteUser(
  db: Db,
  admin: Actor,
  userId: string,
  rawReason: string,
  deps: { auth?: AuthBan } = {},
): Promise<{ signInChanged: boolean }> {
  requireManager(admin);
  const reason = reasonOf(rawReason);
  await db.transaction(async (tx) => {
    const u = await lockSiteUser(tx, userId);
    if (u.blocked_at) throw new PlatformError('invalid', 'This user is already blocked.');
    await tx.execute(sql`update "user" set blocked_at = now(), blocked_reason = ${reason}, updated_at = now() where id = ${userId}`);
    await record(tx, admin, null, 'user_blocked', { reason }, userId);
  });
  return { signInChanged: await ban(deps.auth, userId, true) };
}

/** Undo a block: the flag, then the sign-in. */
export async function unblockSiteUser(db: Db, admin: Actor, userId: string, deps: { auth?: AuthBan } = {}): Promise<{ signInChanged: boolean }> {
  requireManager(admin);
  await db.transaction(async (tx) => {
    const u = await lockSiteUser(tx, userId);
    if (!u.blocked_at) throw new PlatformError('invalid', 'This user is not blocked.');
    await tx.execute(sql`update "user" set blocked_at = null, blocked_reason = null, updated_at = now() where id = ${userId}`);
    await record(tx, admin, null, 'user_unblocked', {}, userId);
  });
  return { signInChanged: await ban(deps.auth, userId, false) };
}

async function ban(auth: AuthBan | undefined, userId: string, banned: boolean): Promise<boolean> {
  if (!auth) return false;
  try {
    await auth.setBanned(userId, banned);
    return true;
  } catch (err) {
    console.error('[platform] sign-in ban not changed', err instanceof Error ? err.message : err);
    return false;
  }
}

/** Is this signed-in person a blocked site user? One statement; the web app treats them as signed out. */
export async function isUserBlocked(db: DbOrTx, userId: string): Promise<boolean> {
  if (!UUID.test(userId)) return false;
  const [row] = await db.execute<{ blocked: boolean }>(sql`select blocked_at is not null as blocked from "user" where id = ${userId}`);
  return row?.blocked === true || (row?.blocked as unknown) === 't';
}

// ── Dead letters (PLATFORM-PLAN 3.1) ──────────────────────────────────────

export type FailedWorkflowEvent = { id: string; agencyId: string; agencyName: string | null; kind: string; attempts: number; lastError: string | null; occurredAt: Date; failedAt: Date };

/** Workflow events that failed every attempt, newest first. For the platform admin; the error is a message only. */
export async function listFailedWorkflowEvents(db: DbOrTx, admin: Actor, limit = 100, agencyId?: string | null): Promise<FailedWorkflowEvent[]> {
  if (!can(admin, 'platform:read', { type: 'platform' })) throw new PlatformError('forbidden', 'Only a platform admin may see this');
  if (agencyId && !UUID.test(agencyId)) return [];
  const rows = await db
    .select({ id: workflowEvent.id, agencyId: workflowEvent.agencyId, agencyName: sql<string | null>`(select a.name from agency a where a.id = workflow_event.agency_id)`, kind: workflowEvent.kind, attempts: workflowEvent.attempts, lastError: workflowEvent.lastError, occurredAt: workflowEvent.occurredAt, failedAt: workflowEvent.failedAt })
    .from(workflowEvent)
    // ADR 0113: one agency's, to debug that agency alone.
    .where(and(isNotNull(workflowEvent.failedAt), agencyId ? eq(workflowEvent.agencyId, agencyId) : undefined))
    .orderBy(desc(workflowEvent.failedAt))
    .limit(Math.min(Math.max(limit, 1), 500));
  return rows as FailedWorkflowEvent[];
}

/**
 * Put a dead-lettered event back in the queue, once its cause is fixed. Safe to repeat: a workflow that already
 * ran for the event does not run again (`workflow_run_once_idx`). Recorded as a platform action.
 */
export async function replayWorkflowEvent(db: Db, admin: Actor, eventId: string): Promise<void> {
  requireManager(admin);
  if (!UUID.test(eventId)) throw new PlatformError('not_found', 'That event was not found');
  await db.transaction(async (tx) => {
    const [ev] = await tx
      .update(workflowEvent)
      .set({ attempts: 0, retryAt: null, failedAt: null, processedAt: null, claimedAt: null })
      .where(and(eq(workflowEvent.id, eventId), isNotNull(workflowEvent.failedAt)))
      .returning({ agencyId: workflowEvent.agencyId, kind: workflowEvent.kind, lastError: workflowEvent.lastError });
    if (!ev) throw new PlatformError('not_found', 'That event is not a failed one');
    await record(tx, admin, ev.agencyId, 'event_replayed', { eventId, kind: ev.kind, lastError: ev.lastError });
  });
}

export type DeadJob = { id: string; agencyId: string | null; agencyName: string | null; kind: string; attempts: number; lastError: string | null; createdAt: Date; finishedAt: Date };

/** Jobs that failed every attempt (PLATFORM-PLAN 3.1), newest first. For the platform admin; the error is a message only. */
export async function listDeadJobs(db: DbOrTx, admin: Actor, limit = 100, agencyId?: string | null): Promise<DeadJob[]> {
  if (!can(admin, 'platform:read', { type: 'platform' })) throw new PlatformError('forbidden', 'Only a platform admin may see this');
  if (agencyId && !UUID.test(agencyId)) return [];
  const rows = await db
    .select({ id: job.id, agencyId: job.agencyId, agencyName: sql<string | null>`(select a.name from agency a where a.id = job.agency_id)`, kind: job.kind, attempts: job.attempts, lastError: job.lastError, createdAt: job.createdAt, finishedAt: job.finishedAt })
    .from(job)
    .where(and(eq(job.status, 'dead'), agencyId ? eq(job.agencyId, agencyId) : undefined))
    .orderBy(desc(job.finishedAt))
    .limit(Math.min(Math.max(limit, 1), 500));
  return rows as DeadJob[];
}

/** Put a dead job back in the queue once its cause is fixed: attempts reset, due now. Recorded as a platform action. */
export async function replayJob(db: Db, admin: Actor, jobId: string, now = new Date()): Promise<void> {
  requireManager(admin);
  if (!UUID.test(jobId)) throw new PlatformError('not_found', 'That job was not found');
  await db.transaction(async (tx) => {
    const [j] = await tx
      .update(job)
      .set({ status: 'queued', attempts: 0, runAt: now, claimedAt: null, finishedAt: null })
      .where(and(eq(job.id, jobId), eq(job.status, 'dead')))
      .returning({ agencyId: job.agencyId, kind: job.kind, lastError: job.lastError });
    if (!j) throw new PlatformError('not_found', 'That job is not a dead one');
    await record(tx, admin, j.agencyId, 'job_replayed', { jobId, kind: j.kind, lastError: j.lastError });
  });
}
