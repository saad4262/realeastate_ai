-- ADR 0124: the agency's estimated auction price on a listing. Additive: one nullable column, no default, no row is rewritten (metadata-only on Postgres). Safe to run twice.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN IF NOT EXISTS "auction_estimate" numeric(14, 2);
