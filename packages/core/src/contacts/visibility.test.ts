import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { contactAccessColumns, narrowedContactIdsSql } from './visibility';

const text = (q: ReturnType<typeof sql>) => new PgDialect().sqlToQuery(q).sql.replace(/\s+/g, ' ');

describe('contact visibility and offers (ADR 0137)', () => {
  it('an offer assigned to an agent shows them the contact; an offer never does through a listing', () => {
    const q = text(narrowedContactIdsSql('agent-1', sql`'agency-1'`));
    // The assigned branch has no kind filter; the listing branch keeps it.
    expect(q).toMatch(/and \(l\.assigned_to = \$\d+ or \(l\.kind <> 'offer' and exists \(select 1 from listing_agent la/);
  });

  it("can()'s facts count an offer's assignee too", () => {
    const cols = contactAccessColumns(sql`c.id`, sql`c.agency_id`);
    expect(text(cols.leadAssigneeIds)).not.toContain("'offer'");
    expect(text(cols.listingAgentIds)).toContain("l.kind <> 'offer'");
  });
});
