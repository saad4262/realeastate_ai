import { createHash } from 'node:crypto';
import { auPhoneKey } from '../contacts/phone';

/**
 * ADR 0116: an email and a phone, normalised the way each ad platform asks, then SHA-256 (hex, lowercase). Pure.
 * Read 2026-12-10:
 * - Meta (Conversions API, customer information parameters): email trimmed and lowercased; phone "remove symbols,
 *   letters, and any leading zeros", with the country code — digits only.
 * - Google (Customer Match, "Normalization (if hashing yourself)"): trimmed, lowercased; periods before the domain
 *   removed in @gmail.com and @googlemail.com; phone in E.164 WITH the "+" ("required for hashed data").
 * A phone whose country cannot be known is left out rather than sent wrong: an Australian number in any common shape,
 * or a number typed with its own "+".
 */

export const sha256Hex = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function plainEmail(raw: string | null | undefined): string | null {
  const e = (raw ?? '').trim().toLowerCase();
  return EMAIL.test(e) ? e : null;
}

/** Digits with the country code, no "+": what Meta hashes. */
export function intlPhoneDigits(raw: string | null | undefined): string | null {
  const t = (raw ?? '').trim();
  if (!t) return null;
  const key = auPhoneKey(t);
  if (!key) return null;
  if (/^61[2-478]\d{8}$/.test(key)) return key;
  // Not Australian: only when it was written with its own country code.
  return t.startsWith('+') && /^[1-9]\d{7,14}$/.test(key) ? key : null;
}

export function metaEmailHash(raw: string | null | undefined): string | null {
  const e = plainEmail(raw);
  return e ? sha256Hex(e) : null;
}

export function metaPhoneHash(raw: string | null | undefined): string | null {
  const d = intlPhoneDigits(raw);
  return d ? sha256Hex(d) : null;
}

export function googleEmailHash(raw: string | null | undefined): string | null {
  const e = plainEmail(raw);
  if (!e) return null;
  const at = e.lastIndexOf('@');
  const domain = e.slice(at + 1);
  const local = domain === 'gmail.com' || domain === 'googlemail.com' ? e.slice(0, at).replace(/\./g, '') : e.slice(0, at);
  return sha256Hex(`${local}@${domain}`);
}

export function googlePhoneHash(raw: string | null | undefined): string | null {
  const d = intlPhoneDigits(raw);
  return d ? sha256Hex(`+${d}`) : null;
}
