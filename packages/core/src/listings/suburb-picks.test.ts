import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import type { Db } from '@repo/db';
import { suburbPicks } from './search-listings';

/** Captures the statement suburbPicks builds, as Postgres would receive it. */
function capture() {
  const parts: { where?: SQL; order?: unknown[] } = {};
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from', 'innerJoin']) chain[m] = () => chain;
  chain.where = (w: SQL) => ((parts.where = w), chain);
  chain.orderBy = (...o: unknown[]) => ((parts.order = o), chain);
  chain.limit = () => Promise.resolve([]);
  const d = new PgDialect();
  const text = (x: unknown) => { const q = d.sqlToQuery(x as SQL); return `${q.sql} ${JSON.stringify(q.params)}`.toLowerCase(); };
  return { db: chain as unknown as Db, where: () => text(parts.where), order: () => (parts.order ?? []).map(text).join(' , ') };
}

describe('the sidebar suggestion panels (DETAIL-PAGES-PLAN step 4)', () => {
  it('popular: saves in the last 14 days, only listings someone saved, most first then newest', async () => {
    const c = capture();
    await suburbPicks(c.db, { suburb: 'Pakenham', state: 'VIC', channel: 'sale' }, 'popular');
    expect(c.where()).toContain("interval '14 days'");
    expect(c.where()).toMatch(/from shortlist s .*\) > 0/);
    expect(c.order()).toMatch(/^\(select count\(\*\) from shortlist.*\) desc \[\] , "listing"."published_at" desc/);
  });

  it('cheapest: the lowest asking price, unpriced listings left out; a rental reads rent_pw', async () => {
    const sale = capture();
    await suburbPicks(sale.db, { suburb: 'Pakenham', channel: 'sale' }, 'cheapest');
    expect(sale.where()).toContain('"listing"."price_from" is not null');
    expect(sale.order()).toMatch(/^"listing"."price_from" asc/);
    const rent = capture();
    await suburbPicks(rent.db, { suburb: 'Pakenham', channel: 'rent' }, 'cheapest');
    expect(rent.where()).toContain('"listing"."rent_pw" is not null');
    expect(rent.order()).toMatch(/^"listing"."rent_pw" asc/);
  });

  it('keeps to the suburb and the search kind', async () => {
    const c = capture();
    await suburbPicks(c.db, { suburb: ' pakenham ', state: 'vic', channel: 'sale', newBuild: true }, 'cheapest');
    expect(c.where()).toContain('lower("property"."suburb") = $');
    expect(c.where()).toContain('"pakenham"');
    expect(c.where()).toContain('"vic"');
    expect(c.where()).toContain('"is_new_build"');
  });
});
