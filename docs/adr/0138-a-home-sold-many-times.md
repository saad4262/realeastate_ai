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
