# 0138: A home sold many times, by agencies and agents past and present

**Status:** accepted 2026-12-26 (the user: agencies upload their past sales; "123 Pakenham" sold 2015 by Alpha/Saad,
2025 by Beta/Ahmed, relisted 2026; one card, the full history, the offer to whoever sold it last).

- **/sold** (`recentSales({ latestPerAddress: true })`): one card per address, its latest sale by sold date then id (the
  order the page and the offer use), and none while the address is live or under offer. The guide's comparables leave the
  option off and see every sale.
- **Live ad:** the detail page draws no sale history and does not read it; only the Sold look does (ADR 0137).
- **Import of past sales:** a sold row clashes only with the same sale (same address, sold within a day), in the file or
  already on the platform, never with the address's live ad, so one file can hold every sale of an address and an
  "Update from file" can no longer overwrite a live ad with an old sale.
- **Agent with no account** (left, or never joined): new nullable `listing.sold_by_name` (migration 0128, additive), from an
  `agent_name` column, on an owner's or admin's import of a sold row whose agent emails match no member. The uploader
  createListing attached is taken off, so no one present is credited (agent pages, widgets, deals read listing_agent) and
  an offer on it reaches the agency's admins (`leadAgentIdSql` finds no one). History and /sold show the name. The
  "no listing without an agent" smoke check allows exactly this case.
- **Order of deploy:** the code reads `sold_by_name`, so migration 0128 runs on production before the push.

## Amended 2026-12-27 — a recorded sale needs no asking price (the user's decision)

A past sale rarely kept its asking copy, so a file of address + sold price + date could not be imported, and a sold
listing could not be edited without inventing a price. `soldListingDraftSchema` is the listing rules minus "a sale
says something about price"; it applies only where the row IS a sale: editing a listing whose status is `sold`, and a
sold row on an owner's or admin's import (mode `live`, `createListing(…, { pastSale: true })`, sold in the same
savepoint). An agent's import goes to approval as an ad, so it still needs a price — a priceless draft could
otherwise be published as a live ad showing "Contact agent". No migration. Unit tests and a smoke check, break-tested.

## Amended 2026-12-27 — "Already sold" on the Add Listing form (the user's decision)

The form's fourth kind, beside Buy / Rent / Land, records one past sale the way the import records a file of them:
`recordPastSale` checks the sold price and date, then the listing (`createPastSaleInputSchema`, no asking price
needed), refuses a lease ("A lease is not a sale"), and in one transaction creates the listing with
`{ pastSale: true }`, refuses the same sale already on the platform (same agency and address, sold within a day:
"already recorded", nothing written), and moves it to `sold` through `setListingStatus`, so `listing:sell` and the
sold-details rules are the Mark as sold ones. Agent ids from the browser are ignored: the person recording is the
agent on it, as on Mark as sold. An agent may therefore record a past sale of their own; the import still sends an
agent's sold rows to approval as ads. It opens on the listing's Overview. No migration; unit tests (lease refused,
duplicate refused, agent ids ignored, each break-tested) and an e2e test (`past-sale.spec.ts`).

Also from this change (Stitch listings screens, no ADR of their own): `/listings` and `/live-listings` are now the
overview; the table, with its Export CSV, moved to `/listings/all` and `/live-listings/all`. Land is a tab on
`property_type` (`land`, `acreage`), never a channel. A rental shows no Mark as sold. A sold row's price is its sold price.
