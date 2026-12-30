-- ADR 0149: the site plan's house outlines (Microsoft Global ML Building Footprints, ODbL) near our properties, and the
-- point each property was last looked around. Public reference data, empty until `pnpm --filter @repo/db db:footprints`
-- loads it. Additive and safe to run twice; the deployed code before this reads neither table.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "building_footprint" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" varchar(24) NOT NULL,
	"key" varchar(40) NOT NULL,
	"loaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "footprint_check" (
	"property_id" uuid PRIMARY KEY NOT NULL,
	"latitude" numeric(9, 6) NOT NULL,
	"longitude" numeric(9, 6) NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "footprint_check" ADD CONSTRAINT "footprint_check_property_id_property_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."property"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN NULL; END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "building_footprint_key_idx" ON "building_footprint" USING btree ("key");--> statement-breakpoint
-- The outline, by hand: Drizzle has no geometry type (as planning_zone.geom). The GiST index makes "outlines in this
-- lot" one index probe.
ALTER TABLE "building_footprint" ADD COLUMN IF NOT EXISTS "geom" geometry(Polygon, 4326) NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "building_footprint_geom_idx" ON "building_footprint" USING gist ("geom");--> statement-breakpoint
-- Server only (ADR 0017): RLS on, no grants, no policy.
ALTER TABLE "building_footprint" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "footprint_check" ENABLE ROW LEVEL SECURITY;
