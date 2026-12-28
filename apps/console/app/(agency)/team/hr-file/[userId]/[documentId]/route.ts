import { NextResponse } from 'next/server';
import { hrDocumentLink, HrError } from '@repo/core/team-workspace';
import { getConsoleDb } from '../../../../../../lib/db';
import { requireConsoleAccess } from '../../../../../../lib/require-console-access';

/**
 * ADR 0145: open an HR file. The vault's own check and audit run here (hr:read, hr_revealed), then a redirect to the
 * file's 60-second signed link. A plain link to this route opens in a new tab with no popup to block.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ userId: string; documentId: string }> },
) {
  const { userId, documentId } = await params;
  const { actor } = await requireConsoleAccess('agency');
  try {
    const url = await hrDocumentLink(getConsoleDb(), actor, userId, documentId);
    return NextResponse.redirect(url, {
      headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
    });
  } catch (err) {
    const status = err instanceof HrError && err.code === 'forbidden' ? 403 : 404;
    return new NextResponse(err instanceof HrError ? err.message : 'Not found', {
      status,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
