-- ADR 0144 (the Stitch Agency & Team workspace) and ADR 0145 (owner-only HR vault). Additive only and safe to run
-- twice: four new server-only tables (RLS on, no grants, ADR 0017), nullable columns on membership and agent_profile
-- (hr_access has a constant default: metadata-only), member numbers for existing members in join order, and an
-- insert trigger that numbers new ones from member_counter (the listing_counter pattern, ADR 0139).
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "agent_target" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"quarter_start" date NOT NULL,
	"metric" varchar(32) NOT NULL,
	"target" numeric(14, 2) NOT NULL,
	"set_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "hr_document" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"category" varchar(40) NOT NULL,
	"title" text NOT NULL,
	"reference" varchar(120),
	"issued_on" date,
	"expires_on" date,
	"status" varchar(24) DEFAULT 'on_file' NOT NULL,
	"storage_key" text,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "member_counter" (
	"agency_id" uuid PRIMARY KEY NOT NULL,
	"last" integer DEFAULT 0 NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "member_hr" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"home_address_enc" text,
	"emergency_name" text,
	"emergency_relation" varchar(60),
	"emergency_phone_enc" text,
	"bank_bsb_enc" text,
	"bank_account_enc" text,
	"bank_account_last4" varchar(4),
	"super_fund" text,
	"pay_type" varchar(60),
	"leave_annual_days" numeric(5, 1),
	"leave_personal_days" numeric(5, 1),
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "agent_profile" ADD COLUMN IF NOT EXISTS "reiv_membership" varchar(120);--> statement-breakpoint
ALTER TABLE "agent_profile" ADD COLUMN IF NOT EXISTS "cpd_points" integer;--> statement-breakpoint
ALTER TABLE "agent_profile" ADD COLUMN IF NOT EXISTS "cpd_required" integer;--> statement-breakpoint
ALTER TABLE "agent_profile" ADD COLUMN IF NOT EXISTS "cpd_year" integer;--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN IF NOT EXISTS "member_number" integer;--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN IF NOT EXISTS "position_title" varchar(120);--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN IF NOT EXISTS "department" varchar(80);--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN IF NOT EXISTS "employment_type" varchar(60);--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN IF NOT EXISTS "reports_to" uuid;--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN IF NOT EXISTS "office_extension" varchar(20);--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN IF NOT EXISTS "working_hours" varchar(80);--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN IF NOT EXISTS "preferred_channel" varchar(60);--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN IF NOT EXISTS "mandate" text;--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN IF NOT EXISTS "approval_authority" text[];--> statement-breakpoint
ALTER TABLE "membership" ADD COLUMN IF NOT EXISTS "hr_access" boolean DEFAULT false NOT NULL;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "agent_target" ADD CONSTRAINT "agent_target_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "agent_target" ADD CONSTRAINT "agent_target_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "agent_target" ADD CONSTRAINT "agent_target_set_by_user_id_fk" FOREIGN KEY ("set_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "hr_document" ADD CONSTRAINT "hr_document_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "hr_document" ADD CONSTRAINT "hr_document_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "hr_document" ADD CONSTRAINT "hr_document_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "member_counter" ADD CONSTRAINT "member_counter_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "member_hr" ADD CONSTRAINT "member_hr_agency_id_agency_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agency"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "member_hr" ADD CONSTRAINT "member_hr_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "member_hr" ADD CONSTRAINT "member_hr_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "agent_target_one_idx" ON "agent_target" USING btree ("agency_id","user_id","quarter_start","metric");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "hr_document_member_idx" ON "hr_document" USING btree ("agency_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "member_hr_member_idx" ON "member_hr" USING btree ("agency_id","user_id");--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "membership" ADD CONSTRAINT "membership_reports_to_user_id_fk" FOREIGN KEY ("reports_to") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
-- Existing members get numbers in join order, after any number their agency already has (a second run numbers none).
UPDATE "membership" m SET "member_number" = s.n FROM (
  SELECT x.id, coalesce((SELECT max(y.member_number) FROM membership y WHERE y.agency_id = x.agency_id), 0)
           + row_number() OVER (PARTITION BY x.agency_id ORDER BY x.joined_at NULLS LAST, x.created_at, x.id) AS n
  FROM membership x WHERE x.member_number IS NULL
) s WHERE m.id = s.id;--> statement-breakpoint
INSERT INTO "member_counter" ("agency_id", "last")
  SELECT agency_id, max(member_number) FROM membership WHERE member_number IS NOT NULL GROUP BY agency_id
ON CONFLICT ("agency_id") DO UPDATE SET "last" = greatest(member_counter.last, excluded.last);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "membership_agency_number_idx" ON "membership" USING btree ("agency_id","member_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "membership_reports_to_idx" ON "membership" USING btree ("reports_to") WHERE reports_to is not null;--> statement-breakpoint
-- New members take the next number; the upsert holds the agency's counter row until the transaction ends.
CREATE OR REPLACE FUNCTION public.membership_assign_number()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.member_number IS NULL THEN
    INSERT INTO member_counter AS c (agency_id, last) VALUES (NEW.agency_id, 1)
    ON CONFLICT (agency_id) DO UPDATE SET last = c.last + 1
    RETURNING c.last INTO NEW.member_number;
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.membership_assign_number() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
DROP TRIGGER IF EXISTS membership_assign_number ON membership;--> statement-breakpoint
CREATE TRIGGER membership_assign_number
  BEFORE INSERT ON membership
  FOR EACH ROW EXECUTE FUNCTION public.membership_assign_number();--> statement-breakpoint
-- Server only (ADR 0017): RLS on, no grants, no policy.
ALTER TABLE "member_counter" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "agent_target" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "member_hr" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "hr_document" ENABLE ROW LEVEL SECURITY;
