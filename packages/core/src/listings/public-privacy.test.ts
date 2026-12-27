import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '@repo/db/schema';
import type { Db } from '@repo/db';
import {
  directoryListings,
  getListingPage,
  getPublicListing,
  livePropertyTypes,
  liveSuburbs,
  publicListingSummaries,
  searchOpenInspections,
  searchPublicListings,
  searchPublicPins,
  suburbPicks,
} from './search-listings';
import { agencyPage, agentPage } from './directory-pages';
import {
  addressDestination,
  formerListingDestination,
  getOffMarketProperty,
  listingAgentCards,
  listingInspections,
  propertyTimeline,
} from './listing-detail';
import { recentSales } from './recent-sales';
import { nearbyMarket } from './nearby-market';
import { similarHomes } from '../discovery/discovery';
import { listingExtras } from '../media/extras';

/**
 * Console-only data never reaches the public website (ADR 0139).
 *
 * The internal description, the authority, the offer terms, the vendor and the commission live on the same rows the
 * public site reads (listing, lead, deal). Nothing stops a public read from selecting them except that nobody wrote
 * the column into it, so this checks that from two sides:
 *
 * 1. Every public read is run against a real Drizzle over a fake postgres client that keeps the SQL it is sent. No
 *    statement may name a private column, or select a whole row of a table that holds one (`select *`, `l.*`) —
 *    Drizzle's own select() lists every column by name, so the first check catches that form too.
 * 2. apps/web's own source never names a private field nor imports a console-only read.
 *
 * What a page cannot select it cannot put in its HTML or its RSC payload.
 */

const PRIVATE_COLUMNS = [
  'internal_description',
  'authority_status',
  'authority_signed_on',
  'authority_expires_on',
  'authority_ref',
  'offer_status',
  'offer_counter_amount',
  'offer_unconditional',
  'offer_deposit_pct',
  'offer_finance_days',
  'offer_settlement_days',
  'vendor_contact_id',
  'commission_basis',
  'commission_rate',
  'commission_fixed',
  'commission_paid_on',
  'commission_tier',
  'commission_split_agent',
  'commission_split_agency',
];

/** A postgres-js stand-in: enough of the client for Drizzle to build, send and map a query. */
function capturingDb(): { db: Db; sql: string[] } {
  const sql: string[] = [];
  const run = (q: string) => {
    sql.push(q);
    const result = Promise.resolve(Object.assign([], { count: 0 }));
    return Object.assign(result, { values: () => Promise.resolve(Object.assign([], { count: 0 })) });
  };
  const client = {
    unsafe: run,
    begin: (fn: (tx: unknown) => unknown) => Promise.resolve(fn(client)),
    options: { parsers: {}, serializers: {} },
  };
  const db = drizzle(client as never, { schema }) as unknown as Db;
  return { db, sql };
}

const LISTING = '33333333-3333-4333-8333-333333333333';
const PROPERTY = '44444444-4444-4444-8444-444444444444';
const AGENCY = '11111111-1111-1111-1111-111111111111';

const PUBLIC_READS: Record<string, (db: Db) => Promise<unknown>> = {
  getListingPage: (db) => getListingPage(db, LISTING),
  getPublicListing: (db) => getPublicListing(db, LISTING),
  publicListingSummaries: (db) => publicListingSummaries(db, [LISTING]),
  searchPublicListings: (db) => searchPublicListings(db, { suburb: 'Pakenham' }),
  searchPublicPins: (db) => searchPublicPins(db, { suburb: 'Pakenham' } as never),
  searchOpenInspections: (db) =>
    searchOpenInspections(db, { suburb: 'Pakenham', state: 'VIC' }, { from: new Date(0), to: new Date(86_400_000) }),
  liveSuburbs: (db) => liveSuburbs(db),
  livePropertyTypes: (db) => livePropertyTypes(db),
  suburbPicksPopular: (db) => suburbPicks(db, { suburb: 'Pakenham', state: 'VIC', channel: 'sale' }, 'popular'),
  suburbPicksCheapest: (db) => suburbPicks(db, { suburb: 'Pakenham', state: 'VIC', channel: 'rent' }, 'cheapest'),
  directoryListingsSale: (db) => directoryListings(db, { agencyId: AGENCY }, 'sale' as never),
  directoryListingsSold: (db) => directoryListings(db, { agencyId: AGENCY }, 'sold' as never),
  agencyPage: (db) => agencyPage(db, 'alpha'),
  agentPage: (db) => agentPage(db, 'sam'),
  listingInspections: (db) => listingInspections(db, LISTING),
  propertyTimeline: (db) => propertyTimeline(db, PROPERTY),
  getOffMarketProperty: (db) => getOffMarketProperty(db, PROPERTY),
  formerListingDestination: (db) => formerListingDestination(db, LISTING),
  addressDestination: (db) => addressDestination(db, PROPERTY),
  listingAgentCards: (db) => listingAgentCards(db, LISTING),
  recentSales: (db) => recentSales(db, { suburb: 'Pakenham', near: { lat: -38, lng: 145, radiusKm: 10 } }),
  nearbyMarket: (db) => nearbyMarket(db, { near: { lat: -38, lng: 145, radiusKm: 20 }, channel: 'sale' }),
  similarHomes: (db) => similarHomes(db, LISTING),
  listingExtras: (db) => listingExtras(db, LISTING),
};

