# 0127: Buy / Rent / Land when listing; the Build tab also finds land

**Status:** accepted 2026-12-19 (the user, docs/DETAIL-PAGES-PLAN.md step 1). Extends ADR 0099 (Build = new homes).

- **The listing form opens with three cards: Buy, Rent, Land.** Land is a sale whose type is Land or Acreage; there is no new column.
  The kind is read back from what is stored (channel `rent` → Rent; a sale typed land/acreage → Land; else Buy), so imports, the
  assistant and old listings need nothing new. Sold is not picked here: a listing becomes sold later, from the listing.
- **Land asks for its size first and hides bedrooms, bathrooms and car spaces** and the "new home" tick (land is always in Build).
  Switching an existing home to Land leaves any saved room counts in place (an omitted field is left, ADR 0124's rule); the public
  page does not show rooms for land.
- **Build searches `channel = 'sale' AND (is_new_build OR type in ('land','acreage'))`**, in `baseFilters`, so the list, map, count
  and every view share it. Labels read "New homes and land". Unit test on the SQL; smoke "a land plot shows in Build".
- **Amended 2026-12-25 (the user, realestate.com.au as the example):** Land's size is typed in m², ha or acres and stored in m²
  (`landSqm`); a size of a hectare or more reads "54.23ha" everywhere `landLabel` is used; `land` is labelled "Residential land".
  No migration. Frontage, depth and zoning are not asked: zoning comes from the pin (`LandAndZoningSection`).
