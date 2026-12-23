import { sql } from 'drizzle-orm';
import { lead } from '@repo/db';

/**
 * How a closed lead ended (ADR 0134, migration 0126). `lead.status` stays the open/closed truth; this only says which
 * way a closed one went, so the board can show the design's Converted and Lost.
 */
export const LEAD_OUTCOMES = ['converted', 'lost'] as const;
export type LeadOutcome = (typeof LEAD_OUTCOMES)[number];

export function toOutcome(v: unknown): LeadOutcome | null {
  return v === 'converted' || v === 'lost' ? v : null;
}

/**
 * The outcome, read through the row rather than the column: on a database that has not run migration 0126 yet it is
 * null instead of an error, so this code can deploy before production is migrated (DEPLOY.md, expand first).
 * shortcut: once production has 0126, read `lead.outcome` directly.
 */
export const leadOutcomeSql = sql<string | null>`(to_jsonb(${lead}) ->> 'outcome')`;
