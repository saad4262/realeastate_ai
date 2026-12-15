import { NextResponse } from 'next/server';
import { apiError } from '@repo/core/http/api-error';
import { loadNotifications } from '../../../lib/notifications';
import { looksSignedIn, verifiedWebUserForAction } from '../../../lib/session';

export const dynamic = 'force-dynamic';

/** The sidebar bell's rows. Answers only about the caller (no id in); a visitor with no session gets none. */
export async function GET() {
  const headers = { 'cache-control': 'private, no-store' };
  try {
    const user = (await looksSignedIn()) ? await verifiedWebUserForAction() : null;
    return NextResponse.json(await loadNotifications(user), { headers });
  } catch {
    return apiError(503, 'Notifications are unavailable right now.', { headers });
  }
}
