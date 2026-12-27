import { describe, expect, it } from 'vitest';
import type { Db } from '@repo/db';
import type { Actor } from '../permissions';
import { logOffer, logOfferSchema, respondToOffer } from './offers';

const AGENCY = '11111111-1111-1111-1111-111111111111';
const LISTING = '33333333-3333-4333-8333-333333333333';
const OFFER = '55555555-5555-4555-8555-555555555555';
const owner: Actor = { userId: 'u-owner', agencyId: AGENCY, membershipRole: 'owner' };
const agent: Actor = { userId: 'u-agent', agencyId: AGENCY, membershipRole: 'agent' };

/**
 * A database that answers every select with `rows`, and keeps every row inserted and every update set. A transaction
 * runs on the same fake, so what was written inside one shows up here too.
 */
function fakeDb(rows: unknown[]) {
  const inserted: Record<string, unknown>[] = [];
  const updated: Record<string, unknown>[] = [];
  let selects = 0;
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from', 'where', 'innerJoin', 'leftJoin', 'insert', 'update']) chain[m] = () => chain;
  chain.values = (v: Record<string, unknown>) => {
    inserted.push(v);
    return chain;
  };
  chain.set = (v: Record<string, unknown>) => {
    updated.push(v);
    return chain;
  };
  chain.limit = () => {
    selects += 1;
    return Promise.resolve(rows);
  };
  chain.returning = () => Promise.resolve([{ id: 'lead-new', contactId: null }]);
  chain.then = (res: (v: unknown) => unknown) => Promise.resolve(undefined).then(res);
  chain.transaction = async (fn: (tx: unknown) => unknown) => fn(chain);
  return { db: chain as unknown as Db, inserted, updated, selects: () => selects };
}

const good = {
  listingId: LISTING,
  name: 'Ada Buyer',
  email: 'ADA@example.com',
  phone: null,
  amount: '910000',
  message: null,
  unconditional: false,
  depositPct: '10',
  financeDays: '21',
  settlementDays: '',
};

const liveSale = [{ id: LISTING, propertyId: 'p-1', channel: 'sale', status: 'live' }];

