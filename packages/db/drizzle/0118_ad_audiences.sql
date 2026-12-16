-- ADR 0116: ad-audience consent on a contact (three nullable columns, no rewrite; its FK NOT VALID then validated), and two
-- new tables for the agency's ad destinations and what was sent (RLS on, no grants, ADR 0017).
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ad_destination" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"kind" varchar(24) NOT NULL,
	"dataset_id" text NOT NULL,
	"token_enc" text NOT NULL,
	"test_event_code" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ad_event" (
	"id" uuid PRIMARY KEY DEFAULT uuid_v7() NOT NULL,
	"agency_id" uuid NOT NULL,
	"destination_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"status" varchar(8) NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "ad_audience_consent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "ad_audience_consent_note" text;--> statement-breakpoint
ALTER TABLE "contact" ADD COLUMN "ad_audience_consent_by" uuid;--> statement-breakpoint
ALTER TABLE "ad_destination" ADD CONSTRAINT "ad_destination_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_destination" ADD CONSTRAINT "ad_destination_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_event" ADD CONSTRAINT "ad_event_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_event" ADD CONSTRAINT "ad_event_destination_id_ad_destination_id_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."ad_destination"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_event" ADD CONSTRAINT "ad_event_lead_id_lead_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."lead"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ad_destination_agency_kind_idx" ON "ad_destination" USING btree ("agency_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ad_event_destination_lead_idx" ON "ad_event" USING btree ("destination_id","lead_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ad_event_agency_idx" ON "ad_event" USING btree ("agency_id","created_at" desc);--> statement-breakpoint
ALTER TABLE "contact" ADD CONSTRAINT "contact_ad_audience_consent_by_user_id_fk" FOREIGN KEY ("ad_audience_consent_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "contact" VALIDATE CONSTRAINT "contact_ad_audience_consent_by_user_id_fk";--> statement-breakpoint
ALTER TABLE "ad_destination" ADD CONSTRAINT "ad_destination_kind_check" CHECK (kind IN ('meta_capi'));--> statement-breakpoint
ALTER TABLE "ad_event" ADD CONSTRAINT "ad_event_status_check" CHECK (status IN ('sent', 'refused'));--> statement-breakpoint
ALTER TABLE "ad_destination" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ad_event" ENABLE ROW LEVEL SECURITY;