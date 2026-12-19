import { describe, expect, it } from 'vitest';
import type { DbOrTx } from '@repo/db';
import { describeSearch, hubActivity, hubAuctions, hubEnquiries, hubInspections, hubViewedHomes, HubError } from './hub';

/** Counts round trips; three rows, because zero rows hide a per-row query. */
function countingDb(rows: Record<string, unknown>[]) {
  let queries = 0;
  const db = {
    execute: async () => {
      queries += 1;
      return rows;
    },
  } as unknown as DbOrTx;
  return { db, count: () => queries };
}

const home = (id: string) => ({
  listing_id: id, street: '1 Main St', suburb: 'Pakenham', state: 'VIC', status: 'live', channel: 'sale', is_public: true,
  price_display: '$700,000', price_from: '700000', price_to: null, rent_pw: null, bedrooms: 3, bathrooms: '2', car_spaces: 1, main_photo_key: null,
});
const at = '2026-12-20T00:00:00Z';
const buyer = { userId: 'buyer-1' };

describe('Property Hub reads (ADR 0126)', () => {
  it('refuses a signed-out actor before reading anything', async () => {
    const nothing = {} as never;
    for (const call of [
      () => hubInspections(nothing, { userId: '' }),
      () => hubAuctions(nothing, { userId: '' }),
      () => hubViewedHomes(nothing, { userId: '' }),
      () => hubEnquiries(nothing, { userId: '' }),
      () => hubActivity(nothing, { userId: '' }),
    ]) {
      await expect(call()).rejects.toBeInstanceOf(HubError);
    }
  });

  it('each tab is one query, however many rows', async () => {
    const insp = countingDb(['a', 'a', 'b'].map((id, i) => ({ ...home(id), saved_at: at, inspection_id: `i${i}`, starts_at: at, ends_at: at, kind: 'open' })));
    const homes = await hubInspections(insp.db, buyer);
    expect(insp.count()).toBe(1);
    // Two times for the same home fold into one card.
    expect(homes.map((h) => [h.listingId, h.times.length])).toEqual([['a', 2], ['b', 1]]);

    const auc = countingDb(['a', 'b', 'c'].map((id) => ({ ...home(id), saved_at: at, auction_date: at, auction_estimate: '900000', upcoming: true })));
    expect((await hubAuctions(auc.db, buyer))[0]?.auctionEstimate).toBe(900000);
    expect(auc.count()).toBe(1);

    const seen = countingDb(['a', 'b', 'c'].map((id) => ({ ...home(id), last_viewed_at: at, first_viewed_at: at, views: '3', seconds: '95', saved: false })));
    expect((await hubViewedHomes(seen.db, buyer))[0]).toMatchObject({ views: 3, seconds: 95 });
    expect(seen.count()).toBe(1);

    const enq = countingDb(['a', 'b', 'c'].map((id) => ({ id, kind: 'enquiry', created_at: at, agency_name: 'Ray', street: '1 Main St', suburb: 'Pakenham', state: 'VIC', replies: '1', last_reply_at: null })));
    expect((await hubEnquiries(enq.db, buyer))[0]).toMatchObject({ replies: 1, agencyName: 'Ray' });
    expect(enq.count()).toBe(1);

    const act = countingDb([
      { kind: 'search', at, a1: 'Pakenham', a2: 'VIC', a3: 'sale', q: { suburb: 'Pakenham', state: 'VIC', channel: 'sale', bedrooms: 3 } },
      { kind: 'view', at, a1: '1 Main St', a2: 'Pakenham VIC', ref: 'l-1' },
      { kind: 'enquiry', at, a1: '1 Main St', a2: 'Ray White', a3: 'offer', ref: 'l-1' },
    ]);
    const lines = await hubActivity(act.db, buyer);
    expect(act.count()).toBe(1);
    expect(lines.map((l) => l.title)).toEqual(['Searched 3+ bed homes for sale in Pakenham', 'Viewed 1 Main St', 'Made an offer · 1 Main St']);
    expect(lines[0]?.href).toContain('/search?');
  });

  it('describes a search from its filters, and falls back to the place when the stored filters do not parse', () => {
    expect(describeSearch({ suburb: 'St Kilda', state: 'VIC', channel: 'rent', priceTo: 700 }, { suburb: null, state: null, channel: null }).title).toBe(
      'Homes to rent in St Kilda under $700 a week',
    );
    expect(describeSearch({ bedrooms: 99 }, { suburb: 'Pakenham', state: 'VIC', channel: null })).toEqual({ title: 'Homes in Pakenham VIC', href: null });
  });
});