describe('logging an offer on a listing (ADR 0139)', () => {
  it('files it as an offer the agent holds, under review, with the terms as entered', async () => {
    const { db, inserted } = fakeDb(liveSale);
    await expect(logOffer(db, agent, good)).resolves.toEqual({ leadId: 'lead-new' });
    const row = inserted[0]!;
    expect(row).toMatchObject({
      kind: 'offer',
      source: 'manual',
      status: 'new',
      email: 'ada@example.com',
      offerAmount: '910000',
      offerStatus: 'under_review',
      offerUnconditional: false,
      offerDepositPct: '10',
      offerFinanceDays: 21,
      offerSettlementDays: null,
      assignedTo: 'u-agent',
      agencyId: AGENCY,
    });
    // The lead, its workflow event and the audit line, in one transaction.
    expect(inserted).toHaveLength(3);
    expect(inserted[2]).toMatchObject({ action: 'offer_logged', refId: 'lead-new', detail: { listingId: LISTING } });
  });

  it('refuses a bad offer before it reads anything', async () => {
    for (const bad of [
      { ...good, amount: '850k' },
      { ...good, amount: '0' },
      { ...good, email: 'not an email' },
      { ...good, name: ' ' },
      { ...good, depositPct: '101' },
      { ...good, financeDays: '2.5' },
      { ...good, listingId: 'x' },
    ]) {
      const { db, selects } = fakeDb(liveSale);
      await expect(logOffer(db, agent, bad)).rejects.toMatchObject({ code: 'invalid' });
      expect(selects()).toBe(0);
    }
  });

  it('refuses an unconditional offer with a finance clause', async () => {
    const { db } = fakeDb(liveSale);
    await expect(logOffer(db, agent, { ...good, unconditional: true })).rejects.toThrow(/unconditional/i);
    await expect(logOffer(db, agent, { ...good, unconditional: true, financeDays: '' })).resolves.toBeTruthy();
  });

  it('refuses a rental, a sold or withdrawn listing, and one outside your scope', async () => {
    for (const [l, code] of [
      [{ ...liveSale[0], channel: 'rent' }, 'invalid'],
      [{ ...liveSale[0], channel: 'leased' }, 'invalid'],
      [{ ...liveSale[0], status: 'sold' }, 'invalid'],
      [{ ...liveSale[0], status: 'withdrawn' }, 'invalid'],
    ] as const) {
      const { db, inserted } = fakeDb([l]);
      await expect(logOffer(db, agent, good)).rejects.toMatchObject({ code });
      expect(inserted).toHaveLength(0);
    }
    const none = fakeDb([]);
    await expect(logOffer(none.db, agent, good)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('needs an agency', async () => {
    const { db } = fakeDb(liveSale);
    await expect(logOffer(db, { userId: 'u', agencyId: null } as unknown as Actor, good)).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('never parses money out of words', () => {
    expect(logOfferSchema.safeParse({ ...good, amount: '$1.2m' }).success).toBe(false);
    expect(logOfferSchema.parse(good).amount).toBe(910000);
  });
});

describe('answering an offer (ADR 0139)', () => {
  const offerOf = (assignedTo: string | null, kind = 'offer') => [{ id: OFFER, agencyId: AGENCY, listingId: LISTING, assignedTo, kind }];

  it('a counter carries its figure; any other answer clears it; the triage status is not touched', async () => {
    const c = fakeDb(offerOf('u-agent'));
    await respondToOffer(c.db, agent, OFFER, { status: 'countered', counterAmount: 950000 });
    expect(c.updated[0]).toMatchObject({ offerStatus: 'countered', offerCounterAmount: '950000' });
    expect(c.updated[0]).not.toHaveProperty('status');
    expect(c.inserted[0]).toMatchObject({ action: 'offer_responded', refId: OFFER, detail: { listingId: LISTING, status: 'countered' } });

    const a = fakeDb(offerOf('u-agent'));
    await respondToOffer(a.db, agent, OFFER, { status: 'accepted', counterAmount: 950000 });
    expect(a.updated[0]).toMatchObject({ offerStatus: 'accepted', offerCounterAmount: null });
  });

  it('a counter needs a figure in dollars', async () => {
    for (const counterAmount of [null, 0, '950k']) {
      const { db, updated } = fakeDb(offerOf('u-agent'));
      await expect(respondToOffer(db, agent, OFFER, { status: 'countered', counterAmount: counterAmount as number })).rejects.toMatchObject({ code: 'invalid' });
      expect(updated).toHaveLength(0);
    }
  });

  it("another agent's offer, an enquiry, a bad id and an unknown answer are refused", async () => {
    const other = fakeDb(offerOf('u-someone-else'));
    await expect(respondToOffer(other.db, agent, OFFER, { status: 'accepted' })).rejects.toMatchObject({ code: 'not_found' });
    expect(other.updated).toHaveLength(0);

    const enquiry = fakeDb(offerOf('u-agent', 'enquiry'));
    await expect(respondToOffer(enquiry.db, agent, OFFER, { status: 'accepted' })).rejects.toMatchObject({ code: 'not_found' });

    const bad = fakeDb(offerOf('u-agent'));
    await expect(respondToOffer(bad.db, agent, 'x', { status: 'accepted' })).rejects.toMatchObject({ code: 'not_found' });
    await expect(respondToOffer(bad.db, agent, OFFER, { status: 'won' as never })).rejects.toMatchObject({ code: 'invalid' });
    expect(bad.selects()).toBe(0);
  });

  it('an admin answers any offer in the agency', async () => {
    const { db, updated } = fakeDb(offerOf('u-someone-else'));
    await respondToOffer(db, owner, OFFER, { status: 'declined' });
    expect(updated[0]).toMatchObject({ offerStatus: 'declined' });
  });
});
