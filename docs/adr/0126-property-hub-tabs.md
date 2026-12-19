# 0126 — Property Hub: seven tabs, each from data the platform already records

Date: 2026-12-19. Status: accepted (built; no migration).

The user asked for Property Hub's tabs from the reference (Variant 3, split cards): Saved Property, Inspections,
Auctions, Watchlist, Saved Search, Enquiry, Activity. Each is its own address under `/account/hub/*`; the title and
tabs are a layout, so they stay while a tab loads.

- **Inspections / Auctions are the buyer's SAVED homes** with an inspection time to come / an auction (last 90 days
  too), not every one in a search: the user's words, and the planner already starts from saved homes.
- **Watchlist is the homes they opened** (`site_activity` listing_view + listing_dwell, signed in only): count, time
  on page, last opened. Not Property Monitor's watched addresses (`/account/watching`), which stay where they are.
- **Enquiry** reads `lead.user_id = me`: home, agency, the listing's lead agent as advertised, their words, their own
  offer figure, and "replied" from the agency's sent mail. The agency's handling (status, assignee, AI notes) is never read.
- **Activity** is one union over searches, views (one line per home per hour), saves, enquiries, saved searches and
  watches; type and period in the URL.
- New action `buyer_history:read`, owner only, no agency role and not in PLATFORM_READ (permission + can-matrix tests).
- Reads in `packages/core/src/hub`, one statement each (unit-tested with three rows). Copy and design are placeholders
  until the user sends each tab's own design.
