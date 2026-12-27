import { assertNotProduction } from './production-guard';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import postgres from 'postgres';

config({ path: resolve(process.cwd(), '../../.env.local') });
config({ path: resolve(process.cwd(), '../../.env') });

/**
 * ADR 0139: give every listing made before migration 0129 its agency's number ("AL-00248"), oldest first.
 *
 * Run once, after the migration. Migration 0129 started each agency's counter at the number of listings it had,
 * and the insert trigger numbers everything new above that, so the numbers given here (1 up to that count, in the
 * order the listings were made) never meet a new one. One statement, so it is all or nothing: a second run finds no
 * listing without a number and changes nothing. The unique index refuses a clash rather than letting one through.
 *
 *   pnpm --filter @repo/db db:backfill-listing-numbers            # show how many are waiting
 *   pnpm --filter @repo/db db:backfill-listing-numbers --confirm  # number them
 * Production also needs CONFIRM_PRODUCTION=<ref> (production-guard).
 */
async function main() {
  const confirmed = process.argv.includes('--confirm');
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  assertNotProduction(url);
  if (!url) {
    console.error('DATABASE_URL is not set.');
    process.exitCode = 1;
    return;
  }
  const sql = postgres(url, { prepare: false, max: 1 });
  try {
    const [waiting] = await sql`select count(*)::int as n from listing where listing_number is null`;
    console.log(`${waiting!.n} listing(s) without a number.`);
    if (!confirmed || waiting!.n === 0) {
      if (!confirmed && waiting!.n) console.log('Re-run with --confirm to number them.');
      return;
    }
    const done = await sql`
      update listing l set listing_number = n.rn
      from (
        select id, row_number() over (partition by agency_id order by created_at, id)::int as rn
        from listing where listing_number is null
      ) n
      where l.id = n.id and l.listing_number is null`;
    console.log(`Numbered ${done.count} listing(s).`);
  } finally {
    await sql.end();
  }
}

await main();
