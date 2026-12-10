import { NextResponse, type NextRequest } from 'next/server';
import { AdTechError, googleCustomerMatchCsv } from '@repo/core/adtech';
import { ExportError, exportPageFor } from '@repo/core/exports';
import { getConsoleDb } from '../../../../lib/db';
import { loadActor } from '../../../../lib/load-actor';
import { actionUserId } from '../../../../lib/auth-account';
import { apiError } from '@repo/core/http/api-error';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * ADR 0116: the agency's Google Customer Match file (consenting contacts, hashed). Owners and admins (`adtech:manage`,
 * decided in core), behind the export's emailed code (ADR 0108), recorded in the audit log.
 */
export async function GET(request: NextRequest) {
  const userId = await actionUserId();
  const actor = userId ? await loadActor(userId) : null;
  if (!actor?.agencyId) return apiError(401, 'Not signed in');
  try {
    const { csv } = await googleCustomerMatchCsv(getConsoleDb(), actor);
    return new NextResponse(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="google-customer-match.csv"', 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof ExportError && err.code === 'needs_code') {
      const next = new URLSearchParams({ next: request.nextUrl.pathname });
      return new NextResponse(null, { status: 303, headers: { location: `${exportPageFor(actor)}?${next}`, 'cache-control': 'no-store' } });
    }
    if (err instanceof AdTechError || err instanceof ExportError) return apiError(403, err.message);
    throw err;
  }
}
