-- ADR 0148: a new agency waits for a platform admin. approved_at null = waiting; the default now() approves every
-- agency that exists today (the user: the 19 already on the platform count as approved) and every insert except
-- registerAgency, which writes null. rejected_reason: why it was declined. Additive and safe to run twice.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
ALTER TABLE "agency" ADD COLUMN IF NOT EXISTS "approved_at" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "agency" ADD COLUMN IF NOT EXISTS "rejected_reason" text;
