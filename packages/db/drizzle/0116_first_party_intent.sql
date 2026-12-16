-- ADR 0114: first-party intent. Four nullable columns (no rewrite); FKs and a CHECK added NOT VALID (no scan under the lock) and validated after; two partial indexes (db:concurrent-indexes builds them first in production).
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "visitor_id" uuid;--> statement-breakpoint
ALTER TABLE "site_activity" ADD COLUMN "property_id" uuid;--> statement-breakpoint
ALTER TABLE "site_activity" ADD COLUMN "dwell_seconds" integer;--> statement-breakpoint
ALTER TABLE "site_visitor" ADD COLUMN "first_touch" jsonb;--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_visitor_id_site_visitor_id_fk" FOREIGN KEY ("visitor_id") REFERENCES "public"."site_visitor"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "site_activity" ADD CONSTRAINT "site_activity_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."property"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "site_activity" ADD CONSTRAINT "site_activity_dwell_seconds_check" CHECK (dwell_seconds IS NULL OR (dwell_seconds BETWEEN 1 AND 1800)) NOT VALID;--> statement-breakpoint
ALTER TABLE "lead" VALIDATE CONSTRAINT "lead_visitor_id_site_visitor_id_fk";--> statement-breakpoint
ALTER TABLE "site_activity" VALIDATE CONSTRAINT "site_activity_property_id_property_id_fk";--> statement-breakpoint
ALTER TABLE "site_activity" VALIDATE CONSTRAINT "site_activity_dwell_seconds_check";--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "lead_visitor_idx" ON "lead" USING btree ("visitor_id") WHERE "lead"."visitor_id" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "site_activity_property_idx" ON "site_activity" USING btree ("property_id","created_at" desc) WHERE "site_activity"."property_id" is not null;
