import { randomUUID } from 'node:crypto';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { hrDocument, membership, memberHr, type Db, type DbOrTx } from '@repo/db';
import { recordAudit } from '../audit';
import {
  deleteDocumentObject,
  describeDocumentObject,
  signDocumentDownload,
  signDocumentUpload,
} from '../documents/storage';
import {
  decryptToken,
  encryptToken,
  tokenKeysFromEnv,
  type TokenKeys,
  type TokenSlot,
} from '../integrations/crypto';
import { can, type Actor } from '../permissions';

/**
 * ADR 0145, the owner-only HR vault: home address, emergency contact, bank and super, leave, and HR files. The owner,
 * or an admin the owner allowed (`membership.hr_access`). Encrypted fields are shown masked; Reveal decrypts one and
 * is audited, as is every open, change and file. Never in the AI schema, never exported (agency-closure, exports).
 */
export class HrError extends Error {
  constructor(
    readonly code: 'forbidden' | 'invalid' | 'not_found' | 'no_key',
    message: string,
  ) {
    super(message);
  }
}

const SECRET = {
  homeAddress: 'hr_home_address',
  emergencyPhone: 'hr_emergency_phone',
  bankBsb: 'hr_bank_bsb',
  bankAccount: 'hr_bank_account',
} as const;
export type HrSecretField = keyof typeof SECRET;
const SECRET_LABEL: Record<HrSecretField, string> = {
  homeAddress: 'home address',
  emergencyPhone: 'emergency phone',
  bankBsb: 'BSB',
  bankAccount: 'bank account',
};
const COLUMN: Record<
  HrSecretField,
  'homeAddressEnc' | 'emergencyPhoneEnc' | 'bankBsbEnc' | 'bankAccountEnc'
> = {
  homeAddress: 'homeAddressEnc',
  emergencyPhone: 'emergencyPhoneEnc',
  bankBsb: 'bankBsbEnc',
  bankAccount: 'bankAccountEnc',
};

/** The actor's own HR access flag — what `can()` needs to answer for an admin. One statement. */
async function actorHrAccess(db: DbOrTx, actor: Actor): Promise<boolean> {
  if (!actor.agencyId) return false;
  const [r] = await db
    .select({ on: membership.hrAccess })
    .from(membership)
    .where(
      and(
        eq(membership.agencyId, actor.agencyId),
        eq(membership.userId, actor.userId),
        isNull(membership.removedAt),
      ),
    )
    .limit(1);
  return Boolean(r?.on);
}

async function gate(
  db: DbOrTx,
  actor: Actor,
  action: 'hr:read' | 'hr:write',
  userId: string,
): Promise<string> {
  const a = actor.agencyId;
  if (!a || !/^[0-9a-f-]{36}$/i.test(userId))
    throw new HrError('forbidden', 'Only the owner can open the HR vault');
  const hrAccess = actor.membershipRole === 'admin' ? await actorHrAccess(db, actor) : false;
  if (!can(actor, action, { type: 'hr', agencyId: a, hrAccess }))
    throw new HrError(
      'forbidden',
      'Only the owner, or an admin the owner allows, can open the HR vault',
    );
  const [m] = await db
    .select({ id: membership.id })
    .from(membership)
    .where(
      and(eq(membership.agencyId, a), eq(membership.userId, userId), isNull(membership.removedAt)),
    )
    .limit(1);
  if (!m) throw new HrError('not_found', 'That person is not in this agency');
  return a;
}

/** Whether this actor may open the vault at all (to show or hide the HR cards). Never throws. */
export async function mayOpenHr(db: DbOrTx, actor: Actor): Promise<boolean> {
  if (!actor.agencyId) return false;
  const hrAccess = actor.membershipRole === 'admin' ? await actorHrAccess(db, actor) : false;
  return can(actor, 'hr:read', { type: 'hr', agencyId: actor.agencyId, hrAccess });
}

export type HrDocumentRow = {
  id: string;
  category: string;
  title: string;
  reference: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  status: string;
  hasFile: boolean;
};

export type HrView = {
  exists: boolean;
  /** The server has its encryption key; without it nothing can be saved (fail closed). */
  keyConfigured: boolean;
  set: Record<HrSecretField, boolean>;
  bankAccountLast4: string | null;
  emergencyName: string | null;
  emergencyRelation: string | null;
  superFund: string | null;
  payType: string | null;
  leaveAnnualDays: number | null;
  leavePersonalDays: number | null;
  updatedAt: string | null;
  documents: HrDocumentRow[];
};

