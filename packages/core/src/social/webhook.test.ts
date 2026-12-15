import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { metaVerifyChallenge, parseMetaWebhook, verifyMetaSignature } from './webhook';

const now = new Date('2026-12-10T00:00:00Z');

describe('verifyMetaSignature', () => {
  const body = '{"object":"page","entry":[]}';
  const sig = `sha256=${createHmac('sha256', 'app-secret').update(body).digest('hex')}`;
  it('accepts Meta\'s HMAC of the exact body, and nothing else', () => {
    expect(verifyMetaSignature(body, sig, 'app-secret')).toBe(true);
    expect(verifyMetaSignature(`${body} `, sig, 'app-secret')).toBe(false);
    expect(verifyMetaSignature(body, sig, 'other-secret')).toBe(false);
    expect(verifyMetaSignature(body, sig.replace('sha256=', 'sha1='), 'app-secret')).toBe(false);
    expect(verifyMetaSignature(body, 'sha256=zz', 'app-secret')).toBe(false);
    expect(verifyMetaSignature(body, null, 'app-secret')).toBe(false);
    expect(verifyMetaSignature(body, sig, '')).toBe(false);
  });
});

describe('metaVerifyChallenge', () => {
  const q = (s: string) => new URLSearchParams(s);
  it('echoes the challenge only for our token', () => {
    expect(metaVerifyChallenge(q('hub.mode=subscribe&hub.verify_token=t0k&hub.challenge=1158201444'), 't0k')).toBe('1158201444');
    expect(metaVerifyChallenge(q('hub.mode=subscribe&hub.verify_token=bad&hub.challenge=1'), 't0k')).toBeNull();
    expect(metaVerifyChallenge(q('hub.mode=unsubscribe&hub.verify_token=t0k&hub.challenge=1'), 't0k')).toBeNull();
    expect(metaVerifyChallenge(q('hub.mode=subscribe&hub.verify_token=t0k&hub.challenge=<script>'), 't0k')).toBeNull();
    expect(metaVerifyChallenge(q('hub.mode=subscribe&hub.verify_token=&hub.challenge=1'), undefined)).toBeNull();
  });
});

describe('parseMetaWebhook', () => {
  it('reads a Page message and a Page comment', () => {
    const events = parseMetaWebhook({
      object: 'page',
      entry: [{
        id: 'PAGE1', time: 1, messaging: [{ sender: { id: 'PSID9' }, recipient: { id: 'PAGE1' }, timestamp: 1765324800000, message: { mid: 'm_1', text: 'Thinking of selling my house in Bondi' } }],
        changes: [{ field: 'feed', value: { item: 'comment', verb: 'add', comment_id: 'c_1', post_id: 'p_1', message: 'Is this one still for sale?', from: { id: '77', name: 'James Smith' }, created_time: 1765324800 } }],
      }],
    }, now);
    expect(events).toEqual([
      { platform: 'facebook', accountId: 'PAGE1', kind: 'dm', externalId: 'm_1', senderId: 'PSID9', senderName: null, text: 'Thinking of selling my house in Bondi', sentAt: new Date(1765324800000) },
      { platform: 'facebook', accountId: 'PAGE1', kind: 'comment', externalId: 'c_1', senderId: '77', senderName: 'James Smith', text: 'Is this one still for sale?', sentAt: new Date(1765324800000) },
    ]);
  });

  it('never stores the Page\'s own words, edits, deletes or text-less attachments', () => {
    const events = parseMetaWebhook({
      object: 'page',
      entry: [{
        id: 'PAGE1',
        messaging: [
          { sender: { id: 'PAGE1' }, message: { mid: 'm_echo', text: 'Thanks!', is_echo: true } },
          { sender: { id: 'PAGE1' }, message: { mid: 'm_self', text: 'Our own' } },
          { sender: { id: 'PSID9' }, message: { mid: 'm_img' } },
          { sender: { id: 'PSID9' }, read: { watermark: 1 } },
        ],
        changes: [
          { field: 'feed', value: { item: 'comment', verb: 'edited', comment_id: 'c_2', message: 'x', from: { id: '77' } } },
          { field: 'feed', value: { item: 'comment', verb: 'add', comment_id: 'c_3', message: 'Reply from us', from: { id: 'PAGE1' } } },
          { field: 'feed', value: { item: 'reaction', verb: 'add', from: { id: '77' } } },
        ],
      }],
    }, now);
    expect(events).toEqual([]);
  });

  it('reads Instagram the same way, and refuses what is not Meta\'s', () => {
    const ig = parseMetaWebhook({ object: 'instagram', entry: [{ id: 'IG1', time: 1765324800, changes: [{ field: 'comments', value: { id: 'ig_c', text: 'Price?', from: { id: 'igu', username: 'jsmith' }, media: { id: 'med' } } }], messaging: [{ sender: { id: 'igu' }, timestamp: 1765324800000, message: { mid: 'ig_m', text: 'Selling soon' } }] }] }, now);
    expect(ig.map((e) => [e.platform, e.kind, e.externalId, e.senderName])).toEqual([['instagram', 'dm', 'ig_m', null], ['instagram', 'comment', 'ig_c', 'jsmith']]);
    // ADR 0118: Instagram's own login — the change sits on the entry itself.
    const flat = parseMetaWebhook({ object: 'instagram', entry: [{ id: 'IG1', time: 1765324800, field: 'comments', value: { id: 'ig_c2', text: 'Still available?', from: { id: 'igu', username: 'jsmith' } } }] }, now);
    expect(flat.map((e) => [e.accountId, e.kind, e.externalId, e.text])).toEqual([['IG1', 'comment', 'ig_c2', 'Still available?']]);
    expect(parseMetaWebhook({ object: 'whatsapp_business_account', entry: [] }, now)).toEqual([]);
    expect(parseMetaWebhook('nope', now)).toEqual([]);
    expect(parseMetaWebhook({ object: 'page', entry: [{ id: 'P', messaging: [{ sender: { id: 'x' }, message: { mid: 'm', text: 'a'.repeat(9000) } }] }] }, now)[0]!.text.length).toBe(4000);
  });
});
