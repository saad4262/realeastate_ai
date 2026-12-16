import { sql } from 'drizzle-orm';
import type { Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { googleEmailHash, googlePhoneHash } from './hash';
import { AdTechError } from './meta-capi';
import { requireExportWindow } from '../exports/verify';
import { recordAudit } from '../audit';

/**
 * ADR 0116: the agency's Google Customer Match list, as the file Google Ads takes (read 2026-12-10: headers in English,
 * exactly "Email" and "Phone"; values hashed with SHA-256 after Google's normalisation — or Google hashes plain text,
 * which we never send). Only contacts who recorded ad-audience consent and have not opted out. The agency uploads it
 * in Google Ads and ticks that the data was collected under Google's Customer Match policies.
 * shortcut: a download, not the API — Google now points new integrations at its Data Manager API, which needs the
 * agency's own Google Ads authorisation; wire it when an agency asks for a list kept in sync.
 */
export async function googleCustomerMatchCsv(db: Db, actor: Actor, now = new Date()): Promise<{ csv: string; rows: number }> {
  if (!actor.agencyId || !can(actor, 'adtech:manage', { type: 'adtech', agencyId: actor.agencyId })) {
    throw new AdTechError('forbidden', 'Only an owner or admin downloads the agency’s ad audience');
  }
  // A bulk download of people's details, hashed or not: the same emailed code as every export (ADR 0108).
  await requireExportWindow(db, actor, now);
  const contacts = await db.execute<{ email: string | null; phone: string | null }>(sql`
    select c.email, c.phone from contact c
    where c.agency_id = ${actor.agencyId} and c.ad_audience_consent_at is not null and c.email_opt_out_at is null
      and c.merged_into_id is null and c.archived_at is null`);
  const lines = ['Email,Phone'];
  for (const c of contacts) {
    const email = googleEmailHash(c.email);
    const phone = googlePhoneHash(c.phone);
    if (email || phone) lines.push(`${email ?? ''},${phone ?? ''}`);
  }
  await recordAudit(db, { agencyId: actor.agencyId, actorUserId: actor.userId, action: 'data_exported', detail: { dataset: 'google_customer_match', rows: lines.length - 1 } });
  return { csv: `${lines.join('\n')}\n`, rows: lines.length - 1 };
}