/** Open the vault for one member: masked fields and the file list. Audited (hr_viewed). */
export async function loadHr(db: Db, actor: Actor, userId: string): Promise<HrView> {
  const a = await gate(db, actor, 'hr:read', userId);
  const [[row], docs] = await Promise.all([
    db
      .select()
      .from(memberHr)
      .where(and(eq(memberHr.agencyId, a), eq(memberHr.userId, userId)))
      .limit(1),
    db
      .select()
      .from(hrDocument)
      .where(and(eq(hrDocument.agencyId, a), eq(hrDocument.userId, userId)))
      .orderBy(desc(hrDocument.createdAt)),
  ]);
  await recordAudit(db, {
    agencyId: a,
    actorUserId: actor.userId,
    action: 'hr_viewed',
    subjectUserId: userId,
  });
  const n = (v: string | null | undefined) => (v === null || v === undefined ? null : Number(v));
  return {
    exists: Boolean(row),
    keyConfigured: tokenKeysFromEnv() !== null,
    set: {
      homeAddress: Boolean(row?.homeAddressEnc),
      emergencyPhone: Boolean(row?.emergencyPhoneEnc),
      bankBsb: Boolean(row?.bankBsbEnc),
      bankAccount: Boolean(row?.bankAccountEnc),
    },
    bankAccountLast4: row?.bankAccountLast4 ?? null,
    emergencyName: row?.emergencyName ?? null,
    emergencyRelation: row?.emergencyRelation ?? null,
    superFund: row?.superFund ?? null,
    payType: row?.payType ?? null,
    leaveAnnualDays: n(row?.leaveAnnualDays),
    leavePersonalDays: n(row?.leavePersonalDays),
    updatedAt: row?.updatedAt ? new Date(row.updatedAt).toISOString() : null,
    documents: docs.map((d) => ({
      id: d.id,
      category: d.category,
      title: d.title,
      reference: d.reference,
      issuedOn: d.issuedOn,
      expiresOn: d.expiresOn,
      status: d.status,
      hasFile: Boolean(d.storageKey),
    })),
  };
}

function keys(): TokenKeys {
  const k = tokenKeysFromEnv();
  if (!k)
    throw new HrError(
      'no_key',
      'The HR vault is not set up on this server (its encryption key is missing)',
    );
  return k;
}

/** Show one encrypted field in full. Audited with the field's name (hr_revealed). */
export async function revealHr(
  db: Db,
  actor: Actor,
  userId: string,
  field: unknown,
): Promise<string | null> {
  const a = await gate(db, actor, 'hr:read', userId);
  const f = z.enum(['homeAddress', 'emergencyPhone', 'bankBsb', 'bankAccount']).safeParse(field);
  if (!f.success) throw new HrError('invalid', 'That is not a vault field');
  const [row] = await db
    .select()
    .from(memberHr)
    .where(and(eq(memberHr.agencyId, a), eq(memberHr.userId, userId)))
    .limit(1);
  const stored = row?.[COLUMN[f.data]];
  await recordAudit(db, {
    agencyId: a,
    actorUserId: actor.userId,
    action: 'hr_revealed',
    subjectUserId: userId,
    detail: { field: SECRET_LABEL[f.data] },
  });
  if (!row || !stored) return null;
  return decryptToken(
    stored,
    { rowId: row.id, column: SECRET[f.data] as TokenSlot['column'] },
    keys(),
  );
}

const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable()
    .optional();
export const hrPatchSchema = z
  .object({
    homeAddress: opt(300),
    emergencyName: opt(120),
    emergencyRelation: opt(60),
    emergencyPhone: z
      .string()
      .trim()
      .max(30)
      .regex(/^[+\d\s()-]*$/, 'A phone number, digits only')
      .transform((s) => s || null)
      .nullable()
      .optional(),
    bankBsb: z
      .string()
      .trim()
      .transform((s) => s.replace(/[\s-]/g, ''))
      .refine((s) => s === '' || /^\d{6}$/.test(s), 'A BSB is 6 digits')
      .transform((s) => s || null)
      .nullable()
      .optional(),
    bankAccount: z
      .string()
      .trim()
      .transform((s) => s.replace(/\s/g, ''))
      .refine((s) => s === '' || /^\d{5,10}$/.test(s), 'An account number is 5 to 10 digits')
      .transform((s) => s || null)
      .nullable()
      .optional(),
    superFund: opt(120),
    payType: opt(60),
    leaveAnnualDays: z.coerce.number().min(0).max(999).nullable().optional(),
    leavePersonalDays: z.coerce.number().min(0).max(999).nullable().optional(),
  })
  .strict()
  .refine((p) => Object.keys(p).length > 0, 'Say which detail to change');

