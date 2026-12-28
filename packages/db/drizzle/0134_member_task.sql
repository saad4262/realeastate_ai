-- ADR 0144: a responsibility given to a member (staff Assigned Responsibilities, Create task from chat). One new
-- server-only table (RLS on, no grants, ADR 0017). Additive and safe to run twice.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "member_task" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"assigned_to" uuid NOT NULL,
	"title" text NOT NULL,
	"category" varchar(40),
	"listing_id" uuid,
	"about_user_id" uuid,
	"due_at" timestamp with time zone,
	"status" varchar(16) DEFAULT 'open' NOT NULL,
	"created_by" uuid,
	"team_thread_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "member_task" ADD CONSTRAINT "member_task_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "member_task" ADD CONSTRAINT "member_task_assigned_to_user_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "member_task" ADD CONSTRAINT "member_task_listing_id_listing_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listing"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "member_task" ADD CONSTRAINT "member_task_about_user_id_user_id_fk" FOREIGN KEY ("about_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "member_task" ADD CONSTRAINT "member_task_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_task_assignee_idx" ON "member_task" USING btree ("agency_id","assigned_to","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_task_listing_idx" ON "member_task" USING btree ("listing_id") WHERE listing_id is not null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "member_task_about_idx" ON "member_task" USING btree ("about_user_id") WHERE about_user_id is not null;--> statement-breakpoint
ALTER TABLE "member_task" ENABLE ROW LEVEL SECURITY;
