-- ADR 0140: a member is an agent or staff (a fact about the person, not a permission; can() is unchanged). Additive and
-- safe to run twice: one new enum, one column with a constant default (metadata-only on Postgres 11+, no table rewrite),
-- so every existing member becomes an agent, which is what they all were. Nothing deleted or rewritten.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
DO $$ BEGIN CREATE TYPE "public"."member_kind" AS ENUM('agent', 'staff'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN IF NOT EXISTS "member_kind" "member_kind" DEFAULT 'agent' NOT NULL;
