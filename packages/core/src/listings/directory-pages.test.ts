import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import type { Db } from '@repo/db';
import { agencyPage, agentPage } from './directory-pages';

function scripted(answers: unknown[][]) {
  const asked: string[] = [];
  const d = new PgDialect();
  const db = { execute: async (q: SQL) => (asked.push(d.sqlToQuery(q).sql.toLowerCase()), answers.shift() ?? []) } as unknown as Db;
  return { db, asked };
}

describe('the agency and agent pages are public only while they should be (DETAIL-PAGES-PLAN step 6)', () => {
  it('an agency with nothing public and no sale in 12 months has no page, and a suspended one is never read', async () => {
    const { db, asked } = scripted([[{ id: 'a-1', name: 'A', slug: 'a', people: 3, shown: 0, sold: 0, for_sale: 0, leased: 0, for_rent: 0 }]]);
    expect(await agencyPage(db, 'a')).toBeNull();
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("status = 'suspended'");
  });

  it('an agent needs an active membership in a not-suspended agency that has them on a public listing', async () => {
    const { db, asked } = scripted([[]]);
    expect(await agentPage(db, 'sam')).toBeNull();
    expect(asked[0]).toContain("m.status = 'active' and m.removed_at is null");
    expect(asked[0]).toContain("status = 'suspended'");
    expect(asked[0]).toMatch(/exists \(select 1 from listing_agent la join listing l/);
  });

  it('a profile that is not public shows no photo, bio, specialties or experience', async () => {
    const { db } = scripted([
      [{ user_id: 'u-1', slug: 's', public: false, name: 'Sam', photo_key: 'k', photo_url: 'u', bio: 'b', specialties: ['x'], years_experience: 4, agency_id: 'a-1', agency_name: 'A', agency_slug: 'a', sold_lead: 1, sold_secondary: 0, for_sale: 0 }],
      [],
    ]);
    const page = await agentPage(db, 's');
    expect(page).toMatchObject({ photoKey: null, photoUrl: null, bio: null, specialties: [], yearsExperience: null, soldAsLead: 1 });
  });

  it('median days advertised leaves out a sale dated before its ad went up (live showed "-4")', async () => {
    const agency = scripted([[{ id: 'a-1', name: 'A', slug: 'a', people: 1, shown: 1, sold: 1, for_sale: 0, leased: 0, for_rent: 0 }], [], [], []]);
    await agencyPage(agency.db, 'a');
    const agent = scripted([[{ user_id: 'u-1', slug: 's', public: true, name: 'Sam', agency_id: 'a-1', agency_name: 'A', agency_slug: 'a', sold_lead: 1, sold_secondary: 0, for_sale: 0 }], [], [], []]);
    await agentPage(agent.db, 's');
    for (const q of [...agency.asked, ...agent.asked].filter((q) => q.includes('l.sold_date - l.published_at'))) {
      expect(q).toContain('l.sold_date >= l.published_at');
      expect(q).not.toContain('l.published_at is not null');
    }
    expect([...agency.asked, ...agent.asked].join('\n')).toContain('l.sold_date - l.published_at');
  });
});
