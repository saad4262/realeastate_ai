-- ADR 0151: a user row is a console account or a website account; email is unique per realm. Safe to run twice.
-- Order: column, backfill, the new unique index, THEN the old constraint goes, so email is never unguarded.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
DO $$ BEGIN CREATE TYPE "public"."user_realm" AS ENUM('console', 'web'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "realm" "user_realm" DEFAULT 'console' NOT NULL;--> statement-breakpoint
-- Website = no membership, no platform-admin row, no invite, and not signed up on the console (its form writes `name`).
UPDATE "user" u SET "realm" = 'web'
WHERE u."realm" = 'console'
  AND NOT EXISTS (SELECT 1 FROM "membership" m WHERE m."user_id" = u."id")
  AND NOT EXISTS (SELECT 1 FROM "platform_admin" p WHERE p."user_id" = u."id")
  AND NOT EXISTS (SELECT 1 FROM "agent_invite" i WHERE i."user_id" = u."id")
  AND NOT EXISTS (SELECT 1 FROM auth.users a WHERE a."id" = u."id" AND a."raw_user_meta_data" ? 'name');--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_email_realm_key" ON "user" USING btree ("email","realm");--> statement-breakpoint
ALTER TABLE "user" DROP CONSTRAINT IF EXISTS "user_email_unique";
