import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { integrationAccount, socialPage, type Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { IntegrationError } from '../integrations/accounts';
import { tokensForUse } from '../integrations/accounts';
import { decryptToken, encryptToken, type TokenKeys } from '../integrations/crypto';
import { graphCall, metaClientFromEnv, type MetaClient } from '../integrations/meta-oauth';
import { isStubToken, stubEnabled } from '../integrations/oauth';
import type { Fetch } from '../integrations/provider-http';

/**
 * The agency's Pages (ADR 0115): which ones the connected Facebook account manages, connecting one (and the Instagram
 * account linked to it), and disconnecting. Owners and admins (`social:manage`). Page tokens are fetched on the server
 * and stored encrypted; none ever reaches a page or an action's result. Network calls happen before any write.
 */

export class SocialError extends Error {
  constructor(readonly code: 'forbidden' | 'not_connected' | 'not_found' | 'taken' | 'unavailable', message: string) {
    super(message);
    this.name = 'SocialError';
  }
}

export type SocialDeps = { keys: TokenKeys; client?: MetaClient | null; fetch?: Fetch };

export type AvailablePage = {
  id: string;
  name: string;
  instagram: { id: string; username: string | null } | null;
  /** Connected to this agency already. */
  connected: boolean;
  /** Connected to another agency: it cannot be connected here. */
  elsewhere: boolean;
};

type ManagedPage = { id: string; name: string; token: string; instagram: { id: string; username: string | null } | null };

function deps(d: SocialDeps) {
  const client = d.client === undefined ? metaClientFromEnv() : d.client;
  if (!client) throw new SocialError('unavailable', 'Facebook is not set up on this server (META_APP_ID, META_APP_SECRET)');
  return { client, fetchImpl: d.fetch ?? fetch };
}

function mayManage(actor: Actor): string {
  if (!actor.agencyId || !can(actor, 'social:manage', { type: 'social', agencyId: actor.agencyId })) {
    throw new SocialError('forbidden', 'Only an owner or admin connects the agency’s Pages');
  }
  return actor.agencyId;
}

/** The Pages the agency's connected Facebook account manages, with their tokens (server only). */
async function managedPages(db: Db, actor: Actor, agencyId: string, d: SocialDeps): Promise<{ pages: ManagedPage[]; accountId: string }> {
  const [account] = await db
    .select({ id: integrationAccount.id })
    .from(integrationAccount)
    .where(and(eq(integrationAccount.agencyId, agencyId), eq(integrationAccount.provider, 'meta_pages'), eq(integrationAccount.ownerType, 'agency'), eq(integrationAccount.ownerId, agencyId)))
    .limit(1);
  if (!account) throw new SocialError('not_connected', 'Connect the agency’s Facebook account first (Settings → Connectors)');
  let token: string;
  try {
    ({ accessToken: token } = await tokensForUse(db, d.keys, actor, account.id));
  } catch (err) {
    throw new SocialError('not_connected', err instanceof IntegrationError ? err.message : 'The Facebook connection could not be read');
  }
  // ADR 0117: a connection made through the dev stub (INTEGRATIONS_STUB=1, never production) manages two pretend Pages.
  if (isStubToken(token)) {
    if (!stubEnabled()) throw new SocialError('not_connected', 'This Facebook connection was made in test mode. Reconnect it.');
    return { pages: stubPages(agencyId), accountId: account.id };
  }
  const { client, fetchImpl } = deps(d);
  const { json } = await graphCall(client, fetchImpl, 'Facebook', 'GET', '/me/accounts', token, { fields: 'id,name,access_token,instagram_business_account{id,username}', limit: '100' });
  const data = Array.isArray(json?.data) ? (json.data as Record<string, unknown>[]) : [];
  const pages = data.flatMap((p): ManagedPage[] => {
    if (typeof p.id !== 'string' || typeof p.access_token !== 'string') return [];
    const ig = p.instagram_business_account as { id?: unknown; username?: unknown } | undefined;
    return [{
      id: p.id,
      name: typeof p.name === 'string' ? p.name.slice(0, 200) : 'A Page',
      token: p.access_token,
      instagram: ig && typeof ig.id === 'string' ? { id: ig.id, username: typeof ig.username === 'string' ? ig.username : null } : null,
    }];
  });
  return { pages, accountId: account.id };
}

/** Two pretend Pages per agency (one with Instagram), ids unique to the agency so two test agencies never collide. */
function stubPages(agencyId: string): ManagedPage[] {
  const tag = agencyId.slice(0, 8);
  return [
    { id: `stub-page-${tag}-1`, name: 'Test Page (stub)', token: `stub-page-${tag}-1`, instagram: { id: `stub-ig-${tag}-1`, username: 'test.agency.stub' } },
    { id: `stub-page-${tag}-2`, name: 'Second test Page (stub)', token: `stub-page-${tag}-2`, instagram: null },
  ];
}

export async function listAvailablePages(db: Db, actor: Actor, d: SocialDeps): Promise<AvailablePage[]> {
  const agencyId = mayManage(actor);
  const { pages } = await managedPages(db, actor, agencyId, d);
  if (!pages.length) return [];
  const known = await db
    .select({ externalId: socialPage.externalId, agencyId: socialPage.agencyId })
    .from(socialPage)
    .where(and(eq(socialPage.platform, 'facebook'), inArray(socialPage.externalId, pages.map((p) => p.id))));
  return pages.map((p) => {
    const row = known.find((k) => k.externalId === p.id);
    return { id: p.id, name: p.name, instagram: p.instagram, connected: row?.agencyId === agencyId, elsewhere: Boolean(row && row.agencyId !== agencyId) };
  });
}

/**
 * Connect one Page (and its Instagram account, when it has one): subscribe the app to the Page's messages and
 * comments, then store both rows with the Page's token. Instagram's webhooks are the app's own setting in Meta's
 * dashboard, so there is nothing to subscribe for it here.
 */
export async function connectPage(db: Db, actor: Actor, pageId: string, d: SocialDeps): Promise<{ facebook: string; instagram: string | null }> {
  const agencyId = mayManage(actor);
  const { pages, accountId } = await managedPages(db, actor, agencyId, d);
  const page = pages.find((p) => p.id === pageId);
  if (!page) throw new SocialError('not_found', 'That Page is not one the connected Facebook account manages');
  const [taken] = await db.select({ agencyId: socialPage.agencyId }).from(socialPage).where(and(eq(socialPage.platform, 'facebook'), eq(socialPage.externalId, page.id))).limit(1);
  if (taken && taken.agencyId !== agencyId) throw new SocialError('taken', 'That Page is connected to another agency on this platform');

  // Network first, never inside the transaction. A stub Page has nothing to subscribe.
  if (!isStubToken(page.token)) {
    const { client, fetchImpl } = deps(d);
    await graphCall(client, fetchImpl, 'Facebook', 'POST', `/${encodeURIComponent(page.id)}/subscribed_apps`, page.token, { subscribed_fields: 'messages,feed' });
  }
  const now = new Date();
  return db.transaction(async (tx) => {
    const put = async (row: { platform: 'facebook' | 'instagram'; externalId: string; parent: string | null; name: string; subscribedAt: Date | null }) => {
      const id = randomUUID();
      const [kept] = await tx
        .insert(socialPage)
        .values({ id, agencyId, integrationAccountId: accountId, platform: row.platform, externalId: row.externalId, parentExternalId: row.parent, name: row.name, pageTokenEnc: encryptToken(page.token, { rowId: id, column: 'page_token' }, d.keys), connectedBy: actor.userId, subscribedAt: row.subscribedAt })
        .onConflictDoNothing({ target: [socialPage.platform, socialPage.externalId] })
        .returning({ id: socialPage.id });
      if (kept) return kept.id;
      // Already here (a second click): refresh its token and name, still this agency's only.
      const [existing] = await tx.select({ id: socialPage.id, agencyId: socialPage.agencyId }).from(socialPage).where(and(eq(socialPage.platform, row.platform), eq(socialPage.externalId, row.externalId))).limit(1);
      if (!existing || existing.agencyId !== agencyId) throw new SocialError('taken', 'That account is connected to another agency on this platform');
      await tx.update(socialPage).set({ name: row.name, integrationAccountId: accountId, pageTokenEnc: encryptToken(page.token, { rowId: existing.id, column: 'page_token' }, d.keys), subscribedAt: row.subscribedAt ?? undefined, updatedAt: now }).where(eq(socialPage.id, existing.id));
      return existing.id;
    };
    const facebook = await put({ platform: 'facebook', externalId: page.id, parent: null, name: page.name, subscribedAt: now });
    const instagram = page.instagram ? await put({ platform: 'instagram', externalId: page.instagram.id, parent: page.id, name: page.instagram.username ? `@${page.instagram.username}` : `${page.name} (Instagram)`, subscribedAt: null }) : null;
    return { facebook, instagram };
  });
}

export type ConnectedPage = { id: string; platform: 'facebook' | 'instagram'; name: string; parentExternalId: string | null; subscribedAt: Date | null; createdAt: Date };

/** The agency's connected Pages. Owners and admins; one statement. */
export async function listConnectedPages(db: Db, actor: Actor): Promise<ConnectedPage[]> {
  if (!actor.agencyId || !can(actor, 'social:read', { type: 'social', agencyId: actor.agencyId })) throw new SocialError('forbidden', 'Only an owner or admin sees the agency’s Pages');
  const rows = await db
    .select({ id: socialPage.id, platform: socialPage.platform, name: socialPage.name, parentExternalId: socialPage.parentExternalId, subscribedAt: socialPage.subscribedAt, createdAt: socialPage.createdAt })
    .from(socialPage)
    .where(eq(socialPage.agencyId, actor.agencyId))
    .orderBy(socialPage.createdAt);
  return rows as ConnectedPage[];
}

/**
 * Disconnect a Page (with its Instagram account) or one Instagram account. Its messages go with it: the agency
 * chose to stop collecting from that Page. Meta is told to stop sending first, best effort.
 */
export async function disconnectPage(db: Db, actor: Actor, socialPageId: string, d: SocialDeps): Promise<{ removed: number }> {
  const agencyId = mayManage(actor);
  const [row] = await db.select().from(socialPage).where(and(eq(socialPage.id, socialPageId), eq(socialPage.agencyId, agencyId))).limit(1);
  if (!row) throw new SocialError('not_found', 'That Page is not connected');
  if (row.platform === 'facebook' && row.pageTokenEnc) {
    try {
      const { client, fetchImpl } = deps(d);
      const token = decryptToken(row.pageTokenEnc, { rowId: row.id, column: 'page_token' }, d.keys);
      if (!isStubToken(token)) await graphCall(client, fetchImpl, 'Facebook', 'DELETE', `/${encodeURIComponent(row.externalId)}/subscribed_apps`, token);
    } catch (err) {
      console.error('[social] could not unsubscribe the Page; removing it here anyway', err instanceof Error ? err.message : err);
    }
  }
  const ids = row.platform === 'facebook'
    ? (await db.select({ id: socialPage.id }).from(socialPage).where(and(eq(socialPage.agencyId, agencyId), eq(socialPage.parentExternalId, row.externalId)))).map((r) => r.id).concat(row.id)
    : [row.id];
  const gone = await db.delete(socialPage).where(and(eq(socialPage.agencyId, agencyId), inArray(socialPage.id, ids))).returning({ id: socialPage.id });
  return { removed: gone.length };
}
