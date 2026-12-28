import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import { loadMember } from './member';
import {
  loadMemberActivity,
  loadMemberContacts,
  loadMemberLeads,
  loadMemberListings,
  loadMemberPerformance,
} from './member-tabs';

const agency = '11111111-1111-1111-1111-111111111111';
const member = '22222222-2222-2222-2222-222222222222';
const owner: Actor = { userId: 'u-owner', agencyId: agency, membershipRole: 'owner' };
const agent: Actor = { userId: 'u-agent', agencyId: agency, membershipRole: 'agent' };

function fakeDb(...results: unknown[][]) {
  let i = 0;
  const calls: unknown[] = [];
  const db = {
    execute: async (q: unknown) => {
      calls.push(q);
      return results[i++] ?? [];
    },
  } as unknown as Db;
  return { db, calls };
}

describe('member workspace loaders (ADR 0144)', () => {
  it('every loader refuses a member who may not manage the team, and a bad id', async () => {
    for (const fn of [
      loadMember,
      loadMemberListings,
      loadMemberLeads,
      loadMemberContacts,
      loadMemberPerformance,
      loadMemberActivity,
    ]) {
      await expect(
        (fn as (d: Db, a: Actor, u: string) => Promise<unknown>)(fakeDb().db, agent, member),
      ).rejects.toThrow('Forbidden');
      await expect(
        (fn as (d: Db, a: Actor, u: string) => Promise<unknown>)(fakeDb().db, owner, 'not-a-uuid'),
      ).rejects.toThrow();
    }
  });

  it('a member outside the agency is not found', async () => {
    await expect(loadMember(fakeDb([]).db, owner, member)).rejects.toThrow('not in this agency');
  });

  it('listings: one statement; live ones make the portfolio, sold and withdrawn do not', async () => {
    const recent = new Date(Date.now() - 10 * 86_400_000).toISOString();
    const { db, calls } = fakeDb([
      {
        id: 'l1',
        listing_number: 248,
        status: 'live',
        price_display: '$850k',
        price_from: '850000',
        price_to: '920000',
        sold_price: null,
        sold_date: null,
        role: 'lead',
        address: '12 Smith St',
        co_agents: ['Daniel'],
        enquiries: 42,
        inspections: 18,
        offers: 2,
      },
      {
        id: 'l2',
        listing_number: 247,
        status: 'under_offer',
        price_from: '700000',
        price_to: null,
        role: 'co',
        address: '24 Park Ave',
        enquiries: 1,
        inspections: 0,
        offers: 1,
      },
      {
        id: 'l3',
        listing_number: 214,
        status: 'sold',
        price_to: '1500000',
        sold_price: '1415000',
        sold_date: recent,
        role: 'lead',
        address: '91 Dover St',
        enquiries: 0,
        inspections: 0,
        offers: 0,
      },
    ]);
    const r = await loadMemberListings(db, owner, member);
    expect(calls).toHaveLength(1);
    expect(r).toMatchObject({ active: 2, underOffer: 1, soldLast90: 1, portfolioValue: 1_620_000 });
    expect(r.rows[0]).toMatchObject({
      number: 'AL-00248',
      role: 'Lead Agent',
      coAgents: ['Daniel'],
      enquiries: 42,
    });
    expect(r.rows[1]!.role).toBe('Co-Agent');
  });

  it('leads: hot = an offer, high urgency or qualified; pipeline sums offers only', async () => {
    const { db } = fakeDb([
      {
        id: 'a',
        kind: 'offer',
        status: 'new',
        offer_amount: '910000',
        ai_urgency: null,
        who: 'James',
      },
      {
        id: 'b',
        kind: 'enquiry',
        status: 'qualified',
        offer_amount: null,
        ai_urgency: null,
        who: 'Elena',
      },
      {
        id: 'c',
        kind: 'enquiry',
        status: 'new',
        offer_amount: '1',
        ai_urgency: 'low',
        who: 'Liam',
      },
    ]);
    expect(await loadMemberLeads(db, owner, member)).toMatchObject({
      open: 3,
      hot: 2,
      pipelineValue: 910_000,
    });
  });

  it('performance: two statements run together; targets keep known metrics and get their actual', async () => {
    const { db, calls } = fakeDb(
      [
        {
          quarter_start: '2026-10-01',
          volume: '8400000',
          last_volume: '7100000',
          sold: 3,
          new_listings: 9,
          appraisals: 14,
          avg_dom: 21,
          rating: { average: 4.9, count: 22 },
          targets: [
            { metric: 'volume', target: '8000000' },
            { metric: 'nonsense', target: '1' },
          ],
        },
      ],
      [],
    );
    const p = await loadMemberPerformance(db, owner, member);
    expect(calls).toHaveLength(2);
    expect(p).toMatchObject({
      volume: 8_400_000,
      sold: 3,
      avgDaysOnMarket: 21,
      rating: { average: 4.9, count: 22 },
    });
    expect(p.targets).toEqual([{ metric: 'volume', target: 8_000_000, actual: 8_400_000 }]);
  });
});
