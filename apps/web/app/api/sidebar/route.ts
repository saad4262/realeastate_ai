import { NextResponse } from 'next/server';
import { apiError } from '@repo/core/http/api-error';
import { loadSidebar } from '../../../lib/sidebar';
import { looksSignedIn, verifiedWebUserForAction } from '../../../lib/session';

export const dynamic = 'force-dynamic';

/**
 * The sidebar's own rows — name, three agents, past searches — for a page that is rendered without a session
 * (`/home` is static, ARCHITECTURE § 11). Outside the middleware matcher, so it verifies the session itself, as
 * /api/shortlist does. It answers only about the caller: no id in; the account's threads, or this browser's
 * visitor cookie's (ADR 0112), out.
 */
export async function GET() {
  const headers = { 'cache-control': 'private, no-store' };
  try {
    const user = (await looksSignedIn()) ? await verifiedWebUserForAction() : null;
    return NextResponse.json(await loadSidebar(user), { headers });
  } catch {
    return apiError(503, 'The menu is unavailable right now.', { headers });
  }
}
