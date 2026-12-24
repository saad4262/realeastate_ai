import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { integrationAccount, socialPage, type Db, type DbOrTx } from '@repo/db';
import { can, type Actor } from '../permissions';
import { IntegrationError, integrationResource } from '../integrations/accounts';
import { decryptToken, encryptToken, type TokenKeys } from '../integrations/crypto';
import { igCall } from '../integrations/instagram-oauth';
import { graphCall, metaClientFromEnv, type MetaClient } from '../integrations/meta-oauth';
import { isStubToken, stubEnabled } from '../integrations/oauth';
import { call, ProviderError, str, type Fetch } from '../integrations/provider-http';
import { withAccessToken } from '../integrations/tokens';
import { LINKEDIN_VERSION } from './publishers';

/**
 * The Pages a connection gives (ADR 0115, ADR 0118): which ones a connected account manages, choosing one, and letting
 * it go. Three kinds of row in `social_page`:
 *  - a Facebook Page — the agency's (owners and admins, `social:manage`; subscribed, so its messages reach Social
 *    inbox) or a person's own (`owner_user_id`; posting only, never subscribed, never in the inbox);
 *  - the agency's Instagram account (Instagram's own login), subscribed for the inbox — posting to it needs no row;
 *  - an agency LinkedIn Company Page (`urn:li:organization:{id}`), posted to with the Company Page connection's token.
 * Page tokens are fetched on the server and stored encrypted; none ever reaches a page or an action's result. Network
 * calls happen before any write.
 */

export class SocialError extends Error {
  constructor(readonly code: 'forbidden' | 'invalid' | 'not_connected' | 'not_found' | 'taken' | 'unavailable', message: string) {
    super(message);
    this.name = 'SocialError';
  }
}

export type SocialDeps = { keys: TokenKeys; client?: MetaClient | null; fetch?: Fetch; env?: NodeJS.ProcessEnv };

/** Whose Pages: the agency's, or the signed-in person's own. */
export type PageOwner = 'agency' | 'user';
export type PagePlatform = 'facebook' | 'instagram' | 'linkedin';

export type AvailablePage = {
  /** `<platform>:<the platform's id>` — what the Connect button sends back. */
  ref: string;
  platform: PagePlatform;
  name: string;
  /** Already chosen by this owner. */
  connected: boolean;
  /** The agency's only: another agency has it (one agency per Page for the inbox). */
  elsewhere: boolean;
};

type PageProvider = 'meta_pages' | 'instagram' | 'linkedin_org';
type Managed = { platform: PagePlatform; externalId: string; name: string; token: string | null; accountId: string };

const PAGE_PROVIDERS: Record<PageOwner, readonly PageProvider[]> = {
  agency: ['meta_pages', 'instagram', 'linkedin_org'],
  // A person's own: Facebook Pages. Their Instagram and LinkedIn profile post as the connection itself.
  user: ['meta_pages'],
};
const SOURCE_LABEL: Record<PageProvider, string> = { meta_pages: 'Facebook', instagram: 'Instagram', linkedin_org: 'LinkedIn' };
/** Company Page roles that may post (learn.microsoft.com, Posts API, 2026-12-15; the docs spell the content one both ways). */
const LINKEDIN_POSTING_ROLES = new Set(['ADMINISTRATOR', 'CONTENT_ADMINISTRATOR', 'CONTENT_ADMIN', 'DIRECT_SPONSORED_CONTENT_POSTER']);
const MAX_ORGS = 20;

export function metaClient(d: SocialDeps): MetaClient {
  const client = d.client === undefined ? metaClientFromEnv(d.env) : d.client;
  if (!client) throw new SocialError('unavailable', 'Facebook is not set up on this server (META_APP_ID, META_APP_SECRET)');
  return client;
}

/** May this person choose these Pages? The agency's: owners and admins. Their own: anyone who may post. */
function mayChoose(actor: Actor, owner: PageOwner): string {
  const agencyId = actor.agencyId;
  const ok =
    agencyId &&
    (owner === 'agency'
      ? can(actor, 'social:manage', { type: 'social', agencyId })
      : can(actor, 'social_post:create', { type: 'social_post', agencyId }) && can(actor, 'integration:use', integrationResource({ agencyId, ownerType: 'user', ownerId: actor.userId })));
  if (!ok) throw new SocialError('forbidden', owner === 'agency' ? 'Only an owner or admin chooses the agency’s Pages' : 'You may not post from this console');
  return agencyId!;
}

const ownerFilter = (owner: PageOwner, actor: Actor) => (owner === 'agency' ? isNull(socialPage.ownerUserId) : eq(socialPage.ownerUserId, actor.userId));

