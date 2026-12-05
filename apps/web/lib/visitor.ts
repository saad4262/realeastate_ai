import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { sessionHeaderSecret } from '@repo/auth/session-header';
import { claimSiteVisitor, hashVisitorIp, VISITOR_COOKIE, visitorIdFrom, type SiteVisitor } from '@repo/core/activity';
import { getWebDb } from './db';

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

/** The visitor id from this request's cookie, for a server component or action; null when there is none. */
export async function cookieVisitorId(): Promise<string | null> {
  return visitorIdFrom((await cookies()).get(VISITOR_COOKIE)?.value);
}

/** Sign-out forgets the browser (ADR 0112): the next person on it is a new visitor and sees none of this one's chats. */
export const FORGET_VISITOR = `${VISITOR_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`;

/**
 * ADR 0111/0112: what this browser did signed out (activity and guide chats) becomes the account's. Called once the
 * `public.user` row exists, which it points at. A failure is logged and swallowed: the sign-in itself succeeded.
 */
export async function claimBrowser(visitorId: string | null, userId: string): Promise<void> {
  if (!visitorId) return;
  try {
    await claimSiteVisitor(getWebDb(), visitorId, userId);
  } catch (err) {
    console.error('[auth] could not join the visitor to the account', err instanceof Error ? err.message : err);
  }
}
