-- ADR 0117: posts to Facebook, Instagram, LinkedIn and TikTok. Two new tables (RLS on, no grants, ADR 0017), two enum
-- values (compared as text below: a value added in this transaction cannot be used as a literal in it). Additive.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
ALTER TYPE "public"."integration_provider" ADD VALUE IF NOT EXISTS 'linkedin';--> statement-breakpoint
ALTER TYPE "public"."integration_provider" ADD VALUE IF NOT EXISTS 'tiktok';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_post" (
	"id" uuid PRIMARY KEY DEFAULT uuid_v7() NOT NULL,
	"agency_id" uuid NOT NULL,
	"owner_type" varchar(8) NOT NULL,
	"created_by" uuid,
	"caption" text DEFAULT '' NOT NULL,
	"media" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"listing_id" uuid,
	"ai_drafted" boolean DEFAULT false NOT NULL,
	"status" varchar(12) DEFAULT 'draft' NOT NULL,
	"scheduled_for" timestamp with time zone,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_post_target" (
	"id" uuid PRIMARY KEY DEFAULT uuid_v7() NOT NULL,
	"post_id" uuid NOT NULL,
	"agency_id" uuid NOT NULL,
	"platform" varchar(16) NOT NULL,
	"social_page_id" uuid,
	"integration_account_id" uuid,
	"options" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" varchar(12) DEFAULT 'pending' NOT NULL,
	"state" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"external_post_id" text,
	"url" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_check_at" timestamp with time zone,
	"last_error" text,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "social_post" ADD CONSTRAINT "social_post_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post" ADD CONSTRAINT "social_post_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post" ADD CONSTRAINT "social_post_listing_id_listing_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listing"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post" ADD CONSTRAINT "social_post_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post_target" ADD CONSTRAINT "social_post_target_post_id_social_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."social_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post_target" ADD CONSTRAINT "social_post_target_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post_target" ADD CONSTRAINT "social_post_target_social_page_id_social_page_id_fk" FOREIGN KEY ("social_page_id") REFERENCES "public"."social_page"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post_target" ADD CONSTRAINT "social_post_target_integration_account_id_integration_account_id_fk" FOREIGN KEY ("integration_account_id") REFERENCES "public"."integration_account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_post_agency_idx" ON "social_post" USING btree ("agency_id","created_at" desc);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_post_due_idx" ON "social_post" USING btree ("scheduled_for") WHERE "social_post"."status" = 'scheduled';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_post_target_post_idx" ON "social_post_target" USING btree ("post_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_post_target_due_idx" ON "social_post_target" USING btree ("next_check_at") WHERE "social_post_target"."status" in ('pending', 'processing');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_post_listing_idx" ON "social_post" USING btree ("listing_id") WHERE "social_post"."listing_id" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_post_target_page_idx" ON "social_post_target" USING btree ("social_page_id") WHERE "social_post_target"."social_page_id" is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_post_target_account_idx" ON "social_post_target" USING btree ("integration_account_id") WHERE "social_post_target"."integration_account_id" is not null;--> statement-breakpoint
ALTER TABLE "social_post" ADD CONSTRAINT "social_post_owner_type_check" CHECK (owner_type IN ('agency', 'user'));--> statement-breakpoint
ALTER TABLE "social_post" ADD CONSTRAINT "social_post_status_check" CHECK (status IN ('draft', 'scheduled', 'publishing', 'published', 'failed'));--> statement-breakpoint
-- CLAUDE.md #7: nothing leaves as a draft. Every post past draft was approved by a person (approved_by may be nulled
-- when that user is deleted; the time stays).
ALTER TABLE "social_post" ADD CONSTRAINT "social_post_approved_check" CHECK (status = 'draft' OR approved_at IS NOT NULL);--> statement-breakpoint
ALTER TABLE "social_post" ADD CONSTRAINT "social_post_scheduled_check" CHECK (status <> 'scheduled' OR scheduled_for IS NOT NULL);--> statement-breakpoint
ALTER TABLE "social_post_target" ADD CONSTRAINT "social_post_target_platform_check" CHECK (platform IN ('facebook', 'instagram', 'linkedin', 'tiktok'));--> statement-breakpoint
ALTER TABLE "social_post_target" ADD CONSTRAINT "social_post_target_status_check" CHECK (status IN ('pending', 'processing', 'published', 'failed'));--> statement-breakpoint
-- LinkedIn is a person's own profile; TikTok a person's or the agency's.
ALTER TABLE "integration_account" DROP CONSTRAINT IF EXISTS "integration_account_owner_type_ok";--> statement-breakpoint
ALTER TABLE "integration_account" ADD CONSTRAINT "integration_account_owner_type_ok" CHECK (
  (provider::text IN ('google_calendar', 'outlook_calendar', 'linkedin') AND owner_type = 'user')
  OR (provider::text IN ('google_reviews', 'meta_pages') AND owner_type = 'agency')
  OR provider::text IN ('zoom', 'google_sheets', 'gmail', 'outlook_mail', 'tiktok')
);--> statement-breakpoint
-- The assistant's new card (draft_social_post: saves a draft, never posts). NOT VALID then VALIDATE: the scan holds no
-- write lock on proposed_action.
ALTER TABLE "proposed_action" DROP CONSTRAINT IF EXISTS "proposed_action_tool_check";--> statement-breakpoint
ALTER TABLE "proposed_action" ADD CONSTRAINT "proposed_action_tool_check" CHECK (tool IN ('add_note', 'set_next_action', 'schedule_appointment', 'reschedule_appointment', 'cancel_appointment', 'send_template_email', 'create_dashboard', 'update_dashboard', 'assign_contacts', 'record_marketing_consent', 'withdraw_marketing_consent', 'update_contact', 'set_contact_archived', 'update_agent', 'remove_agent', 'send_email', 'message_colleagues', 'schedule_team_meeting', 'set_lead_status', 'assign_lead', 'create_lead', 'create_contact', 'plan_task', 'cancel_task', 'create_listing_draft', 'update_listing', 'withdraw_listing', 'submit_listing', 'invite_agent', 'set_up_skill', 'change_skill', 'create_workflow', 'change_workflow', 'create_template', 'remind', 'draft_email', 'switch_skill', 'save_buyer_brief', 'propose_ai_brief', 'send_template_sms', 'tag_contact', 'draft_social_post')) NOT VALID;--> statement-breakpoint
ALTER TABLE "proposed_action" VALIDATE CONSTRAINT "proposed_action_tool_check";--> statement-breakpoint
ALTER TABLE "social_post" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "social_post_target" ENABLE ROW LEVEL SECURITY;
