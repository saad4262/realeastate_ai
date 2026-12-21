-- ADR 0129: the agency's highlights on a listing. Additive: one nullable column, no default, no row is rewritten (metadata-only on Postgres). Safe to run twice.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN IF NOT EXISTS "highlights" jsonb;
