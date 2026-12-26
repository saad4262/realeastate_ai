import { describe, expect, it } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import type { Db } from '@repo/db';
import { recentSales } from './recent-sales';

function proxy() {
  const seen: string[] = [];
  const db = drizzle(async (text: string) => {
    seen.push(text.replace(/\s+/g, ' '));
    return { rows: [] };
  }) as unknown as Db;
  return { db, sql: () => seen.join('\n') };
}

/** ADR 0138: /sold shows one card per address, its latest sale, and none while it is on the market again. */
describe('recentSales latestPerAddress', () => {
  it('keeps only the newest sale of an address, and drops an address that is live or under offer', async () => {
    const { db, sql } = proxy();
    await recentSales(db, { latestPerAddress: true });
    expect(sql()).toContain('(later.sold_date, later.id) > ("listing"."sold_date", "listing"."id")');
    expect(sql()).toMatch(/not exists \( select 1 from listing relisted where relisted\.property_id = "listing"\."property_id" and relisted\.status in \('live', 'under_offer'\) \)/);
  });

  it('leaves every sale in for the guide, which compares them', async () => {
    const { db, sql } = proxy();
    await recentSales(db, {});
    expect(sql()).not.toContain('later.sold_date');
    expect(sql()).not.toContain('not exists ( select 1 from listing relisted');
  });
});
