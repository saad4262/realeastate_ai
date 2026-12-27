-- ADR 0139: the listing workspace's missing facts. Additive only, safe to run twice, nothing deleted or rewritten:
-- one new server-only table (listing_counter, RLS on, no grants, ADR 0017); nullable columns with no default on
-- listing, lead and document (metadata-only on Postgres); CHECKs and a foreign key added NOT VALID, because every
-- existing row holds null in the new columns and passes them, so no scan is needed under the lock; one insert trigger
-- that numbers new listings. The counter starts each agency after its existing listings, so the numbers the
-- backfill (`pnpm --filter @repo/db db:backfill-listing-numbers`) gives older listings never meet a new one.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "listing_counter" (
	"agency_id" uuid PRIMARY KEY NOT NULL REFERENCES "public"."agency"("id") ON DELETE cascade,
	"last" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN IF NOT EXISTS "listing_number" integer;--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN IF NOT EXISTS "internal_description" text;--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN IF NOT EXISTS "features" jsonb;--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN IF NOT EXISTS "nathers_rating" numeric(3, 1);--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN IF NOT EXISTS "nearby_facilities" jsonb;--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN IF NOT EXISTS "authority_status" varchar(8);--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN IF NOT EXISTS "authority_signed_on" date;--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN IF NOT EXISTS "authority_expires_on" date;--> statement-breakpoint
ALTER TABLE "listing" ADD COLUMN IF NOT EXISTS "authority_ref" varchar(64);--> statement-breakpoint
ALTER TABLE "listing" DROP CONSTRAINT IF EXISTS "listing_phase2_check";--> statement-breakpoint
ALTER TABLE "listing" ADD CONSTRAINT "listing_phase2_check" CHECK (
  ("nathers_rating" is null or "nathers_rating" between 0 and 10)
  and ("authority_status" is null or "authority_status" in ('pending', 'signed', 'ended'))
  and ("authority_signed_on" is null or "authority_expires_on" is null or "authority_expires_on" >= "authority_signed_on")
  and ("features" is null or jsonb_typeof("features") = 'object')
  and ("nearby_facilities" is null or jsonb_typeof("nearby_facilities") = 'array')
) NOT VALID;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "offer_status" varchar(12);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "offer_counter_amount" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "offer_unconditional" boolean;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "offer_deposit_pct" numeric(5, 2);--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "offer_finance_days" integer;--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN IF NOT EXISTS "offer_settlement_days" integer;--> statement-breakpoint
ALTER TABLE "lead" DROP CONSTRAINT IF EXISTS "lead_offer_terms_check";--> statement-breakpoint
ALTER TABLE "lead" ADD CONSTRAINT "lead_offer_terms_check" CHECK (
  ("offer_status" is null or "offer_status" in ('under_review', 'accepted', 'countered', 'declined'))
  and ("offer_counter_amount" is null or ("offer_status" = 'countered' and "offer_counter_amount" > 0))
  and ("offer_deposit_pct" is null or "offer_deposit_pct" between 0 and 100)
  and ("offer_finance_days" is null or "offer_finance_days" between 0 and 365)
  and ("offer_settlement_days" is null or "offer_settlement_days" between 0 and 730)
  and ("kind" = 'offer' or ("offer_status" is null and "offer_unconditional" is null and "offer_deposit_pct" is null
       and "offer_finance_days" is null and "offer_settlement_days" is null))
) NOT VALID;--> statement-breakpoint
ALTER TABLE "document" ADD COLUMN IF NOT EXISTS "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "document" ADD COLUMN IF NOT EXISTS "verified_by" uuid;--> statement-breakpoint
ALTER TABLE "document" DROP CONSTRAINT IF EXISTS "document_verified_by_user_id_fk";--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_verified_by_user_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "listing_agency_number_idx" ON "listing" USING btree ("agency_id","listing_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_authority_expiry_idx" ON "listing" USING btree ("agency_id","authority_expires_on") WHERE authority_status = 'signed';--> statement-breakpoint
-- Each agency's counter starts after the listings it has. ON CONFLICT DO NOTHING: a second run leaves it alone.
INSERT INTO "listing_counter" ("agency_id", "last")
  SELECT "agency_id", count(*)::int FROM "listing" GROUP BY "agency_id"
  ON CONFLICT ("agency_id") DO NOTHING;--> statement-breakpoint
-- Every insert path gets a number (the console, imports, the seed, a script), not only createListing. The upsert
-- holds the agency's counter row until the inserting transaction ends, so two inserts never take one number.
CREATE OR REPLACE FUNCTION public.listing_assign_number()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.listing_number IS NULL THEN
    INSERT INTO listing_counter AS c (agency_id, last) VALUES (NEW.agency_id, 1)
    ON CONFLICT (agency_id) DO UPDATE SET last = c.last + 1
    RETURNING c.last INTO NEW.listing_number;
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.listing_assign_number() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
DROP TRIGGER IF EXISTS listing_assign_number ON listing;--> statement-breakpoint
CREATE TRIGGER listing_assign_number
  BEFORE INSERT ON listing
  FOR EACH ROW EXECUTE FUNCTION public.listing_assign_number();--> statement-breakpoint
-- Server only (ADR 0017): RLS on, no grants, no policy.
ALTER TABLE "listing_counter" ENABLE ROW LEVEL SECURITY;
