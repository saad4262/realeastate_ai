-- ADR 0118: Facebook and Instagram are separate connections, each a person's or the agency's; LinkedIn Company Pages
-- for the agency. Two enum values (compared as text below: a value added in this transaction cannot be a literal in
-- it), a Page's owner (null = the agency's, the only kind the inbox routes to), and the CHECKs that follow. Additive:
-- every existing Page is the agency's, so both unique indexes hold for the rows already there.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
ALTER TYPE "public"."integration_provider" ADD VALUE IF NOT EXISTS 'instagram';--> statement-breakpoint
ALTER TYPE "public"."integration_provider" ADD VALUE IF NOT EXISTS 'linkedin_org';--> statement-breakpoint
ALTER TABLE "social_page" ADD COLUMN IF NOT EXISTS "owner_user_id" uuid;--> statement-breakpoint
ALTER TABLE "social_page" DROP CONSTRAINT IF EXISTS "social_page_owner_user_id_user_id_fk";--> statement-breakpoint
ALTER TABLE "social_page" ADD CONSTRAINT "social_page_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
DROP INDEX IF EXISTS "social_page_external_idx";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_page_external_idx" ON "social_page" USING btree ("platform","external_id") WHERE "social_page"."owner_user_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_page_owner_external_idx" ON "social_page" USING btree ("owner_user_id","platform","external_id") WHERE "social_page"."owner_user_id" is not null;--> statement-breakpoint
ALTER TABLE "social_page" DROP CONSTRAINT IF EXISTS "social_page_platform_check";--> statement-breakpoint
ALTER TABLE "social_page" ADD CONSTRAINT "social_page_platform_check" CHECK (platform IN ('facebook', 'instagram', 'linkedin'));--> statement-breakpoint
-- A person's own Page is a Facebook Page; an Instagram row is only the agency's inbox; a Company Page is the agency's.
ALTER TABLE "social_page" DROP CONSTRAINT IF EXISTS "social_page_owner_check";--> statement-breakpoint
ALTER TABLE "social_page" ADD CONSTRAINT "social_page_owner_check" CHECK (owner_user_id IS NULL OR platform = 'facebook');--> statement-breakpoint
ALTER TABLE "integration_account" DROP CONSTRAINT IF EXISTS "integration_account_owner_type_ok";--> statement-breakpoint
ALTER TABLE "integration_account" ADD CONSTRAINT "integration_account_owner_type_ok" CHECK (
  (provider::text IN ('google_calendar', 'outlook_calendar', 'linkedin') AND owner_type = 'user')
  OR (provider::text IN ('google_reviews', 'linkedin_org') AND owner_type = 'agency')
  OR provider::text IN ('zoom', 'google_sheets', 'gmail', 'outlook_mail', 'tiktok', 'meta_pages', 'instagram')
);
