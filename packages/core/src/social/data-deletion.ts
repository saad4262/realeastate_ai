import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { integrationAccount, socialPage, type Db } from '@repo/db';

/**
 * ADR 0117 §7: Meta's data-deletion callback (developers.facebook.com, read 2026-12-15). Meta POSTs a form field
 * `signed_request` = `<signature>.<payload>`, both base64url; the signature is HMAC-SHA256 of the payload STRING under
 * the app secret; the payload holds `user_id`, the app-scoped id of the Facebook user who removed the app. We answer
 * JSON `{ url, confirmation_code }`.
 *
 * What we hold about that person: the agency's `meta_pages` connection they made (their name, their token). It is
 * deleted, and the Page tokens it handed out are cleared — the agency reconnects with someone else's login. The
 * messages people sent the agency's Pages are the agency's records, not this person's, and stay.
 * ADR 0118: Pages a person chose as their own go with their connection. Instagram's login has its own deletion
 * callback setting, signed with the Instagram app secret; its `user_id` is the Instagram account's, and only that
 * connection is deleted.
 */

const b64urlDecode = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

/** The payload when the signature is right, else null. Pure. */
export function parseSignedRequest(signedRequest: string, appSecret: string): { user_id: string } | null {
  const dot = signedRequest.indexOf('.');
  if (dot <= 0) return null;
  const sig = b64urlDecode(signedRequest.slice(0, dot));
  const payload = signedRequest.slice(dot + 1);
  const expected = createHmac('sha256', appSecret).update(payload).digest();
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null;
  try {
    const data = JSON.parse(b64urlDecode(payload).toString('utf8')) as { user_id?: unknown; algorithm?: unknown };
    if (typeof data.algorithm === 'string' && data.algorithm.toUpperCase() !== 'HMAC-SHA256') return null;
    return typeof data.user_id === 'string' && data.user_id ? { user_id: data.user_id } : null;
  } catch {
    return null;
  }
}

/** Delete what a Facebook user's grant left here. Returns a code to show them; nothing is kept to look it up by. */
export async function deleteMetaUserData(db: Db, facebookUserId: string, provider: 'meta_pages' | 'instagram' = 'meta_pages'): Promise<{ confirmationCode: string; connections: number }> {
  const connections = await db.transaction(async (tx) => {
    const accounts = await tx
      .select({ id: integrationAccount.id })
      .from(integrationAccount)
      .where(and(eq(integrationAccount.provider, provider), eq(integrationAccount.externalAccountId, facebookUserId)));
    if (!accounts.length) return 0;
    const ids = accounts.map((a) => a.id);
    await tx.delete(socialPage).where(and(inArray(socialPage.integrationAccountId, ids), isNotNull(socialPage.ownerUserId)));
    // The Page tokens first: deleting the account sets their link to null, and then they could not be found.
    await tx.update(socialPage).set({ pageTokenEnc: null }).where(inArray(socialPage.integrationAccountId, ids));
    await tx.delete(integrationAccount).where(inArray(integrationAccount.id, ids));
    return ids.length;
  });
  return { confirmationCode: randomBytes(9).toString('base64url'), connections };
}
