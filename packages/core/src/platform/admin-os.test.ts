import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import {
  adminShellCounts,
  agencyHealth,
  agencyParticipation,
  budgetWords,
  change,
  insightSentence,
  interestOf,
  pct,
  platformIntelligence,
  searchPattern,
  seekerConsent,
  seekerDirectory,
  seekerDisplayId,
  seekerEnquiries,
  seekerHeader,
  seekerInteractions,
  seekerKpis,
  seekerRecommendations,
  seekerSummary,
  seekerTimeline,
  preferenceProfile,
  type SeekerHeader,
} from './admin-os';

/**
 * ADR 0146: the Stitch admin's reads.
 *  - every read refuses an agency owner and a platform view of an agency, asking nothing;
 *  - each read is a fixed number of statements, whatever the row count (no N+1);
 *  - the sentences and labels are built only from the figures handed to them.
 */

const A = '11111111-1111-1111-1111-111111111111';
const U = '33333333-3333-3333-3333-333333333333';
const admin: Actor = { userId: '99999999-9999-9999-9999-999999999999', platformAdmin: true };
const owner: Actor = { userId: 'u', agencyId: A, membershipRole: 'owner' };
const view: Actor = { userId: admin.userId, agencyId: A, membershipRole: 'owner', via: 'platform', viewerId: admin.userId };

function countingDb(rows: unknown[]) {
  let statements = 0;
  const terminal = () => {
    statements += 1;
    return Promise.resolve(rows);
  };
  return { db: { execute: terminal } as unknown as Db, count: () => statements };
}
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: { code?: string }) => e.code ?? 'error');

const ROW = { id: U, name: 'Ann', email: 'ann@x', created_at: '2026-10-01', total: 3, kind: 'user', at: '2026-12-01', ref: U, title: 'Ann', state: 'x' };

const READS: [string, number, (db: Db, who: Actor) => Promise<unknown>][] = [
  ['adminShellCounts', 1, (db, who) => adminShellCounts(db, who)],
  ['platformIntelligence', 3, (db, who) => platformIntelligence(db, who)],
  ['agencyParticipation', 1, (db, who) => agencyParticipation(db, who, { q: 'harbour', status: 'trial' })],
  ['seekerKpis', 1, (db, who) => seekerKpis(db, who)],
  ['seekerDirectory', 1, (db, who) => seekerDirectory(db, who, { q: 'PSU-1a2b3c', view: 'buyers', suburb: 'Richmond', propertyType: 'house', budget: '800-950', frequency: 'weekly', enquiry: 'yes', consent: 'full' })],
  ['seekerHeader', 1, (db, who) => seekerHeader(db, who, U)],
  ['seekerInteractions', 1, (db, who) => seekerInteractions(db, who, U)],
  ['seekerEnquiries', 1, (db, who) => seekerEnquiries(db, who, U)],
  ['seekerRecommendations', 2, (db, who) => seekerRecommendations(db, who, U)],
  ['seekerConsent', 3, (db, who) => seekerConsent(db, who, U)],
  ['seekerTimeline', 1, (db, who) => seekerTimeline(db, who, U, 'consent')],
];

describe('every admin-os read refuses anyone but the platform admin', () => {
  for (const [name, , call] of READS) {
    it(name, async () => {
      for (const who of [owner, view]) {
        const { db, count } = countingDb([ROW]);
        expect(await code(call(db, who))).toBe('forbidden');
        expect(count()).toBe(0);
      }
    });
  }
});

describe('fixed statement counts (no N+1)', () => {
  for (const [name, expected, call] of READS) {
    it(`${name}: ${expected}`, async () => {
      const { db, count } = countingDb([ROW, ROW, ROW]);
      expect(await code(call(db, admin))).toBe('ok');
      expect(count()).toBe(expected);
    });
  }

  it('a profile read with a bad id is not found and asks nothing', async () => {
    for (const call of [seekerHeader, seekerInteractions, seekerEnquiries, seekerRecommendations, seekerConsent, seekerTimeline]) {
      const { db, count } = countingDb([ROW]);
      expect(await code(call(db, admin, 'nope'))).toBe('not_found');
      expect(count()).toBe(0);
    }
  });

  it('a seeker who is not a site user is not found', async () => {
    expect(await code(seekerHeader(countingDb([]).db, admin, U))).toBe('not_found');
  });
});

