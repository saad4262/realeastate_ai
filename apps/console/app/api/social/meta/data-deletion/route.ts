import { NextResponse, type NextRequest } from 'next/server';
import { deleteMetaUserData, parseSignedRequest } from '@repo/core/social';
import { getConsoleDb } from '../../../../../lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Meta's data-deletion callback (ADR 0117 §7). Public (middleware): Meta has no session. Nothing is read unless the
 * `signed_request` is signed with our app secret; the Facebook user is the one in it, never anything else sent. The
 * answer is Meta's documented `{ url, confirmation_code }`; the URL is the public site's deletion page.
 */
export async function POST(request: NextRequest) {
  // ADR 0118: Facebook Login signs with the Meta app secret, Instagram's own login with the Instagram app secret.
  const secrets = [['meta_pages', process.env.META_APP_SECRET?.trim()], ['instagram', process.env.INSTAGRAM_APP_SECRET?.trim()]] as const;
  if (!secrets.some(([, s]) => s)) return new NextResponse('Not configured', { status: 503 });
  let signed = '';
  try {
    signed = String((await request.formData()).get('signed_request') ?? '');
  } catch {
    return new NextResponse('Bad request', { status: 400 });
  }
  let found: { provider: 'meta_pages' | 'instagram'; userId: string } | null = null;
  for (const [provider, secret] of secrets) {
    const payload = secret && signed.length < 4096 ? parseSignedRequest(signed, secret) : null;
    if (payload) {
      found = { provider, userId: payload.user_id };
      break;
    }
  }
  if (!found) return new NextResponse('Forbidden', { status: 403 });
  try {
    const { confirmationCode } = await deleteMetaUserData(getConsoleDb(), found.userId, found.provider);
    const site = (process.env.NEXT_PUBLIC_WEB_URL ?? '').trim().replace(/\/+$/, '');
    return NextResponse.json({ url: `${site}/data-deletion?code=${encodeURIComponent(confirmationCode)}`, confirmation_code: confirmationCode });
  } catch (err) {
    console.error('[social] data deletion failed', err instanceof Error ? err.message : err);
    return new NextResponse(null, { status: 500 });
  }
}
