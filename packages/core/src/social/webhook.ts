import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

/**
 * Meta's webhooks for the agency's own Pages (ADR 0115). Pure: the route verifies, this parses, `ingestSocialEvents`
 * stores. Read from developers.facebook.com 2026-12-10:
 * - verification: GET with hub.mode=subscribe, hub.verify_token (ours), hub.challenge (echo it back);
 * - every POST carries `X-Hub-Signature-256: sha256=<HMAC-SHA256 of the raw body under the app secret>`;
 * - a Page's messages: `{object:'page', entry:[{id, messaging:[{sender:{id}, recipient:{id}, timestamp, message:{mid,text}}]}]}`;
 * - a Page's comments: `entry[].changes[]` with `field:'feed'`, `value:{item:'comment', verb:'add', comment_id, message, from:{id,name}, created_time}`.
 * shortcut: Instagram's payloads (object 'instagram', `messaging` as above and `changes[].field:'comments'` with
 * `value:{id,text,from:{id,username}}`) are parsed the way Meta's Messenger and Page docs describe their siblings — the
 * Instagram fields page was not reachable on 2026-12-10. Unknown shapes are skipped, never guessed. Check against the
 * first live Instagram delivery (TEST-PLAN DL8) and adjust here.
 */

/** The signature is over the exact bytes received: verify before parsing. Constant time. */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header?.startsWith('sha256=') || !appSecret) return false;
  const expected = createHmac('sha256', appSecret).update(rawBody, 'utf8').digest();
  let given: Buffer;
  try {
    given = Buffer.from(header.slice('sha256='.length), 'hex');
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** The GET handshake: the challenge to echo, or null to refuse. */
export function metaVerifyChallenge(params: URLSearchParams, verifyToken: string | undefined): string | null {
  const token = verifyToken?.trim();
  if (!token || params.get('hub.mode') !== 'subscribe' || params.get('hub.verify_token') !== token) return null;
  const challenge = params.get('hub.challenge');
  return challenge && /^[\w-]{1,200}$/.test(challenge) ? challenge : null;
}

export type SocialPlatform = 'facebook' | 'instagram';

export type SocialEvent = {
  platform: SocialPlatform;
  /** The Page or Instagram account it was sent to (entry.id). */
  accountId: string;
  kind: 'dm' | 'comment';
  externalId: string;
  senderId: string;
  senderName: string | null;
  text: string;
  sentAt: Date;
};

const id = z.union([z.string(), z.number()]).transform(String);
const messaging = z.object({
  sender: z.object({ id }),
  recipient: z.object({ id }).optional(),
  timestamp: z.number().optional(),
  message: z.object({ mid: z.string(), text: z.string().optional(), is_echo: z.boolean().optional() }).optional(),
});
const change = z.object({ field: z.string(), value: z.record(z.unknown()) });
const entry = z.object({ id, time: z.number().optional(), messaging: z.array(z.unknown()).optional(), changes: z.array(z.unknown()).optional(), field: z.string().optional(), value: z.unknown().optional() });
const envelope = z.object({ object: z.string(), entry: z.array(z.unknown()) });

const MAX_TEXT = 4000;

/** Seconds or milliseconds since 1970, or an ISO string, as a Date; else `fallback`. */
function when(v: unknown, fallback: Date): Date {
  if (typeof v === 'number' && Number.isFinite(v)) return new Date(v < 1e12 ? v * 1000 : v);
  if (typeof v === 'string') {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return when(n, fallback);
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return fallback;
}

const textOf = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, MAX_TEXT) : null);

/**
 * What people wrote to the Pages, as rows to store. Never the Page's own words: echoes, and anything sent by the
 * account itself, are skipped; so are attachments with no text, edits and deletes. A body that is not Meta's shape
 * gives nothing.
 */
export function parseMetaWebhook(body: unknown, now = new Date()): SocialEvent[] {
  const env = envelope.safeParse(body);
  if (!env.success) return [];
  const platform: SocialPlatform | null = env.data.object === 'page' ? 'facebook' : env.data.object === 'instagram' ? 'instagram' : null;
  if (!platform) return [];
  const out: SocialEvent[] = [];
  for (const rawEntry of env.data.entry) {
    const e = entry.safeParse(rawEntry);
    if (!e.success) continue;
    const accountId = e.data.id;
    for (const raw of e.data.messaging ?? []) {
      const m = messaging.safeParse(raw);
      const text = m.success ? textOf(m.data.message?.text) : null;
      if (!m.success || !m.data.message || m.data.message.is_echo || !text || m.data.sender.id === accountId) continue;
      out.push({ platform, accountId, kind: 'dm', externalId: m.data.message.mid, senderId: m.data.sender.id, senderName: null, text, sentAt: when(m.data.timestamp, now) });
    }
    // ADR 0118: Instagram's own login puts one change straight on the entry (`field`, `value`), not in `changes[]`.
    const changes = e.data.changes ?? (e.data.field ? [{ field: e.data.field, value: e.data.value }] : []);
    for (const raw of changes) {
      const c = change.safeParse(raw);
      if (!c.success) continue;
      const v = c.data.value;
      const from = (v.from ?? null) as { id?: unknown; name?: unknown; username?: unknown } | null;
      const senderId = from && (typeof from.id === 'string' || typeof from.id === 'number') ? String(from.id) : null;
      if (!senderId || senderId === accountId) continue;
      if (platform === 'facebook' && c.data.field === 'feed' && v.item === 'comment' && v.verb === 'add') {
        const text = textOf(v.message);
        const commentId = typeof v.comment_id === 'string' ? v.comment_id : null;
        if (text && commentId) out.push({ platform, accountId, kind: 'comment', externalId: commentId, senderId, senderName: textOf(from?.name), text, sentAt: when(v.created_time, now) });
      } else if (platform === 'instagram' && c.data.field === 'comments') {
        const text = textOf(v.text);
        const commentId = typeof v.id === 'string' ? v.id : null;
        if (text && commentId) out.push({ platform, accountId, kind: 'comment', externalId: commentId, senderId, senderName: textOf(from?.username), text, sentAt: when(v.timestamp ?? e.data.time, now) });
      }
    }
  }
  return out;
}
