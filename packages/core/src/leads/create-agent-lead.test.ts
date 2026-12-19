import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import type { Db } from '@repo/db';
import { agentLeadInputSchema } from './lead-schema';
import { createAgentLead, AgentLeadError } from './create-agent-lead';

const good = {
  kind: 'appraisal',
  name: 'Ada Buyer',
  email: 'ada@example.com',
  message: 'Please appraise my home, thank you.',
  streetNumber: '12',
  street: 'Henry Street',
  suburb: 'Pakenham',
  state: 'VIC',
  postcode: '3810',
};

/** A database that answers every statement with no rows, and keeps what it was asked. */
function emptyDb() {
  const asked: string[] = [];
  const d = new PgDialect();
  const db = {
    execute: async (q: SQL) => {
      asked.push(d.sqlToQuery(q).sql.toLowerCase());
      return [];
    },
    transaction: async () => {
      throw new Error('must not write');
    },
  } as unknown as Db;
  return { db, asked };
}

describe('a lead from a Find agents card (DETAIL-PAGES-PLAN step 5)', () => {
  it('takes only an enquiry or an appraisal, and never who receives it', () => {
    expect(agentLeadInputSchema.safeParse({ ...good, kind: 'offer' }).success).toBe(false);
    const parsed = agentLeadInputSchema.parse({ ...good, agencyId: 'x', assignedTo: 'y', status: 'won' });
    expect(parsed).not.toHaveProperty('agencyId');
    expect(parsed).not.toHaveProperty('assignedTo');
    expect(parsed).not.toHaveProperty('status');
  });

  it('needs the address it is about', () => {
    expect(agentLeadInputSchema.safeParse({ ...good, postcode: '' }).success).toBe(false);
    expect(agentLeadInputSchema.safeParse({ ...good, street: '' }).success).toBe(false);
  });

  it('refuses an agent the public cannot see, and writes nothing', async () => {
    const { db, asked } = emptyDb();
    await expect(createAgentLead(db, { agentUserId: '00000000-0000-4000-8000-000000000001' }, good)).rejects.toBeInstanceOf(AgentLeadError);
    // The visibility rule is the directory's: active, not removed, agency not suspended, a public or recent sale.
    expect(asked[0]).toContain("m.status = 'active'");
    expect(asked[0]).toContain('m.removed_at is null');
    expect(asked[0]).toContain("status = 'suspended'");
    expect(asked[0]).toContain("interval '12 months'");
  });

  it('refuses an agency with nothing public, and a malformed id without asking the database', async () => {
    const { db, asked } = emptyDb();
    await expect(createAgentLead(db, { agencyId: '00000000-0000-4000-8000-000000000002' }, good)).rejects.toBeInstanceOf(AgentLeadError);
    await expect(createAgentLead(db, { agencyId: "x' or 1=1 --" }, good)).rejects.toBeInstanceOf(AgentLeadError);
    expect(asked).toHaveLength(1);
  });
});
