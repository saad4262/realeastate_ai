-- ADR 0135: the Communication Centre. Additive only: two new tables (RLS on, no grants, ADR 0017; our social replies, per-person read state for social) and one nullable contact column with no default (metadata-only on Postgres) and a CHECK every existing row passes (all null). Safe to run twice.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_read" (
	"identity_id" uuid NOT NULL REFERENCES "public"."social_identity"("id") ON DELETE cascade,
	"user_id" uuid NOT NULL REFERENCES "public"."user"("id") ON DELETE cascade,
	"agency_id" uuid NOT NULL REFERENCES "public"."agency"("id") ON DELETE cascade,
	"last_read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_read_identity_id_user_id_pk" PRIMARY KEY("identity_id","user_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_reply" (
	"id" uuid PRIMARY KEY DEFAULT uuid_v7() NOT NULL,
	"agency_id" uuid NOT NULL REFERENCES "public"."agency"("id") ON DELETE cascade,
	"social_page_id" uuid NOT NULL REFERENCES "public"."social_page"("id") ON DELETE cascade,
	"identity_id" uuid NOT NULL REFERENCES "public"."social_identity"("id") ON DELETE cascade,
	"in_reply_to" uuid REFERENCES "public"."social_message"("id") ON DELETE set null,
	"kind" varchar(8) NOT NULL CONSTRAINT "social_reply_kind_check" CHECK ("kind" in ('dm', 'comment')),
	"text" text NOT NULL,
	"status" varchar(8) DEFAULT 'queued' NOT NULL CONSTRAINT "social_reply_status_check" CHECK ("status" in ('queued', 'sent', 'failed')),
	"error" text,
	"external_id" text,
	"sent_by" uuid REFERENCES "public"."user"("id") ON DELETE set null,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN IF NOT EXISTS "likelihood" varchar(11);--> statement-breakpoint
ALTER TABLE "contact" DROP CONSTRAINT IF EXISTS "contact_likelihood_check";--> statement-breakpoint
ALTER TABLE "contact" ADD CONSTRAINT "contact_likelihood_check" CHECK ("likelihood" is null or "likelihood" in ('very_likely', 'likely', 'moderate', 'low'));--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_read_user_idx" ON "social_read" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_read_agency_idx" ON "social_read" USING btree ("agency_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_reply_identity_idx" ON "social_reply" USING btree ("identity_id","created_at" desc);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_reply_agency_idx" ON "social_reply" USING btree ("agency_id","created_at" desc);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_reply_page_idx" ON "social_reply" USING btree ("social_page_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_reply_sent_by_idx" ON "social_reply" USING btree ("sent_by");--> statement-breakpoint
-- Server only (ADR 0017): RLS on, no grants, no policy.
ALTER TABLE "social_reply" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "social_read" ENABLE ROW LEVEL SECURITY;