/** Everything the owner's connections manage; a connection that fails says so and the rest still list. */
async function managedPages(db: Db, actor: Actor, owner: PageOwner, agencyId: string, d: SocialDeps): Promise<{ pages: Managed[]; problems: string[] }> {
  const ownerId = owner === 'agency' ? agencyId : actor.userId;
  const accounts = await db
    .select({ id: integrationAccount.id, provider: integrationAccount.provider, externalAccountId: integrationAccount.externalAccountId, label: integrationAccount.externalAccountLabel })
    .from(integrationAccount)
    .where(and(eq(integrationAccount.agencyId, agencyId), eq(integrationAccount.ownerType, owner), eq(integrationAccount.ownerId, ownerId), inArray(integrationAccount.provider, [...PAGE_PROVIDERS[owner]])))
    .orderBy(integrationAccount.provider);
  if (!accounts.length) {
    throw new SocialError('not_connected', owner === 'agency' ? 'Connect the agency’s Facebook Pages, Instagram or LinkedIn Company Page first (Settings → Connectors)' : 'Connect your Facebook Pages first (Connectors)');
  }
  const pages: Managed[] = [];
  const problems: string[] = [];
  const fetchImpl = d.fetch ?? fetch;
  for (const a of accounts) {
    const provider = a.provider as PageProvider;
    try {
      const found = await withAccessToken(db, d.keys, actor, a.id, { env: d.env, fetch: d.fetch }, async (token): Promise<Managed[]> => {
        // ADR 0117: a connection made through the dev stub (INTEGRATIONS_STUB=1, never production) manages pretend Pages.
        if (isStubToken(token)) {
          if (!stubEnabled(d.env)) throw new SocialError('not_connected', `This ${SOURCE_LABEL[provider]} connection was made in test mode. Reconnect it.`);
          return stubPages(provider, agencyId, a.id);
        }
        if (provider === 'meta_pages') return facebookPages(metaClient(d), fetchImpl, token, a.id);
        if (provider === 'instagram') {
          if (!a.externalAccountId) throw new SocialError('not_connected', 'This Instagram connection has no account id. Reconnect it.');
          return [{ platform: 'instagram', externalId: a.externalAccountId, name: a.label ?? 'Instagram account', token: null, accountId: a.id }];
        }
        return linkedinOrgs(fetchImpl, token, a.id);
      });
      pages.push(...found);
    } catch (err) {
      const why = err instanceof SocialError || err instanceof IntegrationError || err instanceof ProviderError ? err.message : 'could not be reached';
      problems.push(`${SOURCE_LABEL[provider]}: ${why}`);
    }
  }
  return { pages, problems };
}

async function facebookPages(client: MetaClient, fetchImpl: Fetch, token: string, accountId: string): Promise<Managed[]> {
  const { json } = await graphCall(client, fetchImpl, 'Facebook', 'GET', '/me/accounts', token, { fields: 'id,name,access_token', limit: '100' });
  const data = Array.isArray(json?.data) ? (json.data as Record<string, unknown>[]) : [];
  return data.flatMap((p): Managed[] =>
    typeof p.id === 'string' && typeof p.access_token === 'string'
      ? [{ platform: 'facebook', externalId: p.id, name: typeof p.name === 'string' ? p.name.slice(0, 200) : 'A Page', token: p.access_token, accountId }]
      : [],
  );
}

/**
 * The Company Pages this member may post for (`organizationAcls` by role assignee, approved), named one by one — the
 * Development tier allows no batch reads. The docs show the URN as `organization` and as `organizationTarget`.
 */
export async function linkedinOrgs(fetchImpl: Fetch, token: string, accountId: string): Promise<Managed[]> {
  const headers = { authorization: `Bearer ${token}`, 'x-restli-protocol-version': '2.0.0', 'linkedin-version': LINKEDIN_VERSION };
  const { json } = await call(fetchImpl, 'LinkedIn', 'https://api.linkedin.com/rest/organizationAcls?q=roleAssignee&state=APPROVED&count=100', { method: 'GET', headers });
  const elements = Array.isArray(json?.elements) ? (json.elements as Record<string, unknown>[]) : [];
  const urns = [
    ...new Set(
      elements.flatMap((e) => {
        const urn = str(e.organization) ?? str(e.organizationTarget);
        return urn && /^urn:li:organization:\d+$/.test(urn) && LINKEDIN_POSTING_ROLES.has(String(e.role)) ? [urn] : [];
      }),
    ),
  ].slice(0, MAX_ORGS);
  return Promise.all(
    urns.map(async (urn): Promise<Managed> => {
      const id = urn.split(':').pop()!;
      let name = `Company Page ${id}`;
      try {
        const r = await call(fetchImpl, 'LinkedIn', `https://api.linkedin.com/rest/organizations/${id}`, { method: 'GET', headers });
        name = str(r.json?.localizedName)?.slice(0, 200) ?? name;
      } catch {
        // Only an ADMINISTRATOR may read the Page itself; a content admin still posts. Its number names it.
      }
      return { platform: 'linkedin', externalId: urn, name, token: null, accountId };
    }),
  );
}

