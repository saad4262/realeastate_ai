import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import type { Db } from '@repo/db';
import { fakeTransport } from '../email';
import { adminReviews, consoleReviews, notifyNewReview, publicReviews, ratings, reviewInputSchema, saveReview, ReviewError } from './index';

const AGENT = '00000000-0000-4000-8000-0000000000a1';
const AGENCY = '00000000-0000-4000-8000-0000000000b1';

/** A database whose execute() answers each statement in turn with the rows given, and refuses to write. */
function scripted(answers: unknown[][]) {
  const asked: string[] = [];
  const d = new PgDialect();
  const db = {
    execute: async (q: SQL) => {
      asked.push(d.sqlToQuery(q).sql.toLowerCase());
      return answers.shift() ?? [];
    },
    transaction: async () => {
      throw new Error('must not write');
    },
  } as unknown as Db;
  return { db, asked };
}

describe('site reviews (ADR 0128)', () => {
  it('takes 1 to 5 whole stars and up to 1,000 characters', () => {
    expect(reviewInputSchema.safeParse({ stars: 0 }).success).toBe(false);
    expect(reviewInputSchema.safeParse({ stars: 6 }).success).toBe(false);
    expect(reviewInputSchema.safeParse({ stars: 4.5 }).success).toBe(false);
    expect(reviewInputSchema.safeParse({ stars: '4', comment: 'x'.repeat(1001) }).success).toBe(false);
    expect(reviewInputSchema.parse({ stars: '4' })).toEqual({ stars: 4, comment: '' });
  });

  it('refuses an unverified email, and a member of the agency, before writing anything', async () => {
    const buyer = { userId: '00000000-0000-4000-8000-0000000000c1' };
    const unverified = scripted([[{ agency_id: AGENCY }], [{ verified: false, member: false }]]);
    await expect(saveReview(unverified.db, buyer, { agentUserId: AGENT }, { stars: 5 })).rejects.toThrow(/Confirm your email/);
    // Verified is read from auth.users on the server, never from the browser.
    expect(unverified.asked[1]).toContain('auth.users');
    expect(unverified.asked[1]).toContain('email_confirmed_at is not null');

    const member = scripted([[{ agency_id: AGENCY }], [{ verified: true, member: true }]]);
    await expect(saveReview(member.db, buyer, { agencyId: AGENCY }, { stars: 5 })).rejects.toThrow(/own agency/);

    const hidden = scripted([[]]);
    await expect(saveReview(hidden.db, buyer, { agencyId: AGENCY }, { stars: 5 })).rejects.toBeInstanceOf(ReviewError);
  });

  it('every read is one statement, and hidden reviews never count', async () => {
    const r = scripted([[{ kind: 'agent', id: AGENT, stars: '4.5', count: 2, last_year: 1 }, { kind: 'agency', id: AGENCY, stars: 4, count: 3, last_year: '3' }]]);
    const out = await ratings(r.db, { agents: [AGENT, 'not-a-uuid'], agencies: [AGENCY] });
    expect(r.asked).toHaveLength(1);
    expect(r.asked[0]?.match(/hidden_at is null/g)).toHaveLength(2);
    expect(out.agents.get(AGENT)).toEqual({ stars: 4.5, count: 2, lastYear: 1 });
    expect(out.agencies.get(AGENCY)).toEqual({ stars: 4, count: 3, lastYear: 3 });
    // "N reviews in last 12 months" on the cards: counted in the same statement.
    expect(r.asked[0]?.match(/interval '12 months'/g)).toHaveLength(2);

    const p = scripted([[]]);
    await publicReviews(p.db, { agencyId: AGENCY });
    expect(p.asked).toHaveLength(1);
    expect(p.asked[0]).toContain('hidden_at is null');
    // The author's first name only.
    expect(p.asked[0]).toContain("split_part(trim(au.name), ' ', 1)");
  });

  it('the console list is the actor agency only; the admin list is platform admins only', async () => {
    const c = scripted([[]]);
    expect(await consoleReviews(c.db, { userId: 'u', agencyId: AGENCY, membershipRole: 'agent' })).toEqual([]);
    expect(c.asked[0]).toContain('r.agency_id = $');
    const none = scripted([]);
    expect(await consoleReviews(none.db, { userId: 'u' })).toEqual([]);
    expect(await adminReviews(none.db, { userId: 'u', agencyId: AGENCY, membershipRole: 'owner' })).toEqual([]);
    expect(none.asked).toHaveLength(0);
  });

  it('emails the agent and the owner what the buyer wrote, each with their own way to reply', async () => {
    const { db, asked } = scripted([[
      { email: 'agent@a.test', name: 'Sam Agent', role: 'agent', is_agent: true, agency_name: 'Alpha', agent_name: 'Sam Agent', stars: 4, comment: 'Very helpful' },
      { email: 'owner@a.test', name: 'Olive Owner', role: 'owner', is_agent: false, agency_name: 'Alpha', agent_name: 'Sam Agent', stars: 4, comment: 'Very helpful' },
    ]]);
    const transport = fakeTransport();
    const out = await notifyNewReview(db, { mailer: { sender: { from: { email: 'n@site.test', name: 'Site' }, postalAddress: '1 Test St, Sydney NSW 2000' }, transport }, urls: { agentUrl: 'https://agents.x', agencyUrl: 'https://agency.x' } }, 'r-1');
    expect(out).toEqual({ sent: 2, failed: 0 });
    // A hidden review is never announced.
    expect(asked[0]).toContain('r.hidden_at is null');
    const [toAgent, toOwner] = transport.sent as unknown as { subject: string; text: string }[];
    expect(toAgent?.subject).toBe('A new 4-star review');
    expect(toAgent?.text).toContain('About you');
    expect(toAgent?.text).toContain('https://agents.x/my-reviews');
    expect(toOwner?.text).toContain('About Sam Agent');
    expect(toOwner?.text).toContain('https://agency.x/reviews');
    expect(toOwner?.text).toContain('Very helpful');
  });
});
