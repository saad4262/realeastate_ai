import type { NextRequest } from 'next/server';
import { sessionHeaderSecret } from '@repo/auth/session-header';
import { hashVisitorIp, VISITOR_COOKIE, visitorIdFrom, type SiteVisitor } from '@repo/core/activity';

/**
 * The signed-out visitor behind a request (ADR 0111): their `lah_vid` cookie, or a new id to set; and their IP as
 * an HMAC only. shortcut: a client that keeps no cookies is a new visitor every time, so its free questions never
 * run out; the per-IP rate and the AI budget are what stop a script. Upgrade: cap per `ip_hash` per day.
 */
export type RequestVisitor = SiteVisitor & { isNew: boolean };

export function requestVisitor(request: NextRequest): RequestVisitor {
  const existing = visitorIdFrom(request.cookies.get(VISITOR_COOKIE)?.value);
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip');
  return { id: existing ?? crypto.randomUUID(), isNew: !existing, ipHash: hashVisitorIp(ip, sessionHeaderSecret()) };
}

/** The Set-Cookie value for a new visitor, else null. A year, this site only, never readable by scripts. */
export function visitorCookie(v: RequestVisitor | null): string | null {
  if (!v?.isNew) return null;
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${VISITOR_COOKIE}=${v.id}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure}`;
}