describe('labels and sentences come only from the figures', () => {
  it('ids, percentages and budgets', () => {
    expect(seekerDisplayId('a3a2db79-3e01-4a8a-8cb2-c50eca624f51')).toBe('PSU-A3A2DB');
    expect(pct(1, 0)).toBeNull();
    expect(pct(1, 3)).toBe(33.3);
    expect(change(5, 0)).toBeNull();
    expect(change(15, 10)).toBe(50);
    expect(budgetWords({ priceFrom: 800000, priceTo: 950000 })).toBe('$800k–$950k');
    expect(budgetWords({ priceTo: 1_250_000 })).toBe('Up to $1.25M');
    expect(budgetWords({ priceFrom: 600000 })).toBe('From $600k');
    expect(budgetWords({})).toBeNull();
  });

  it('interest is what they did: buy and rent searches, appraisal requests', () => {
    expect(interestOf({ buySearches: 3, rentSearches: 0, appraisals: 0 })).toEqual(['buyer']);
    expect(interestOf({ buySearches: 1, rentSearches: 4, appraisals: 1 })).toEqual(['buyer', 'renter', 'seller']);
    expect(interestOf({ buySearches: 0, rentSearches: 0, appraisals: 0 })).toEqual([]);
  });

  it('agency health from status and held sends', () => {
    expect(agencyHealth({ status: 'suspended', sendsPaused: true }).tone).toBe('bad');
    expect(agencyHealth({ status: 'active', sendsPaused: true }).label).toBe('Sends paused');
    expect(agencyHealth({ status: 'trial', sendsPaused: false }).tone).toBe('watch');
    expect(agencyHealth({ status: 'active', sendsPaused: false })).toEqual({ label: 'Healthy', tone: 'good' });
  });

  it('the twelve preference rows: what the search set, null for the rest', () => {
    const rows = preferenceProfile({ suburb: 'Richmond', places: [{ suburb: 'Hawthorn' }], channel: 'sale', bedrooms: 3, carSpaces: 2, priceTo: 950000, propertyType: 'house' });
    expect(rows).toHaveLength(12);
    const v = Object.fromEntries(rows.map((r) => [r.label, r.value]));
    expect(v['Property purpose']).toBe('Buying');
    expect(v['Preferred locations']).toBe('Richmond, Hawthorn');
    expect(v['Minimum / Maximum bedrooms']).toBe('3 min');
    expect(v['Bathrooms / Parking']).toBe('2 Parking');
    expect(v['Budget minimum / maximum']).toBe('Up to $950k');
    expect(v['Purchase timeframe']).toBeNull();
    expect(preferenceProfile(null).every((r) => r.value === null)).toBe(true);
  });

  it('the insight sentence says nothing it was not given', () => {
    const s = insightSentence({ topSuburb: { suburb: 'Kew', searches: 12, change: 20 }, saves: { now: 4, before: 2, change: 100, activeAlerts: 1 }, conversion: { now: 2, before: 3, enquiries: 2, views: 100 } });
    expect(s).toBe('Kew is the most searched suburb this month (12 searches, up 20% on last month). Saved-property activity is rising (+100%). Enquiry conversion has declined from 3% to 2%.');
    expect(insightSentence({ topSuburb: null, saves: { now: 0, before: 0, change: null, activeAlerts: 0 }, conversion: { now: null, before: null, enquiries: 0, views: 0 } })).toBe(
      'No searches were recorded this month.',
    );
  });

  it('the seeker summary and the search pattern', () => {
    const h = { name: 'Alex Morgan', interests: ['buyer'], counts: { saved: 2, activeAlerts: 1, enquiries: 0 } } as unknown as SeekerHeader;
    expect(seekerSummary(h, { suburbs: ['Kew', 'Richmond'], budget: '$800k–$950k', propertyType: 'house' })).toBe(
      'Alex is active as a buyer, mostly houses in Kew and Richmond, with a stated budget of $800k–$950k. They have saved 2 properties and set up 1 active alert.',
    );
    expect(searchPattern([])).toBeNull();
    expect(
      searchPattern([
        { suburb: 'Kew', channel: 'sale', query: { bedrooms: 3, propertyType: 'house', priceTo: 900000 } },
        { suburb: 'Kew', channel: 'sale', query: { bedrooms: 3 } },
        { suburb: 'Richmond', channel: 'sale', query: null },
      ]),
    ).toBe('Recurring searches centre on 3+ bedroom houses to buy in Kew and Richmond (Up to $900k).');
  });
});
