import { NextResponse, type NextRequest } from 'next/server';
import { ingestSocialEvents, metaVerifyChallenge, parseMetaWebhook, verifyMetaSignature } from '@repo/core/social';
import { getConsoleDb } from '../../../../../lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Meta's deliveries are small; anything far larger is not one. */
const MAX_BODY = 1_000_000;

/**
 * Meta's webhook for the agency's own Pages (ADR 0115). Public (middleware): Meta has no session. GET is the one-time
 * handshake (our verify token); POST must carry Meta's signature over the exact body (the app secret), or nothing is
 * read. Which agency a message belongs to comes from the connected Page it was sent to, never from the body.
 * Always 200 to a signed delivery — a failure here is logged, and Meta retries for 36 hours anyway.
 */
export function GET(request: NextRequest) {
  const challenge = metaVerifyChallenge(request.nextUrl.searchParams, process.env.META_WEBHOOK_VERIFY_TOKEN);
  return challenge ? new NextResponse(challenge, { status: 200, headers: { 'content-type': 'text/plain' } }) : new NextResponse('Forbidden', { status: 403 });
}

export async function POST(request: NextRequest) {
  // ADR 0118: Facebook Pages' deliveries are signed with the Meta app secret; Instagram-login accounts' with the
  // Instagram app secret (shortcut: Meta's Instagram webhook setup page was unreachable 2026-12-15; either secret is ours).
  const secrets = [process.env.META_APP_SECRET?.trim(), process.env.INSTAGRAM_APP_SECRET?.trim()].filter((s): s is string => Boolean(s));
  if (!secrets.length) return new NextResponse('Not configured', { status: 503 });
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new NextResponse('Too large', { status: 413 });
  const signature = request.headers.get('x-hub-signature-256');
  if (!secrets.some((s) => verifyMetaSignature(raw, signature, s))) return new NextResponse('Forbidden', { status: 403 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 200 });
  }
  try {
    const result = await ingestSocialEvents(getConsoleDb(), parseMetaWebhook(body));
    if (result.unknownPage) console.warn(`[social] ${result.unknownPage} event(s) for a Page no agency connected`);
  } catch (err) {
    console.error('[social] delivery not stored', err instanceof Error ? err.message : err);
    // 500: Meta retries, and the unique message id makes the retry safe.
    return new NextResponse(null, { status: 500 });
  }
  return new NextResponse(null, { status: 200 });
}
