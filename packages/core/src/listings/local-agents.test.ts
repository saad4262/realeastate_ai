import { describe, expect, it } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import type { Db } from '@repo/db';
import { agentFiltersSchema, findLocalAgencies, findLocalAgents, nearbySuburbs } from './search-sidebar';

/** Captures every statement and answers with the rows given (pg-proxy wants arrays, in select order). */
function proxy(rows: unknown[][] = []) {
  const seen: string[] = [];
  const db = drizzle(async (text: string, params: unknown[]) => {
    seen.push(`${text} ${JSON.stringify(params)}`);
    return { rows };
  }) as unknown as Db;
  return { db, seen };
}

/** ADR 0099: the public Find agents page. */
describe('findLocalAgents', () => {
  it('asks nothing when there is no suburb and no name', async () => {
    const { db, seen } = proxy();
    expect(await findLocalAgents(db, {})).toEqual([]);
    expect(seen).toHaveLength(0);
  });

  /**
   * Who may be advertised: an active, not-removed member of the listing's
   * agency, an agency that is not suspended, on listings the public could see.
   * Drop any one and a removed agent, or a suspended agency, is promoted on
   * its old sales.
   */
  it('only lists active members of unsuspended agencies, on public listings', async () => {
    const { db, seen } = proxy();
    await findLocalAgents(db, { places: [{ suburb: 'Pakenham', state: 'VIC' }] });
    const sql = seen.join('\n');
    expect(sql).toContain('"membership"."status" = $');
    expect(sql).toContain('"active"');
    expect(sql).toContain('"membership"."removed_at" is null');
    expect(sql).toContain('"agency"."status" <> $');
    expect(sql).toContain('"suspended"');
    expect(sql).toContain(`"listing"."status" in ('live', 'under_offer')`);
    expect(sql).toContain(`interval '12 months'`);
    expect(sql).not.toContain('draft');
    expect(sql).toContain('"pakenham"');
  });

  it('treats a typed % or _ as a character, not a wildcard', async () => {
    const { db, seen } = proxy();
    await findLocalAgents(db, { name: '50%_off' });
    expect(seen.join('\n')).toContain(String.raw`"%50\\%\\_off%"`);
  });

  it('turns the counts the driver hands back as text into numbers', async () => {
    const { db } = proxy([['u-1', 'Sarah Ahmed', 'Alpha Realty', '7', '23', '28', '715000', '31', '#ffe512', ['l-1|k1', 'l-2|'], 'ag-1', null, 'https://x/p.jpg', 'sarah-ahmed', 'senior', '41']]);
    expect(await findLocalAgents(db, { name: 'sarah' })).toEqual([
      {
        userId: 'u-1', name: 'Sarah Ahmed', agencyName: 'Alpha Realty', forSale: 7, soldLastYear: 23, medianDaysOnMarket: 28,
        medianSoldPrice: 715000, soldEverywhere: 31, agencyColor: '#ffe512', recentSold: [{ id: 'l-1', photoKey: 'k1' }, { id: 'l-2', photoKey: null }],
        // The console's Role, as a job title.
        jobTitle: 'Senior Sales Partner',
        // Step 5: a pasted portrait when there is no upload, the profile's slug, and the agency.
        agencyId: 'ag-1', photoKey: null, photoUrl: 'https://x/p.jpg', profileSlug: 'sarah-ahmed', total: 41,
      },
    ]);
  });
});

/** The card's "Properties sold (as lead agent)": the suburb's sales and medians are the ones this agent led. */
describe('sales as lead agent on /agents', () => {
  it('counts and medians the searched suburb over led sales only; All suburbs still takes every sale', async () => {
    const { db, seen } = proxy();
    await findLocalAgents(db, { places: [{ suburb: 'Pakenham' }] });
    const sql = seen.join('\n');
    // The count (selected, and again in the sort), the median days and the median price each carry the lead filter.
    expect(sql.match(/"listing"\."status" = 'sold' and "listing_agent"\."role" = 'lead'/g)?.length).toBe(4);
    expect(sql).toMatch(/where la2\.user_id = "listing_agent"\."user_id" and l2\.status = 'sold' and l2\.sold_date/);
  });
});

/** The Filters on /agents (2026-12-25). */
describe('agent filters on /agents', () => {
  it('drops anything malformed from the URL instead of failing', () => {
    expect(agentFiltersSchema.parse({ language: '  ', specialty: 'x'.repeat(41), minRating: 'abc' })).toEqual({});
    expect(agentFiltersSchema.parse({ minRating: '9' })).toEqual({});
    expect(agentFiltersSchema.parse({ language: ' Mandarin ', minRating: '4.5' })).toEqual({ language: 'Mandarin', minRating: 4.5 });
  });

  it('adds nothing without filters', async () => {
    const { db, seen } = proxy();
    await findLocalAgents(db, { places: [{ suburb: 'Pakenham' }] });
    expect(seen.join('\n')).not.toMatch(/unnest|from review r/);
  });

  it('matches language and specialty on a public profile only, as typed text, and the rating as the card shows it', async () => {
    const { db, seen } = proxy();
    await findLocalAgents(db, { places: [{ suburb: 'Pakenham' }], filters: { language: 'Man%', specialty: 'Apartments', minRating: 4 } });
    const sql = seen.join('\n');
    expect(sql).toMatch(/unnest\(ap\.languages\) as l\(v\)\s+where ap\.user_id = "listing_agent"\."user_id" and ap\.public and lower\(l\.v\) like \$/);
    expect(sql).toMatch(/unnest\(ap\.specialties\) as s\(v\)\s+where ap\.user_id = "listing_agent"\."user_id" and ap\.public and lower\(s\.v\) like \$/);
    expect(sql).toContain(String.raw`"%man\\%%"`);
    expect(sql).toContain('"%apartments%"');
    expect(sql).toMatch(/round\(avg\(r\.stars\)::numeric, 1\) from review r\s+where r\.agent_user_id = "listing_agent"\."user_id" and r\.hidden_at is null\) >= \$/);
  });
});

