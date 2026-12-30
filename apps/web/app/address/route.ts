import { NextResponse, type NextRequest } from 'next/server';
import { addressDestination, findPublicPropertyAt } from '@repo/core/listings';
import { getWebDb } from '../../lib/db';
import { parseAddress } from '../../lib/address-params';

export const dynamic = 'force-dynamic';

/**
 * The home page's Address tab lands here (ADR 0099).
 *
 * The address we have records for opens the page of its current listing, in that listing's look (for sale, rent,
 * land or sold), or the plain property page when nothing is listed (DETAIL-PAGES-PLAN step 3). A street address we have
 * never seen opens the same property page with only its address and pin, every other field "Not defined"
 * (/property/unlisted). Anything else — a station, a suburb, a geocoder outage — becomes homes for sale within 2 km
 * of the point, so the visitor always lands on something.
 */
export async function GET(request: NextRequest) {
  const a = parseAddress(request.nextUrl.searchParams);
  const to = (path: string) => NextResponse.redirect(new URL(path, request.url), 303);

  if (a.number && a.street && a.suburb && a.state && a.postcode) {
    try {
      const id = await findPublicPropertyAt(getWebDb(), {
        unit: a.unit,
        streetNumber: a.number,
        street: a.street,
        suburb: a.suburb,
        state: a.state,
        postcode: a.postcode,
      });
      if (id) return to(await addressDestination(getWebDb(), id));
    } catch {
      // The database is down: the radius search below still has a page to show.
    }
  }

  if (a.lat !== undefined && a.lng !== undefined && a.number && a.street && a.suburb && a.state) {
    return to(`/property/unlisted?${request.nextUrl.searchParams}`);
  }

  if (a.lat !== undefined && a.lng !== undefined) {
    const params = new URLSearchParams({
      channel: 'sale',
      lat: a.lat.toFixed(6),
      lng: a.lng.toFixed(6),
      radius: '2',
    });
    return to(`/search?${params}`);
  }
  return to('/');
}
