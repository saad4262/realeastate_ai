import { createHash, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, gt, gte, isNull, sql } from 'drizzle-orm';
import { exportCode, user, type Db, type DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';
import { recordAudit } from '../audit';
import { buildExportCodeEmail } from '../email/team-notices';
import type { EmailTransport, SenderIdentity } from '../email';
import { ExportError } from './quick';

/**
 * The email code before an export (ADR 0108). A member asks for a code, it is emailed, and a right code opens a
 * 15-minute window in which their quick CSVs and full backup run. Only `sha256(id:code)` is stored.
 */

export const CODE_MINUTES = 10;
export const WINDOW_MINUTES = 15;
export const MAX_TRIES = 5;
export const CODES_PER_15_MINUTES = 3;
export const CODES_PER_DAY = 10;

const MIN = 60_000;
const hash = (id: string, code: string) => createHash('sha256').update(`${id}:${code}`).digest('hex');

export type ExportMailer = { sender: SenderIdentity; transport: EmailTransport };

function allowed(actor: Actor): string {
  const agencyId = actor.agencyId;
  if (!agencyId || !can(actor, 'data:export', { type: 'agency', agencyId })) throw new ExportError('You do not have permission to download this');
  return agencyId;
}

/**
 * Write a code and email it. Three in 15 minutes and ten a day per member. The row and its audit entry commit
 * first; the email goes after (network never inside a transaction). A code that could not be sent is deleted, so
 * it neither works nor counts against the member.
 */
export async function sendExportCode(db: Db, actor: Actor, mailer: ExportMailer | null, now = new Date()): Promise<{ email: string }> {
  const agencyId = allowed(actor);
  if (!mailer) throw new ExportError('Email is not set up here, so no code can be sent and nothing can be downloaded.');
  const [to] = await db.select({ email: user.email, name: user.name }).from(user).where(eq(user.id, actor.userId)).limit(1);
  if (!to?.email) throw new ExportError('Your account has no email address to send a code to.');
  const id = randomUUID();
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await db.transaction(async (tx) => {
    // One request at a time per member, so two quick clicks cannot both slip under the limit.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`export-code:${actor.userId}`}))`);
    const recent = await tx
      .select({ createdAt: exportCode.createdAt })
      .from(exportCode)
      .where(and(eq(exportCode.userId, actor.userId), gte(exportCode.createdAt, new Date(now.getTime() - 24 * 60 * MIN))));
    if (recent.length >= CODES_PER_DAY) throw new ExportError(`You can ask for ${CODES_PER_DAY} codes a day. Try again tomorrow.`);
    if (recent.filter((r) => r.createdAt.getTime() > now.getTime() - 15 * MIN).length >= CODES_PER_15_MINUTES) {
      throw new ExportError('Three codes were sent in the last 15 minutes. Use the newest one, or wait a few minutes.');
    }
    await tx.insert(exportCode).values({ id, agencyId, userId: actor.userId, codeHash: hash(id, code), expiresAt: new Date(now.getTime() + CODE_MINUTES * MIN), createdAt: now });
    await recordAudit(tx, { agencyId, actorUserId: actor.userId, action: 'export_code_sent', refId: id });
  });
  const message = buildExportCodeEmail({ to: { email: to.email, ...(to.name ? { name: to.name } : {}) }, from: mailer.sender.from, postalAddress: mailer.sender.postalAddress, code, minutes: CODE_MINUTES });
  // The transport answers a refusal (`ok: false`) and may also throw on a network error: both mean not sent.
  const sent = await mailer.transport.send(message).catch((err: unknown) => ({ ok: false as const, error: err instanceof Error ? err.message : String(err) }));
  if (!sent.ok) {
    await db.delete(exportCode).where(eq(exportCode.id, id));
    console.error('[export] code email failed', sent.error);
    throw new ExportError('The code could not be emailed. Try again in a minute.');
  }
  return { email: to.email };
}

/**
 * Check a code against the member's newest live one. Constant-time; once only; five wrong tries burn it. The
 * try count is written even when the answer is no, so the refusal is thrown after the transaction commits.
 */
export async function verifyExportCode(db: Db, actor: Actor, input: string, now = new Date()): Promise<void> {
  const agencyId = allowed(actor);
  const code = input.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) throw new ExportError('Enter the 6-digit code from the email.');
  const refusal = await db.transaction(async (tx): Promise<string | null> => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`export-code:${actor.userId}`}))`);
    const [row] = await tx
      .select()
      .from(exportCode)
      .where(and(eq(exportCode.userId, actor.userId), eq(exportCode.agencyId, agencyId), isNull(exportCode.verifiedAt), gt(exportCode.expiresAt, now), sql`${exportCode.attempts} < ${MAX_TRIES}`))
      .orderBy(desc(exportCode.createdAt))
      .limit(1);
    if (!row) return 'That code has expired or was used. Send a new one.';
    const right = timingSafeEqual(Buffer.from(hash(row.id, code), 'hex'), Buffer.from(row.codeHash, 'hex'));
    if (right) {
      await tx.update(exportCode).set({ verifiedAt: now }).where(eq(exportCode.id, row.id));
      return null;
    }
    const attempts = row.attempts + 1;
    await tx.update(exportCode).set({ attempts }).where(eq(exportCode.id, row.id));
    if (attempts >= MAX_TRIES) {
      await recordAudit(tx, { agencyId, actorUserId: actor.userId, action: 'export_code_locked', refId: row.id });
      return 'Too many wrong tries. Send a new code.';
    }
    const left = MAX_TRIES - attempts;
    return `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.`;
  });
  if (refusal) throw new ExportError(refusal);
}

/** When the member's open window ends (a right code in the last 15 minutes, in this agency); null when none. */
export async function exportWindowEnds(db: DbOrTx, actor: Actor, now = new Date()): Promise<Date | null> {
  if (!actor.agencyId) return null;
  const [row] = await db
    .select({ verifiedAt: exportCode.verifiedAt })
    .from(exportCode)
    .where(and(eq(exportCode.userId, actor.userId), eq(exportCode.agencyId, actor.agencyId), gt(exportCode.verifiedAt, new Date(now.getTime() - WINDOW_MINUTES * MIN))))
    .orderBy(desc(exportCode.verifiedAt))
    .limit(1);
  return row?.verifiedAt ? new Date(row.verifiedAt.getTime() + WINDOW_MINUTES * MIN) : null;
}

/** `sam@agency.test` → `s••m@agency.test`: enough to know which inbox, not enough to learn it from a screen. */
export const maskEmail = (email: string) => {
  const [name = '', domain = ''] = email.split('@');
  return `${name.length <= 2 ? `${name[0] ?? ''}•` : `${name[0]}${'•'.repeat(Math.min(name.length - 2, 6))}${name.at(-1)}`}@${domain}`;
};

export type ExportCodeState = { windowEnds: Date | null; codePending: boolean; email: string | null };

/** What the data page shows: the open window, whether a code is waiting to be entered, and where it was sent. One statement. */
export async function exportCodeState(db: DbOrTx, actor: Actor, now = new Date()): Promise<ExportCodeState> {
  if (!actor.agencyId) return { windowEnds: null, codePending: false, email: null };
  const [r] = await db.execute<{ email: string | null; verified_at: string | null; pending: boolean }>(sql`
    select u.email,
      (select max(c.verified_at) from export_code c where c.user_id = u.id and c.agency_id = ${actor.agencyId} and c.verified_at > ${new Date(now.getTime() - WINDOW_MINUTES * MIN).toISOString()}::timestamptz)::text as verified_at,
      exists (select 1 from export_code c where c.user_id = u.id and c.agency_id = ${actor.agencyId} and c.verified_at is null
        and c.expires_at > ${now.toISOString()}::timestamptz and c.attempts < ${MAX_TRIES}) as pending
    from "user" u where u.id = ${actor.userId}`);
  return {
    windowEnds: r?.verified_at ? new Date(new Date(r.verified_at).getTime() + WINDOW_MINUTES * MIN) : null,
    codePending: Boolean(r?.pending),
    email: r?.email ? maskEmail(r.email) : null,
  };
}

/** The gate both exports call after their permission check: no window, no rows. */
export async function requireExportWindow(db: DbOrTx, actor: Actor, now = new Date()): Promise<void> {
  if (!(await exportWindowEnds(db, actor, now))) throw new ExportError('Enter the code we email you before downloading.', 'needs_code');
}
