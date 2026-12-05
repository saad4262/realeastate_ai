-- ADR 0111: anonymous visitors (and the admin access log's index). A new table, a nullable column and indexes; nothing existing is rewritten.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE TABLE "site_visitor" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ip_hash" text,
	"guide_questions" integer DEFAULT 0 NOT NULL,
	"user_id" uuid,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "site_activity" ADD COLUMN "visitor_id" uuid;--> statement-breakpoint
ALTER TABLE "site_visitor" ADD CONSTRAINT "site_visitor_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "site_visitor_last_seen_idx" ON "site_visitor" USING btree ("last_seen_at" desc);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "site_visitor_ip_hash_idx" ON "site_visitor" USING btree ("ip_hash");--> statement-breakpoint
ALTER TABLE "site_activity" ADD CONSTRAINT "site_activity_visitor_id_site_visitor_id_fk" FOREIGN KEY ("visitor_id") REFERENCES "public"."site_visitor"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "platform_view_log_created_idx" ON "platform_view_log" USING btree ("created_at" desc);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "site_activity_visitor_idx" ON "site_activity" USING btree ("visitor_id","created_at" desc) WHERE "site_activity"."visitor_id" is not null;--> statement-breakpoint
-- Hand-written tail: a server-only table (ADR 0017): RLS on, no policy, no browser grant.
ALTER TABLE "site_visitor" ENABLE ROW LEVEL SECURITY;
