-- ADR 0138: a past sale's agent by name, when they have no account here. Additive: one nullable column, no default, no row rewritten (metadata-only on Postgres). Safe to run twice.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN IF NOT EXISTS "sold_by_name" text;