/** Save vault fields. Secrets are encrypted before they reach the database; the audit names fields, never values. */
export async function saveHr(db: Db, actor: Actor, userId: string, raw: unknown): Promise<void> {
  const a = await gate(db, actor, 'hr:write', userId);
  const p = hrPatchSchema.safeParse(raw);
  if (!p.success)
    throw new HrError('invalid', p.error.issues[0]?.message ?? 'Those details are not valid');
  const patch = p.data;
  const touchesSecret = (Object.keys(SECRET) as HrSecretField[]).some((f) => f in patch);
  const k = touchesSecret ? keys() : null;
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: memberHr.id })
      .from(memberHr)
      .where(and(eq(memberHr.agencyId, a), eq(memberHr.userId, userId)))
      .limit(1);
    const id = existing?.id ?? randomUUID();
    const set: Partial<typeof memberHr.$inferInsert> = { updatedBy: actor.userId };
    for (const f of Object.keys(SECRET) as HrSecretField[]) {
      if (!(f in patch)) continue;
      const v = patch[f] ?? null;
      set[COLUMN[f]] = v
        ? encryptToken(v, { rowId: id, column: SECRET[f] as TokenSlot['column'] }, k!)
        : null;
      if (f === 'bankAccount') set.bankAccountLast4 = v ? v.slice(-4) : null;
    }
    for (const f of ['emergencyName', 'emergencyRelation', 'superFund', 'payType'] as const)
      if (f in patch) set[f] = patch[f] ?? null;
    for (const f of ['leaveAnnualDays', 'leavePersonalDays'] as const)
      if (f in patch)
        set[f] = patch[f] === null || patch[f] === undefined ? null : String(patch[f]);
    if (existing)
      await tx
        .update(memberHr)
        .set({ ...set, updatedAt: sql`now()` })
        .where(eq(memberHr.id, id));
    else await tx.insert(memberHr).values({ id, agencyId: a, userId, ...set });
    await recordAudit(tx, {
      agencyId: a,
      actorUserId: actor.userId,
      action: 'hr_changed',
      subjectUserId: userId,
      detail: { fields: Object.keys(patch) },
    });
  });
}

export const HR_CATEGORIES = [
  'Licensing',
  'Training & CPD',
  'Insurance',
  'HR & Contract',
  'Background',
  'Data Security',
  'Regulatory',
  'Other',
] as const;
export const hrDocumentSchema = z
  .object({
    category: z.enum(HR_CATEGORIES),
    title: z.string().trim().min(2, 'Name the document').max(200),
    reference: z
      .string()
      .trim()
      .max(120)
      .optional()
      .transform((s) => s || null),
    issuedOn: z
      .string()
      .trim()
      .optional()
      .transform((s) => s || null)
      .refine((s) => s === null || /^\d{4}-\d{2}-\d{2}$/.test(s), 'A date as YYYY-MM-DD'),
    expiresOn: z
      .string()
      .trim()
      .optional()
      .transform((s) => s || null)
      .refine((s) => s === null || /^\d{4}-\d{2}-\d{2}$/.test(s), 'A date as YYYY-MM-DD'),
    status: z.enum(['on_file', 'verified', 'signed', 'expired']).default('on_file'),
  })
  .strict();

const MAX_FILE = 15 * 1024 * 1024;
const FILE_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

/** Sign a direct upload to the private bucket under hr/<agency>/<member>/ (the bytes never pass through the server). */
export async function prepareHrUpload(
  db: Db,
  actor: Actor,
  userId: string,
  file: { type: string; size: number },
): Promise<{ key: string; uploadUrl: string; token: string; contentType: string }> {
  const a = await gate(db, actor, 'hr:write', userId);
  if (!FILE_TYPES.has(file.type) || !(file.size > 0) || file.size > MAX_FILE)
    throw new HrError('invalid', 'A PDF or an image, up to 15 MB');
  const key = `hr/${a}/${userId}/${randomUUID()}`;
  const { uploadUrl, token } = await signDocumentUpload(key);
  return { key, uploadUrl, token, contentType: file.type };
}

