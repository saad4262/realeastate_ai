# 0124: An estimated auction price on a listing; a new listing opens on its Open homes tab

**Status:** accepted 2026-12-18 (the user). Amends ADR 0123 ("the reserve price is not stored and is not shown").

- **Inspection and auction times stay where ADR 0081 put them**, on the listing's Open homes tab, one truth for both. What was missing was
  the way there: "Save as draft" on a new listing now lands on that tab instead of the table. The tab says what each kind does publicly:
  an Open home time puts the home in that day's Inspections search, an Auction time in Auctions, a by-appointment time in neither.
- **`listing.auction_estimate`** (numeric, whole dollars, nullable, migration 0123): the agency's own figure, typed on the listing form for a
  sale. Named an estimate, not a reserve: the reserve is the seller's private number. Shown on a result card only beside an auction still
  to come, as "Estimated auction price: $715,000". Omitted on an edit leaves it (the assistant and imports rebuild drafts without it);
  null clears it. Not on the listing page yet (that page is to be redesigned) and not in imports or exports.
- **A card shows an auction only while it is ahead.** `auction_date` is re-synced only when an open home is written, so a past date stays
  in the column; the summary reads `case when auction_date > now()`. Smoke: "a result card never shows an auction that has passed".
- Bidding and who runs the auction are still undecided (ADR 0123).

**Amended 2026-12-25 (the user):** the figure is the **reserve price**, the seller's minimum, which the agency sets and buyers see.
A listing has two prices: the free price text (the card's title, worded however the agency likes) and this number. Labels now say
"Reserve price ($)" on the form and "Property reserve price: $X" on the search card, the listing page and the buyer's Auctions hub.
The column stays `auction_estimate`: a rename gains nothing.