/** Pretend Pages for the dev stub, ids unique to the agency so two test agencies never collide. */
function stubPages(provider: PageProvider, agencyId: string, accountId: string): Managed[] {
  const tag = agencyId.slice(0, 8);
  if (provider === 'meta_pages') {
    return [
      { platform: 'facebook', externalId: `stub-page-${tag}-1`, name: 'Test Page (stub)', token: `stub-page-${tag}-1`, accountId },
      { platform: 'facebook', externalId: `stub-page-${tag}-2`, name: 'Second test Page (stub)', token: `stub-page-${tag}-2`, accountId },
    ];
  }
  if (provider === 'instagram') return [{ platform: 'instagram', externalId: `stub-ig-${tag}`, name: '@test.agency.stub', token: null, accountId }];
  return [{ platform: 'linkedin', externalId: `urn:li:organization:9${parseInt(tag, 16) % 1_000_000}`, name: 'Test Company (stub)', token: null, accountId }];
}

const refOf = (p: { platform: string; externalId: string }) => `${p.platform}:${p.externalId}`;

export async function listAvailablePages(db: Db, actor: Actor, d: SocialDeps, owner: PageOwner = 'agency'): Promise<{ pages: AvailablePage[]; problems: string[] }> {
  const agencyId = mayChoose(actor, owner);
  const { pages, problems } = await managedPages(db, actor, owner, agencyId, d);
  if (!pages.length) return { pages: [], problems };
  const known = await db
    .select({ platform: socialPage.platform, externalId: socialPage.externalId, agencyId: socialPage.agencyId })
    .from(socialPage)
    .where(and(inArray(socialPage.externalId, pages.map((p) => p.externalId)), ownerFilter(owner, actor)));
  return {
    pages: pages.map((p) => {
      const row = known.find((k) => k.platform === p.platform && k.externalId === p.externalId);
      return { ref: refOf(p), platform: p.platform, name: p.name, connected: row?.agencyId === agencyId, elsewhere: Boolean(row && row.agencyId !== agencyId) };
    }),
    problems,
  };
}

/**
 * Choose one. The agency's Facebook Page and Instagram account are subscribed to their messages and comments first
 * (the inbox); a person's own Page and a Company Page are not. Storing the row is one statement.
 */
export async function connectPage(db: Db, actor: Actor, ref: string, d: SocialDeps, owner: PageOwner = 'agency'): Promise<{ id: string; platform: PagePlatform }> {
  const agencyId = mayChoose(actor, owner);
  const { pages } = await managedPages(db, actor, owner, agencyId, d);
  const page = pages.find((p) => refOf(p) === ref);
  if (!page) throw new SocialError('not_found', 'That Page is not one your connected accounts manage');
  const ownerUserId = owner === 'user' ? actor.userId : null;
  if (owner === 'agency') {
    const [taken] = await db.select({ agencyId: socialPage.agencyId }).from(socialPage).where(and(eq(socialPage.platform, page.platform), eq(socialPage.externalId, page.externalId), isNull(socialPage.ownerUserId))).limit(1);
    if (taken && taken.agencyId !== agencyId) throw new SocialError('taken', 'That account is connected to another agency on this platform');
  }

  // Network first, never inside a write. A stub has nothing to subscribe.
  let subscribedAt: Date | null = null;
  if (owner === 'agency' && page.platform === 'facebook') {
    if (page.token && !isStubToken(page.token)) {
      await graphCall(metaClient(d), d.fetch ?? fetch, 'Facebook', 'POST', `/${encodeURIComponent(page.externalId)}/subscribed_apps`, page.token, { subscribed_fields: 'messages,feed' });
    }
    subscribedAt = new Date();
  }
  if (owner === 'agency' && page.platform === 'instagram') {
    await withAccessToken(db, d.keys, actor, page.accountId, { env: d.env, fetch: d.fetch }, async (token) => {
      // shortcut: Instagram's webhooks setup page answered 404 on 2026-12-15; this is the subscribe call its messaging
      // pages show. Check on the first live connect (TEST-PLAN SP9).
      if (!isStubToken(token)) await igCall(d.fetch ?? fetch, 'Instagram', 'POST', '/me/subscribed_apps', token, { subscribed_fields: 'comments,messages' });
    });
    subscribedAt = new Date();
  }

  const id = randomUUID();
  const [kept] = await db
    .insert(socialPage)
    .values({
      id,
      agencyId,
      ownerUserId,
      integrationAccountId: page.accountId,
      platform: page.platform,
      externalId: page.externalId,
      name: page.name,
      pageTokenEnc: page.token ? encryptToken(page.token, { rowId: id, column: 'page_token' }, d.keys) : null,
      connectedBy: actor.userId,
      subscribedAt,
    })
    .onConflictDoNothing()
    .returning({ id: socialPage.id });
  if (kept) return { id: kept.id, platform: page.platform };

  // Already here (a second click): refresh its token and name, still this owner's.
  const [existing] = await db.select({ id: socialPage.id, agencyId: socialPage.agencyId }).from(socialPage).where(and(eq(socialPage.platform, page.platform), eq(socialPage.externalId, page.externalId), ownerFilter(owner, actor))).limit(1);
  if (!existing || existing.agencyId !== agencyId) throw new SocialError('taken', 'That account is connected to another agency on this platform');
  await db
    .update(socialPage)
    .set({
      name: page.name,
      integrationAccountId: page.accountId,
      pageTokenEnc: page.token ? encryptToken(page.token, { rowId: existing.id, column: 'page_token' }, d.keys) : null,
      subscribedAt: subscribedAt ?? undefined,
      updatedAt: sql`now()`,
    })
    .where(eq(socialPage.id, existing.id));
  return { id: existing.id, platform: page.platform };
}

