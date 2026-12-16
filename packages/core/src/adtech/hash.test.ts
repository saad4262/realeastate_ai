import { describe, expect, it } from 'vitest';
import { googleEmailHash, googlePhoneHash, intlPhoneDigits, metaEmailHash, metaPhoneHash, sha256Hex } from './hash';

describe('ad-platform hashing (ADR 0116)', () => {
  it('matches Meta\'s own documented examples', () => {
    // developers.facebook.com, customer information parameters: em and ph examples.
    expect(metaEmailHash('  John_Smith@gmail.com ')).toBe('62a14e44f765419d10fea99367361a727c12365e2520f32218d505ed9aa0f62f');
    expect(sha256Hex('16505551212')).toBe('e323ec626319ca94ee8bff2e4c87cf613be6ea19919ed1364124e16807ab3176');
    expect(metaPhoneHash('+1 (650) 555-1212')).toBe('e323ec626319ca94ee8bff2e4c87cf613be6ea19919ed1364124e16807ab3176');
  });

  it('reads Australian numbers in their usual shapes, and refuses a number with no knowable country', () => {
    for (const p of ['0412 345 678', '+61 412 345 678', '+61 (0)412 345 678', '412345678', '(03) 9555 1234']) {
      expect(intlPhoneDigits(p)).toMatch(/^61[2-478]\d{8}$/);
    }
    expect(intlPhoneDigits('0412 345 678')).toBe('61412345678');
    expect(intlPhoneDigits('+44 20 7946 0958')).toBe('442079460958');
    expect(intlPhoneDigits('650 555 1212')).toBeNull();
    expect(intlPhoneDigits('123')).toBeNull();
    expect(intlPhoneDigits('')).toBeNull();
  });

  it('Google: gmail dots go, the phone keeps its "+", other domains keep their dots', () => {
    expect(googleEmailHash('J.O.Smith@GMail.com')).toBe(sha256Hex('josmith@gmail.com'));
    expect(googleEmailHash('j.smith@googlemail.com')).toBe(sha256Hex('jsmith@googlemail.com'));
    expect(googleEmailHash('j.smith@example.com.au')).toBe(sha256Hex('j.smith@example.com.au'));
    expect(googlePhoneHash('0412 345 678')).toBe(sha256Hex('+61412345678'));
    expect(metaPhoneHash('0412 345 678')).toBe(sha256Hex('61412345678'));
  });

  it('nothing for nothing: no email, a malformed one, no phone', () => {
    for (const bad of [null, undefined, '', 'not-an-email', 'a@b']) {
      expect(metaEmailHash(bad)).toBeNull();
      expect(googleEmailHash(bad)).toBeNull();
    }
    expect(metaPhoneHash(null)).toBeNull();
    expect(googlePhoneHash('abc')).toBeNull();
  });
});
