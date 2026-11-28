-- ADR 0108: the email code before an export. A new table only: nothing existing is locked or rewritten.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE TABLE "export_code" (
	"id" uuid PRIMARY KEY DEFAULT uuid_v7() NOT NULL,
	"agency_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "export_code" ADD CONSTRAINT "export_code_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "export_code" ADD CONSTRAINT "export_code_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "export_code_user_idx" ON "export_code" USING btree ("user_id","agency_id","created_at" desc);--> statement-breakpoint
-- Hand-written tail: a server-only table (ADR 0017): RLS on, no policy, no browser grant.
ALTER TABLE "export_code" ENABLE ROW LEVEL SECURITY;