/**
 * Record an HR file: its details, and the object uploaded with prepareHrUpload (checked: under this member's prefix,
 * really there, an allowed type and size). Without a file it records the document's details only.
 */
export async function addHrDocument(
  db: Db,
  actor: Actor,
  userId: string,
  raw: unknown,
  uploadedKey?: string | null,
  describe: typeof describeDocumentObject = describeDocumentObject,
): Promise<{ id: string }> {
  const a = await gate(db, actor, 'hr:write', userId);
  const p = hrDocumentSchema.safeParse(raw);
  if (!p.success)
    throw new HrError('invalid', p.error.issues[0]?.message ?? 'That document is not valid');
  if (uploadedKey) {
    if (!uploadedKey.startsWith(`hr/${a}/${userId}/`))
      throw new HrError('invalid', 'That upload is not this member’s');
    const obj = await describe(uploadedKey);
    if (!obj || obj.bytes > MAX_FILE || !FILE_TYPES.has(obj.contentType))
      throw new HrError('invalid', 'The file did not arrive, or is not a PDF or image up to 15 MB');
  }
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx
      .insert(hrDocument)
      .values({
        id,
        agencyId: a,
        userId,
        ...p.data,
        storageKey: uploadedKey ?? null,
        uploadedBy: actor.userId,
      });
    await recordAudit(tx, {
      agencyId: a,
      actorUserId: actor.userId,
      action: 'hr_document_added',
      subjectUserId: userId,
      refId: id,
      detail: { category: p.data.category },
    });
  });
  return { id };
}

/** A 60-second link to open an HR file. Audited as a reveal. */
export async function hrDocumentLink(
  db: Db,
  actor: Actor,
  userId: string,
  documentId: string,
): Promise<string> {
  const a = await gate(db, actor, 'hr:read', userId);
  const [d] = await db
    .select({ key: hrDocument.storageKey, title: hrDocument.title })
    .from(hrDocument)
    .where(
      and(eq(hrDocument.id, documentId), eq(hrDocument.agencyId, a), eq(hrDocument.userId, userId)),
    )
    .limit(1);
  if (!d?.key) throw new HrError('not_found', 'That file is not in the vault');
  await recordAudit(db, {
    agencyId: a,
    actorUserId: actor.userId,
    action: 'hr_revealed',
    subjectUserId: userId,
    refId: documentId,
    detail: { field: 'HR file' },
  });
  return signDocumentDownload(
    d.key,
    `${d.title.replace(/[^\w .-]+/g, '').slice(0, 80) || 'hr-file'}`,
  );
}

/** Remove an HR file: the row, then the object (a failed object delete is logged, never a reason to keep the row). */
export async function removeHrDocument(
  db: Db,
  actor: Actor,
  userId: string,
  documentId: string,
): Promise<void> {
  const a = await gate(db, actor, 'hr:write', userId);
  const [d] = await db
    .delete(hrDocument)
    .where(
      and(eq(hrDocument.id, documentId), eq(hrDocument.agencyId, a), eq(hrDocument.userId, userId)),
    )
    .returning({ key: hrDocument.storageKey });
  if (!d) throw new HrError('not_found', 'That file is not in the vault');
  await recordAudit(db, {
    agencyId: a,
    actorUserId: actor.userId,
    action: 'hr_document_removed',
    subjectUserId: userId,
    refId: documentId,
  });
  if (d.key)
    await deleteDocumentObject(d.key).catch(() =>
      console.error('[hr] file delete failed; the object stays until swept'),
    );
}

/** The owner gives or takes back an admin's HR access. Only an admin can hold it. */
export async function setHrAccess(
  db: Db,
  actor: Actor,
  userId: string,
  on: boolean,
): Promise<void> {
  const a = actor.agencyId;
  if (!a || !can(actor, 'hr:delegate', { type: 'hr', agencyId: a }))
    throw new HrError('forbidden', 'Only the owner can give HR vault access');
  const done = await db
    .update(membership)
    .set({ hrAccess: on, updatedAt: sql`now()` })
    .where(
      and(
        eq(membership.agencyId, a),
        eq(membership.userId, userId),
        eq(membership.role, 'admin'),
        isNull(membership.removedAt),
      ),
    )
    .returning({ id: membership.id });
  if (!done.length) throw new HrError('invalid', 'HR access is for the agency’s admins');
  await recordAudit(db, {
    agencyId: a,
    actorUserId: actor.userId,
    action: 'hr_access_changed',
    subjectUserId: userId,
    detail: { on },
  });
}
