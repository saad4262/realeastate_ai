-- ADR 0075 moved a listing's facts onto the listing, and the open-query datasets (packages/core/src/open-query/datasets.ts)
-- read them through ai.listing, which 0052 made before they existed: every query on `leads` or `listings` failed with
-- "column … property_type does not exist" (found by pnpm smoke, 2026-12-27). The four columns are appended; the rest
-- keeps its order, so CREATE OR REPLACE keeps the view's grants. Read-only, no table touched. Safe to run twice.
SET LOCAL lock_timeout = '1s';--> statement-breakpoint
CREATE OR REPLACE VIEW ai.listing WITH (security_barrier) AS
  SELECT id, property_id, agency_id, office_id, team_id, channel, status, price_from, price_to, price_display, rent_pw,
         headline, sold_price, sold_date, published_at, auction_date, expires_at, source, created_at, updated_at,
         property_type, bedrooms, bathrooms, land_area_sqm
  FROM public.listing WHERE agency_id = ai.ticket_agency();
