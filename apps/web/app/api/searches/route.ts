import { NextResponse, type NextRequest } from 'next/server';
import { listThreads } from '@repo/core/chat';
import { apiError } from '@repo/core/http/api-error';
import { getWebDb } from '../../../lib/db';
import { currentChatOwner } from '../../../lib/sidebar';

export const dynamic = 'force-dynamic';

/**
 * The sidebar's search over every kept chat's title, not only the 30 it was given. Answers only about the caller, as
 * /api/sidebar does: the account's chats, or this browser's visitor cookie's (ADR 0112). At most 30, newest first.
 */
export async function GET(request: NextRequest) {
  const headers = { 'cache-control': 'private, no-store' };
  const query = request.nextUrl.searchParams.get('q')?.trim();
  if (!query) return NextResponse.json({ threads: [] }, { headers });
  try {
    const owner = await currentChatOwner();
    const threads = owner ? await listThreads(getWebDb(), owner, { query }) : [];
    return NextResponse.json({ threads: threads.map((t) => ({ id: t.id, title: t.title, lastMessageAt: t.lastMessageAt.toISOString() })) }, { headers });
  } catch {
    return apiError(503, 'Your searches are unavailable right now.', { headers });
  }
}
