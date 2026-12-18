# 0123: A search has views (List, Map, Inspections, Auctions); Find agents has an Agency tab

**Status:** accepted 2026-12-18 (the user, from the Stitch designs). Amends ADR 0099 (Find agents) and ADR 0110 (the home tabs' pages).

- **The view is `?view=` in the URL**, like every other part of a search: no store, Back and a shared link land on the same view. No view is the list.
  Buy and Build: List, Map, Inspections, Auctions. Rent: no Auctions. Sold: List and Map. A view a kind lacks falls back to the list. Address opens
  the property page and Agents has its own page, so neither has views.
- **One SQL statement per view** (`query-count.test.ts`): the list as before; the map as pins only (`searchPublicPins`, 500, geocoded first, total
  counts every match); inspections as the `open` times of one local day in the searched state's time (`searchOpenInspections`, `?day=`, today and the
  six after); auctions as the list with `auction_date > now()`, soonest first unless sorted. Each result card gains the agency's colour, the next
  open time and the auction, from the same statement.
- **Auctions are UI only:** who bids and how is not decided. The reserve price in the design is not stored and is not shown.
- **Find agents moves into the workspace** (same address) with Agent | Agency. Figures are SQL counts and medians over 12 months (sold, median
  price, median days advertised, sales in all suburbs; for agencies sales and leases apart, a rental marked sold is a lease). No reviews, ratings,
  videos or "top agent" badges: there is no data for them. Enquire and Request a free appraisal are drawn and marked Soon until agent and agency
  pages exist.
