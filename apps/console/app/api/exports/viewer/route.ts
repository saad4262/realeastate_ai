import { NextResponse } from 'next/server';
import { ExportError, viewerDownload } from '@repo/core/exports';
import { apiError } from '@repo/core/http/api-error';
import { loadActor } from '../../../../lib/load-actor';
import { actionUserId } from '../../../../lib/auth-account';

/** ADR 0108: the offline viewer on its own, as a file to save. It holds no data; who may have it is core's. */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const userId = await actionUserId();
  const actor = userId ? await loadActor(userId) : null;
  if (!actor?.agencyId) return apiError(401, 'Not signed in');
  try {
    const { filename, html } = viewerDownload(actor);
    return new NextResponse(html, {
      headers: { 'content-type': 'text/html; charset=utf-8', 'content-disposition': `attachment; filename="${filename}"`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
    });
  } catch (err) {
    if (err instanceof ExportError) return apiError(403, err.message);
    throw err;
  }
}
