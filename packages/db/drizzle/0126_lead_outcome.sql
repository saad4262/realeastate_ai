-- ADR 0134: how a closed lead ended, converted or lost. Additive: one nullable column, no default, no row is rewritten (metadata-only on Postgres), and a CHECK every existing row passes (all null). Safe to run twice.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "outcome" varchar(9);--> statement-breakpoint
ALTER TABLE "lead" DROP CONSTRAINT IF EXISTS "lead_outcome_check";--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_outcome_check" CHECK ("outcome" is null or ("status" = 'closed' and "outcome" in ('converted', 'lost')));
