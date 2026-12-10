import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { adDestination, adEvent, type Db } from '@repo/db';
import { can, type Actor } from '../permissions';
import { decryptToken, encryptToken, type TokenKeys } from '../integrations/crypto';
import { META_GRAPH } from '../integrations/meta-oauth';
import type { Fetch } from '../integrations/provider-http';
import { SUSPENDED_AGENCY_IDS } from '../platform/access';
import { metaEmailHash, metaPhoneHash } from './hash';

/**
 * ADR 0116: an agency's own Meta Conversions API. Read 2026-12-10: `POST {graph}/{dataset}/events?access_token=` with
 * `data` (≤ 1,000 events, each event_name, event_time in Unix seconds — at most 7 days old, or the WHOLE request is
 * refused — action_source, event_id, user_data with hashed em/ph); Meta keeps the first of the same event_id and
 * event_name. The token is the agency's own system-user token from its Events Manager (no app review on our side).
 *
 * What goes: a `Lead` for each lead of the last 6 days (inside Meta's 7) whose contact recorded ad-audience consent
 * and has not opted out, once per destination (`ad_event`). Hashes only — never a name, a message or an address.
 * shortcut: action_source is `system_generated` (a CRM-made event); Meta's CRM guide pages that name the exact source
 * were not readable on 2026-12-10 — confirm in Events Manager → Test events (TEST-PLAN DM3) before going live.
 */

export const META_CAPI_KIND = 'meta_capi';
const WINDOW_DAYS = 6;
const BATCH = 500;
const TIMEOUT_MS = 10_000;

export class AdTechError extends Error {
  constructor(readonly code: 'forbidden' | 'invalid' | 'not_found', message: string) {
    super(message);
    this.name = 'AdTechError';
  }
}

function manager(actor: Actor): string {
  if (!actor.agencyId || !can(actor, 'adtech:manage', { type: 'adtech', agencyId: actor.agencyId })) {
    throw new AdTechError('forbidden', 'Only an owner or admin sets up the agency’s ad accounts');
  }
  return actor.agencyId;
}

export type MetaDestinationView = { datasetId: string; testEventCode: string | null; enabled: boolean; sent: number; refused: number; lastError: string | null };

/** The agency's Meta destination, without its token. One statement. */
export async function getMetaDestination(db: Db, actor: Actor): Promise<MetaDestinationView | null> {
  const agencyId = manager(actor);
  const [row] = await db.execute<{ dataset_id: string; test_event_code: string | null; enabled: boolean; sent: string; refused: string; last_error: string | null }>(sql`
    select d.dataset_id, d.test_event_code, d.enabled,
      (select count(*) from ad_event e where e.destination_id = d.id and e.status = 'sent') as sent,
      (select count(*) from ad_event e where e.destination_id = d.id and e.status = 'refused') as refused,
      (select e.error from ad_event e where e.destination_id = d.id and e.status = 'refused' order by e.created_at desc limit 1) as last_error
    from ad_destination d where d.agency_id = ${agencyId} and d.kind = ${META_CAPI_KIND}`);
  return row ? { datasetId: row.dataset_id, testEventCode: row.test_event_code, enabled: row.enabled, sent: Number(row.sent), refused: Number(row.refused), lastError: row.last_error } : null;
}

/** Set (or replace) the dataset, token and test code; `enabled: false` pauses sending. The token is stored encrypted. */
export async function saveMetaDestination(
  db: Db,
  actor: Actor,
  keys: TokenKeys,
  input: { datasetId: string; accessToken?: string | null; testEventCode?: string | null; enabled: boolean },
): Promise<void> {
  const agencyId = manager(actor);
  const datasetId = input.datasetId.trim();
  if (!/^\d{5,20}$/.test(datasetId)) throw new AdTechError('invalid', 'The dataset (pixel) ID is the number from Events Manager');
  const testEventCode = input.testEventCode?.trim() || null;
  if (testEventCode && !/^[A-Za-z0-9]{3,40}$/.test(testEventCode)) throw new AdTechError('invalid', 'The test event code is letters and numbers, as Events Manager shows it');
  const token = input.accessToken?.trim() || null;
  if (token && !/^[A-Za-z0-9_-]{20,1000}$/.test(token)) throw new AdTechError('invalid', 'That does not look like an access token from Events Manager');
  const [existing] = await db.select({ id: adDestination.id }).from(adDestination).where(and(eq(adDestination.agencyId, agencyId), eq(adDestination.kind, META_CAPI_KIND))).limit(1);
  if (existing) {
    await db
      .update(adDestination)
      .set({ datasetId, testEventCode, enabled: input.enabled, updatedAt: new Date(), ...(token ? { tokenEnc: encryptToken(token, { rowId: existing.id, column: 'access_token' }, keys) } : {}) })
      .where(eq(adDestination.id, existing.id));
    return;
  }
  if (!token) throw new AdTechError('invalid', 'Paste the access token from Events Manager');
  const id = randomUUID();
  await db.insert(adDestination).values({ id, agencyId, kind: META_CAPI_KIND, datasetId, testEventCode, enabled: input.enabled, tokenEnc: encryptToken(token, { rowId: id, column: 'access_token' }, keys), createdBy: actor.userId });
}

