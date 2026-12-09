-- ADR 0115: the agency's own Facebook Pages and linked Instagram accounts. Three new tables (RLS on, no grants, ADR 0017),
-- one enum value (compared as text below: a value added in this transaction cannot be used as a literal in it).
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
ALTER TYPE "public"."integration_provider" ADD VALUE IF NOT EXISTS 'meta_pages';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_identity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"platform" varchar(16) NOT NULL,
	"external_user_id" text NOT NULL,
	"display_name" text,
	"contact_id" uuid,
	"linked_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_message" (
	"id" uuid PRIMARY KEY DEFAULT uuid_v7() NOT NULL,
	"agency_id" uuid NOT NULL,
	"social_page_id" uuid NOT NULL,
	"identity_id" uuid NOT NULL,
	"platform" varchar(16) NOT NULL,
	"kind" varchar(8) NOT NULL,
	"external_id" text NOT NULL,
	"text" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"intent" varchar(8),
	"intent_status" varchar(10),
	"intent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_page" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"integration_account_id" uuid,
	"platform" varchar(16) NOT NULL,
	"external_id" text NOT NULL,
	"parent_external_id" text,
	"name" text NOT NULL,
	"page_token_enc" text,
	"connected_by" uuid,
	"subscribed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "social_identity" ADD CONSTRAINT "social_identity_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_identity" ADD CONSTRAINT "social_identity_contact_id_contact_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_identity" ADD CONSTRAINT "social_identity_linked_by_user_id_fk" FOREIGN KEY ("linked_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_message" ADD CONSTRAINT "social_message_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_message" ADD CONSTRAINT "social_message_social_page_id_social_page_id_fk" FOREIGN KEY ("social_page_id") REFERENCES "public"."social_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_message" ADD CONSTRAINT "social_message_identity_id_social_identity_id_fk" FOREIGN KEY ("identity_id") REFERENCES "public"."social_identity"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_page" ADD CONSTRAINT "social_page_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_page" ADD CONSTRAINT "social_page_integration_account_id_integration_account_id_fk" FOREIGN KEY ("integration_account_id") REFERENCES "public"."integration_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_page" ADD CONSTRAINT "social_page_connected_by_user_id_fk" FOREIGN KEY ("connected_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_identity_external_idx" ON "social_identity" USING btree ("agency_id","platform","external_user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_identity_contact_idx" ON "social_identity" USING btree ("contact_id") WHERE "social_identity"."contact_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_message_external_idx" ON "social_message" USING btree ("platform","external_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_message_agency_idx" ON "social_message" USING btree ("agency_id","sent_at" desc);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_message_identity_idx" ON "social_message" USING btree ("identity_id","sent_at" desc);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_message_pending_idx" ON "social_message" USING btree ("created_at") WHERE "social_message"."intent_status" is null;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_page_external_idx" ON "social_page" USING btree ("platform","external_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_page_agency_idx" ON "social_page" USING btree ("agency_id");--> statement-breakpoint
ALTER TABLE "social_page" ADD CONSTRAINT "social_page_platform_check" CHECK (platform IN ('facebook', 'instagram'));--> statement-breakpoint
ALTER TABLE "social_identity" ADD CONSTRAINT "social_identity_platform_check" CHECK (platform IN ('facebook', 'instagram'));--> statement-breakpoint
ALTER TABLE "social_message" ADD CONSTRAINT "social_message_platform_check" CHECK (platform IN ('facebook', 'instagram'));--> statement-breakpoint
ALTER TABLE "social_message" ADD CONSTRAINT "social_message_kind_check" CHECK (kind IN ('dm', 'comment'));--> statement-breakpoint
ALTER TABLE "social_message" ADD CONSTRAINT "social_message_intent_check" CHECK (intent IS NULL OR intent IN ('selling', 'buying', 'renting', 'other'));--> statement-breakpoint
-- Meta Pages are the agency's only, never a person's.
ALTER TABLE "integration_account" DROP CONSTRAINT IF EXISTS "integration_account_owner_type_ok";--> statement-breakpoint
ALTER TABLE "integration_account" ADD CONSTRAINT "integration_account_owner_type_ok" CHECK (
  (provider::text IN ('google_calendar', 'outlook_calendar') AND owner_type = 'user')
  OR (provider::text IN ('google_reviews', 'meta_pages') AND owner_type = 'agency')
  OR provider::text IN ('zoom', 'google_sheets', 'gmail', 'outlook_mail')
);--> statement-breakpoint
ALTER TABLE "social_page" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "social_identity" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "social_message" ENABLE ROW LEVEL SECURITY;