/** The tables that hold a private column: a whole row of one (`select *`, `l.*`) carries it along unnamed. */
const PRIVATE_TABLES = ['listing', 'lead', 'deal', 'membership'];

/** The `x.*` and bare `select *` reads of a private table in one statement. */
function wholeRows(statement: string): string[] {
  const aliases = new Set(PRIVATE_TABLES.map((t) => `"${t}"`).concat(PRIVATE_TABLES));
  const bind = new RegExp(`\\b(?:from|join)\\s+"?(${PRIVATE_TABLES.join('|')})"?(?:\\s+(?:as\\s+)?("?[a-z_][a-z0-9_]*"?))?`, 'gi');
  for (const m of statement.matchAll(bind)) {
    const alias = m[2];
    if (alias && !/^(on|where|join|left|inner|cross|group|order|limit|using)$/i.test(alias)) aliases.add(alias.toLowerCase());
  }
  const hits = [...statement.matchAll(/("?[a-z_][a-z0-9_]*"?)\.\*/gi)]
    .map((m) => m[1]!.toLowerCase())
    .filter((a) => aliases.has(a));
  if (/select\s+\*\s+from\s+"?(?:listing|lead|deal|membership)"?\b/i.test(statement)) hits.push('*');
  return hits;
}

describe('public reads never select console-only data (ADR 0139)', () => {
  for (const [name, read] of Object.entries(PUBLIC_READS)) {
    it(name, async () => {
      const { db, sql } = capturingDb();
      // An empty result can make a read stop early or throw on a missing row; what was sent before that is the point.
      await read(db).catch(() => undefined);
      expect(sql.length, `${name} sent no SQL — the fake no longer drives it`).toBeGreaterThan(0);
      const text = sql.join('\n');
      for (const column of PRIVATE_COLUMNS) {
        expect(text, `${name} selects ${column}`).not.toMatch(new RegExp(`\\b${column}\\b`, 'i'));
      }
      expect(sql.flatMap(wholeRows), `${name} selects a whole private row`).toEqual([]);
    });
  }
});

/** camelCase forms of the private fields, and the console-only reads and writes. */
const WEB_FORBIDDEN = [
  'internalDescription',
  'authorityStatus',
  'authoritySignedOn',
  'authorityExpiresOn',
  'authorityRef',
  'offerStatus',
  'offerCounterAmount',
  'offerUnconditional',
  'offerDepositPct',
  'offerFinanceDays',
  'offerSettlementDays',
  'vendorContactId',
  'commissionBasis',
  'commissionRate',
  'commissionFixed',
  'commissionPaidOn',
  'commissionTier',
  'commissionSplit',
  'listingWorkspace',
  'listingsOverview',
  'listListingBook',
  'listingAgencyTab',
  'listingOffers',
  'listingEnquiries',
  'listingMarketing',
  'listingTimeline',
  'getListingForEdit',
  'logOffer',
  'respondToOffer',
  'getDealForListing',
  'financeReport',
];

const here = fileURLToPath(new URL('.', import.meta.url));
const WEB = join(here, '..', '..', '..', '..', 'apps', 'web');

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.next') || entry === '.turbo') continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith('.d.ts')) out.push(path);
  }
  return out;
}

describe('apps/web never names console-only data (ADR 0139)', () => {
  it('no private field or console-only read appears in its source', () => {
    const files = sourceFiles(WEB);
    expect(files.length).toBeGreaterThan(50);
    const hits: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const word of WEB_FORBIDDEN) {
        if (new RegExp(`\\b${word}\\b`).test(text)) hits.push(`${relative(WEB, file).replace(/\\/g, '/')}: ${word}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
