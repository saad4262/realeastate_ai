# ADR 0149 — A site plan for every address, from the state's cadastre where it is open

**Status:** ACCEPTED, 2026-12-30 (the user, after a demo on 5 Kawana Court, Bella Vista: "aesa hi bana do … jo images
hon gi listing ya simple address ki unke saath ye show hona chahiye"; chose the house outline now and NSW + VIC first).

## Decision
1. **The lot boundary is asked live, by map point**, like zoning (ADR 0080): NSW Spatial Services' Cadastre `Lot`
   layer (CC BY) and Vicmap Property's parcel polygon with detail (`v_parcel_mp`, CC BY 4.0). Checked against the
   shapes each publishes before anything is drawn; anything else is "unavailable", never a guess. The web keeps the
   answer 30 days per point. Other states: no section and no tile until their source and licence are checked
   (WA/NT restricted, QLD/SA/TAS/ACT not yet checked).
2. **The house outline** is Microsoft's Global ML Building Footprints (ODbL), loaded into `building_footprint` by
   `pnpm --filter @repo/db db:footprints`: only the buildings within ~100 m of the map point of a property that has
   been published (never around a draft: the unlisted page would hint it exists), one 9-level
   quadkey file at a time. `footprint_check` remembers which point was looked at, so a re-run skips it. No live
   source exists. Credited on the page. An outline counts for its part inside the lot, when that part is ≥ 10 m²
   (a terrace row drawn as one building, or a roof a metre over the fence).
3. **Every number comes from PostGIS** in one query: land area and building area (`ST_Area` on geography), coverage,
   and each boundary side ≥ 3 m (`ST_DumpSegments` on the outer ring, simplified to ~0.5 m). No model touches it.
4. **Shown** on /listing, /property and the unlisted-address page: a "Site plan" tile beside the photos and a section
   with Plan (server SVG: green lot, white house, side lengths, north) and Satellite (the Google map the page already
   loads, on demand). Labelled "indicative, not a survey".

## Consequences
New properties get their outline only when the loader runs again (manual for now). The unlisted page reads the
reference table only (public data), so it still reveals nothing we hold. No floor plans: rooms come from the agent.

## Addendum, 2026-12-31 — every state (the user: "koi property bhi kholein sab ka aana chahiye")
- **QLD** joins the live lot sources: Queensland's cadastral parcels (layer 4, *Cadastral data — Queensland series*,
  CC BY 4.0), asked only for a base lot (`parcel_typ='Lot Type Parcel' AND cover_typ='Base'`), so a pin on a road or
  an easement is "none here", never drawn as the lot.
- **WA is not used**: Landgate's cadastre is a custom licence, "Other (Non-Commercial)" on SLIP — not for this site.
  SA, TAS, ACT and NT: licences not confirmed (TAS and ACT listings disagree), so not used yet.
- **Where there is no lot** (those states, or no lot under the pin in NSW/VIC/QLD), the building outline alone is
  drawn: the outline under the pin, else the nearest within 25 m, from `building_footprint` (one indexed query; its
  area and sides from PostGIS). No land area or coverage is shown, and the page says why.
- The gallery tile draws the plan (not an icon) and opens the photo viewer at the plan, its last slide.
