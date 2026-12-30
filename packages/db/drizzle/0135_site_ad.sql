-- ADR 0147: the three ad slots beside /search and /sold, set by a platform admin. One new server-only table (RLS on,
-- no grants, ADR 0017). Additive and safe to run twice.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "site_ad" (
	"slot" integer PRIMARY KEY NOT NULL,
	"image_key" text,
	"link_url" text,
	"alt" text DEFAULT '' NOT NULL,
	"live" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_ad_slot_check" CHECK ("slot" between 1 and 3)
);--> statement-breakpoint
ALTER TABLE "site_ad" ENABLE ROW LEVEL SECURITY;