export type CapiReport = { destinations: number; sent: number; refused: number; failed: number };

type Due = { lead_id: string; created_at: string; email: string | null; phone: string | null };

/**
 * The tick: every enabled destination of an agency that is not suspended, its due leads, in batches. Network outside
 * any transaction; the rows that record the outcome are written after. A refused batch (4xx) is recorded refused —
 * Meta rejects the whole request, so it is never resent as is; a network or 5xx failure leaves it for the next tick.
 */
export async function sendDueMetaEvents(db: Db, keys: TokenKeys | null, deps: { fetch?: Fetch; now?: Date } = {}): Promise<CapiReport> {
  const report: CapiReport = { destinations: 0, sent: 0, refused: 0, failed: 0 };
  if (!keys) return report;
  const now = deps.now ?? new Date();
  const doFetch: Fetch = deps.fetch ?? fetch;
  const destinations = await db.execute<{ id: string; agency_id: string; dataset_id: string; token_enc: string; test_event_code: string | null }>(sql`
    select id, agency_id, dataset_id, token_enc, test_event_code from ad_destination
    where kind = ${META_CAPI_KIND} and enabled and agency_id not in ${SUSPENDED_AGENCY_IDS}`);
  for (const d of destinations) {
    report.destinations++;
    const due = await db.execute<Due>(sql`
      select l.id as lead_id, l.created_at, c.email, c.phone
      from lead l join contact c on c.id = l.contact_id
      where l.agency_id = ${d.agency_id} and l.created_at > ${now.toISOString()}::timestamptz - make_interval(days => ${WINDOW_DAYS})
        and c.ad_audience_consent_at is not null and c.email_opt_out_at is null and c.merged_into_id is null
        and not exists (select 1 from ad_event e where e.destination_id = ${d.id} and e.lead_id = l.id)
      order by l.created_at
      limit ${BATCH}`);
    const events = due.flatMap((r) => {
      const em = metaEmailHash(r.email);
      const ph = metaPhoneHash(r.phone);
      if (!em && !ph) return [];
      return [{ lead: r.lead_id, body: { event_name: 'Lead', event_time: Math.floor(new Date(r.created_at).getTime() / 1000), event_id: r.lead_id, action_source: 'system_generated', user_data: { ...(em ? { em: [em] } : {}), ...(ph ? { ph: [ph] } : {}) } } }];
    });
    if (!events.length) continue;
    let token: string;
    try {
      token = decryptToken(d.token_enc, { rowId: d.id, column: 'access_token' }, keys);
    } catch {
      report.failed += events.length;
      continue;
    }
    let status: 'sent' | 'refused' | null;
    let error: string | null = null;
    try {
      const res = await doFetch(`${META_GRAPH}/${encodeURIComponent(d.dataset_id)}/events?${new URLSearchParams({ access_token: token }).toString()}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ data: events.map((e) => e.body), ...(d.test_event_code ? { test_event_code: d.test_event_code } : {}) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) status = 'sent';
      else if (res.status >= 400 && res.status < 500) {
        status = 'refused';
        const j = (await res.json().catch(() => null)) as { error?: { message?: unknown } } | null;
        error = `Meta answered ${res.status}${typeof j?.error?.message === 'string' ? `: ${j.error.message.slice(0, 200)}` : ''}`;
      } else status = null;
    } catch {
      status = null;
    }
    if (!status) {
      report.failed += events.length;
      continue;
    }
    await db.insert(adEvent).values(events.map((e) => ({ agencyId: d.agency_id, destinationId: d.id, leadId: e.lead, status: status!, error }))).onConflictDoNothing();
    if (status === 'sent') report.sent += events.length;
    else report.refused += events.length;
  }
  return report;
}