export type ConnectedPage = { id: string; platform: PagePlatform; name: string; parentExternalId: string | null; subscribedAt: Date | null; createdAt: Date };

/** The owner's chosen Pages: the agency's (owners and admins) or the person's own. One statement. */
export async function listConnectedPages(db: DbOrTx, actor: Actor, owner: PageOwner = 'agency'): Promise<ConnectedPage[]> {
  if (!actor.agencyId) throw new SocialError('forbidden', 'Sign in to an agency first');
  if (owner === 'agency' && !can(actor, 'social:read', { type: 'social', agencyId: actor.agencyId })) throw new SocialError('forbidden', 'Only an owner or admin sees the agency’s Pages');
  const rows = await db
    .select({ id: socialPage.id, platform: socialPage.platform, name: socialPage.name, parentExternalId: socialPage.parentExternalId, subscribedAt: socialPage.subscribedAt, createdAt: socialPage.createdAt })
    .from(socialPage)
    .where(and(eq(socialPage.agencyId, actor.agencyId), ownerFilter(owner, actor)))
    .orderBy(socialPage.platform, socialPage.createdAt);
  return rows as ConnectedPage[];
}

/**
 * Let one go. The agency's: its messages go with it (the agency chose to stop collecting), the platform told to stop
 * sending first, best effort. A person's own: only that person.
 */
export async function disconnectPage(db: Db, actor: Actor, socialPageId: string, d: SocialDeps): Promise<{ removed: number }> {
  if (!actor.agencyId) throw new SocialError('forbidden', 'Sign in to an agency first');
  const [row] = await db.select().from(socialPage).where(and(eq(socialPage.id, socialPageId), eq(socialPage.agencyId, actor.agencyId))).limit(1);
  if (!row || (row.ownerUserId && row.ownerUserId !== actor.userId)) throw new SocialError('not_found', 'That Page is not connected');
  const agencyId = mayChoose(actor, row.ownerUserId ? 'user' : 'agency');
  if (!row.ownerUserId) {
    try {
      if (row.platform === 'facebook' && row.pageTokenEnc) {
        const token = decryptToken(row.pageTokenEnc, { rowId: row.id, column: 'page_token' }, d.keys);
        if (!isStubToken(token)) await graphCall(metaClient(d), d.fetch ?? fetch, 'Facebook', 'DELETE', `/${encodeURIComponent(row.externalId)}/subscribed_apps`, token);
      }
      if (row.platform === 'instagram' && row.integrationAccountId && !row.parentExternalId) {
        await withAccessToken(db, d.keys, actor, row.integrationAccountId, { env: d.env, fetch: d.fetch }, async (token) => {
          if (!isStubToken(token)) await igCall(d.fetch ?? fetch, 'Instagram', 'DELETE', '/me/subscribed_apps', token);
        });
      }
    } catch (err) {
      console.error('[social] could not unsubscribe; removing it here anyway', err instanceof Error ? err.message : err);
    }
  }
  // An agency Page row from before ADR 0118 may carry the Instagram account found through it: that goes too.
  const ids =
    row.platform === 'facebook' && !row.ownerUserId
      ? (await db.select({ id: socialPage.id }).from(socialPage).where(and(eq(socialPage.agencyId, agencyId), eq(socialPage.parentExternalId, row.externalId), isNull(socialPage.ownerUserId)))).map((r) => r.id).concat(row.id)
      : [row.id];
  const gone = await db.delete(socialPage).where(and(eq(socialPage.agencyId, agencyId), inArray(socialPage.id, ids))).returning({ id: socialPage.id });
  return { removed: gone.length };
}
