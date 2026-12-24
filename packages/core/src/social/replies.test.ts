import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import { encryptToken, tokenKeysFromEnv } from '../integrations/crypto';
import { fakeFetch } from '../integrations/fake-fetch';
import { appSecretProof } from '../integrations/meta-oauth';
import type { Actor } from '../permissions';
import { deliverSocialReply, replyMode, SOCIAL_REPLY_WINDOW_MS } from './replies';

/** ADR 0135: when a sender may be answered, and the one call to Meta — against a scripted Meta, never the network. */

const now = new Date('2026-12-24T10:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);

describe('replyMode', () => {
  it('a DM inside 24 hours of their last message is answered as a DM', () => {
    expect(replyMode({ platform: 'facebook', kind: 'dm', sentAt: ago(SOCIAL_REPLY_WINDOW_MS - 60_000) }, now)).toEqual({ ok: true, kind: 'dm' });
    expect(replyMode({ platform: 'instagram', kind: 'dm', sentAt: ago(1000) }, now)).toEqual({ ok: true, kind: 'dm' });
  });

  it('a DM older than Meta’s 24-hour window is refused before any call, with why', () => {
    const r = replyMode({ platform: 'facebook', kind: 'dm', sentAt: ago(SOCIAL_REPLY_WINDOW_MS + 60_000) }, now);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.why).toMatch(/24 hours/);
  });

  it('an Instagram comment is answered under it; a Facebook comment is answered on Facebook', () => {
    expect(replyMode({ platform: 'instagram', kind: 'comment', sentAt: ago(10 * SOCIAL_REPLY_WINDOW_MS) }, now)).toEqual({ ok: true, kind: 'comment' });
    const fb = replyMode({ platform: 'facebook', kind: 'comment', sentAt: ago(1000) }, now);
    expect(fb.ok).toBe(false);
    expect(!fb.ok && fb.why).toMatch(/on Facebook/);
  });

  it('nobody has written: nothing to answer', () => {
    expect(replyMode(null, now).ok).toBe(false);
  });
});

describe('deliverSocialReply — Facebook', () => {
  const keys = tokenKeysFromEnv({ INTEGRATION_TOKEN_KEY: randomBytes(32).toString('base64') } as NodeJS.ProcessEnv)!;
  const actor: Actor = { userId: 'u1', agencyId: 'a1', membershipRole: 'owner' };
  const db = {} as Db; // the Facebook path reads nothing: its Page token is on the row it is handed
  const page = (token: string | null) => ({ id: 'row-1', externalId: 'PAGE1', tokenEnc: token ? encryptToken(token, { rowId: 'row-1', column: 'page_token' }, keys) : null, accountId: null });
  const client = { appId: 'app', appSecret: 'secret' };

  it('a DM goes to /{page}/messages as RESPONSE to their page-scoped id, the secret proved, and returns Meta’s id', async () => {
    const meta = fakeFetch([{ status: 200, body: { recipient_id: 'PSID9', message_id: 'm_1' } }]);
    const id = await deliverSocialReply(db, actor, { keys, client, fetch: meta.impl }, { platform: 'facebook', kind: 'dm', recipient: 'PSID9', commentId: 'x', page: page('PAGE_TOKEN'), text: 'Yes, Saturday 10am works.' });
    expect(id).toBe('m_1');
    expect(meta.calls).toHaveLength(1);
    const c = meta.calls[0]!;
    expect(c.method).toBe('POST');
    expect(c.url).toBe('https://graph.facebook.com/v27.0/PAGE1/messages');
    expect(Object.fromEntries(new URLSearchParams(c.body))).toEqual({
      recipient: JSON.stringify({ id: 'PSID9' }),
      messaging_type: 'RESPONSE',
      message: JSON.stringify({ text: 'Yes, Saturday 10am works.' }),
      access_token: 'PAGE_TOKEN',
      appsecret_proof: appSecretProof('PAGE_TOKEN', 'secret'),
    });
  });

  it('Meta’s refusal comes back as an error (the row is then marked failed by the caller)', async () => {
    const meta = fakeFetch([{ status: 400, body: { error: { message: 'This message is sent outside of allowed window.', code: 10 } } }]);
    await expect(deliverSocialReply(db, actor, { keys, client, fetch: meta.impl }, { platform: 'facebook', kind: 'dm', recipient: 'P', commentId: 'x', page: page('T'), text: 'hi' })).rejects.toThrow();
  });

  it('a stub connection (dev) sends nothing; a Page with no token asks to reconnect', async () => {
    const meta = fakeFetch([]);
    expect(await deliverSocialReply(db, actor, { keys, client, fetch: meta.impl }, { platform: 'facebook', kind: 'dm', recipient: 'P', commentId: 'x', page: page('stub-page'), text: 'hi' })).toMatch(/^stub-/);
    expect(meta.calls).toHaveLength(0);
    await expect(deliverSocialReply(db, actor, { keys, client, fetch: meta.impl }, { platform: 'facebook', kind: 'dm', recipient: 'P', commentId: 'x', page: page(null), text: 'hi' })).rejects.toThrow(/connecting again/);
  });
});
