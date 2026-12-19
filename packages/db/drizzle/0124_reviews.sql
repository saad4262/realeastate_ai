-- ADR 0126: reviews of agents and agencies, and reports of them. Two new tables, nothing existing is touched. Safe to run twice.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "review" (
	"id" uuid PRIMARY KEY DEFAULT uuid_v7() NOT NULL,
	"author_id" uuid NOT NULL REFERENCES "public"."user"("id") ON DELETE cascade,
	"agency_id" uuid NOT NULL REFERENCES "public"."agency"("id") ON DELETE cascade,
	"agent_user_id" uuid REFERENCES "public"."user"("id") ON DELETE cascade,
	"stars" integer NOT NULL CONSTRAINT "review_stars_check" CHECK ("stars" BETWEEN 1 AND 5),
	"comment" text DEFAULT '' NOT NULL CONSTRAINT "review_comment_check" CHECK (char_length("comment") <= 1000),
	"reply" text CONSTRAINT "review_reply_check" CHECK ("reply" IS NULL OR char_length("reply") BETWEEN 1 AND 1000),
	"replied_by" uuid REFERENCES "public"."user"("id") ON DELETE set null,
	"replied_at" timestamp with time zone,
	"hidden_at" timestamp with time zone,
	"hidden_by" uuid REFERENCES "public"."user"("id") ON DELETE set null,
	"hidden_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	-- Hidden always carries its reason (ADR 0126): an unexplained hide is what the Consumer Law worries about.
	CONSTRAINT "review_hidden_reason_check" CHECK ("hidden_at" IS NULL OR char_length(coalesce("hidden_reason", '')) >= 3)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "review_report" (
	"id" uuid PRIMARY KEY DEFAULT uuid_v7() NOT NULL,
	"review_id" uuid NOT NULL REFERENCES "public"."review"("id") ON DELETE cascade,
	"reporter_id" uuid NOT NULL REFERENCES "public"."user"("id") ON DELETE cascade,
	"reason" text NOT NULL CONSTRAINT "review_report_reason_check" CHECK (char_length("reason") BETWEEN 3 AND 500),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "review_author_agent_uq" ON "review" USING btree ("author_id","agent_user_id") WHERE "review"."agent_user_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "review_author_agency_uq" ON "review" USING btree ("author_id","agency_id") WHERE "review"."agent_user_id" is null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "review_agency_idx" ON "review" USING btree ("agency_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "review_agent_idx" ON "review" USING btree ("agent_user_id","created_at") WHERE "review"."agent_user_id" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "review_author_idx" ON "review" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "review_replied_by_idx" ON "review" USING btree ("replied_by") WHERE "review"."replied_by" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "review_hidden_by_idx" ON "review" USING btree ("hidden_by") WHERE "review"."hidden_by" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "review_report_once_uq" ON "review_report" USING btree ("review_id","reporter_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "review_report_reporter_idx" ON "review_report" USING btree ("reporter_id");--> statement-breakpoint
-- The server is the only door (ADR 0017): RLS on, no policies, so the browser's anon and authenticated roles read nothing.
ALTER TABLE "review" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "review_report" ENABLE ROW LEVEL SECURITY;