/** Every agent is a link to their page; `public` only gates the photo there, as on the agency team list. */
describe('agent links on /agents', () => {
  it('asks for the profile slug without requiring a public profile, falls back to the user id, and gates the photo', async () => {
    const a = proxy();
    await findLocalAgents(a.db, { name: 'x' });
    const slug = a.seen[0]?.match(/coalesce\(\(select ap\.slug from agent_profile ap where [^)]*\), "listing_agent"\."user_id"::text\)/)?.[0];
    expect(slug).toBeDefined();
    expect(slug).not.toContain('ap.public');
    expect(a.seen[0]).toMatch(/select ap\.photo_key from agent_profile ap where [^)]*and ap\.public\)/);
  });
});

/** The design's "Showing 31 – 60 of N": pages of 30, and no deeper than page 20 however the URL is edited. */
describe('pages of /agents', () => {
  it('offsets by 30 a page, clamps a negative or huge page, and counts the whole match', async () => {
    // drizzle leaves "offset 0" out; otherwise the last two parameters are the limit and the offset.
    const paged = (q: string | undefined, offset: number) =>
      offset ? expect(q).toMatch(new RegExp(`offset \\$\\d+ \\[.*,30,${offset}\\]$`)) : expect(q).toMatch(/limit \$\d+ \[.*,30\]$/);
    for (const [page, offset] of [[1, 30], [-3, 0], [1e9, 600], [undefined, 0]] as const) {
      const a = proxy();
      await findLocalAgents(a.db, { name: 'x', page });
      expect(a.seen[0]).toContain('count(*) over ()');
      paged(a.seen[0], offset);
      const b = proxy();
      await findLocalAgencies(b.db, { name: 'x', page });
      expect(b.seen[0]).toContain('count(*) over ()');
      paged(b.seen[0], offset);
    }
  });
});

/** Live, 2026-12-23: a test sale dated before its ad went up showed "-4 median days advertised". */
describe('median days advertised', () => {
  it('leaves out a sale dated before its ad went up, on both tabs', async () => {
    const a = proxy();
    await findLocalAgents(a.db, { name: 'x' });
    expect(a.seen[0]).toContain('"listing"."sold_date" >= "listing"."published_at"');
    const b = proxy();
    await findLocalAgencies(b.db, { name: 'x' });
    expect(b.seen[0]?.match(/"listing"\."sold_date" >= "listing"\."published_at"/g)).toHaveLength(2);
  });
});

/** ADR 0123: the Agency tab of /agents. */
describe('findLocalAgencies', () => {
  it('asks nothing when there is no suburb and no name', async () => {
    const { db, seen } = proxy();
    expect(await findLocalAgencies(db, {})).toEqual([]);
    expect(seen).toHaveLength(0);
  });

  it('skips suspended agencies and anything not public, and counts rentals apart from sales', async () => {
    const { db, seen } = proxy();
    await findLocalAgencies(db, { places: [{ suburb: 'Pakenham', state: 'VIC' }] });
    const sql = seen.join('\n');
    expect(sql).toContain('"agency"."status" <> $');
    expect(sql).toContain('"suspended"');
    expect(sql).toContain(`"listing"."status" in ('live', 'under_offer')`);
    expect(sql).toContain(`interval '12 months'`);
    expect(sql).toContain(`"listing"."channel" in ('rent', 'leased')`);
    expect(sql).not.toContain('draft');
    expect(sql).toContain('"pakenham"');
  });

  it('turns text counts and medians into numbers, and keeps a missing median null', async () => {
    const { db } = proxy([['a-1', 'Alpha Realty', null, null, '4', '12', '30', '2', '0', null, null, 'alpha-realty', null, '12']]);
    expect(await findLocalAgencies(db, { name: 'alpha' })).toEqual([
      {
        agencyId: 'a-1', name: 'Alpha Realty', color: null, logoUrl: null, forSale: 4, soldLastYear: 12, soldMedianDays: 30,
        forRent: 2, leasedLastYear: 0, leasedMedianDays: null, recentSold: [], slug: 'alpha-realty', address: null, total: 12,
      },
    ]);
  });
});

/** ADR 0099: "Other suburbs" never suggests a suburb already in the search. */
describe('nearbySuburbs exclude', () => {
  it('leaves out every suburb already picked, case-insensitively', async () => {
    const { db, seen } = proxy();
    await nearbySuburbs(db, { exclude: ['Subiaco', 'RYDE'] });
    const sql = seen.join('\n');
    expect(sql).toContain('lower("property"."suburb") not in ($');
    expect(sql).toContain('"subiaco"');
    expect(sql).toContain('"ryde"');
  });

  it('adds nothing when nothing is picked', async () => {
    const { db, seen } = proxy();
    await nearbySuburbs(db, {});
    expect(seen.join('\n')).not.toContain('lower("property"."suburb") not in');
  });
});
