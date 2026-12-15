import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseSignedRequest } from './data-deletion';

/** ADR 0117 §7: Meta's data-deletion `signed_request` — only a request signed with our app secret is believed. */

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function signed(payload: object, secret: string): string {
  const body = b64url(JSON.stringify(payload));
  return `${b64url(createHmac('sha256', secret).update(body).digest())}.${body}`;
}

describe('parseSignedRequest', () => {
  const payload = { algorithm: 'HMAC-SHA256', expires: 1, issued_at: 1, user_id: '218471' };
  it('reads the user id when the signature is ours', () => {
    expect(parseSignedRequest(signed(payload, 'app-secret'), 'app-secret')).toEqual({ user_id: '218471' });
  });
  it('refuses another secret, a changed payload, another algorithm, or no user', () => {
    expect(parseSignedRequest(signed(payload, 'other'), 'app-secret')).toBeNull();
    const [sig] = signed(payload, 'app-secret').split('.');
    expect(parseSignedRequest(`${sig}.${b64url(JSON.stringify({ ...payload, user_id: '1' }))}`, 'app-secret')).toBeNull();
    expect(parseSignedRequest(signed({ ...payload, algorithm: 'none' }, 'app-secret'), 'app-secret')).toBeNull();
    expect(parseSignedRequest(signed({ algorithm: 'HMAC-SHA256' }, 'app-secret'), 'app-secret')).toBeNull();
    expect(parseSignedRequest('garbage', 'app-secret')).toBeNull();
  });
});
