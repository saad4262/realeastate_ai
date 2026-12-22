# 0129: Listing highlights and the agency's address on the listing page

**Status:** accepted 2026-12-21 (the user: the Lovable listing screens, "same design"; what the agency adds shows, else "not added yet").

- **Highlights** (`listing.highlights`, migration 0125, one nullable jsonb column): up to three `{ title ≤60, detail ≤140 }`, typed by
  the agent in the console's listing form. Shown on the public page as "Property highlights"; with none the section says "Not added yet
  by the agency". The design labels its highlights AI-generated; ours are written by a person, because model copy in an agency's name
  needs a human (AGENTS.md #7). An AI draft in the console can come later; it would still be saved by the agent.
- **Agency address**: no new column. It is `office.address` of the agency's first office (the one registration made). Settings →
  Agency profile edits it, `can(actor, 'agency:profile')`, owner/admin. The listing page shows the listing's own office's address, else
  that one, else "Address not added yet".
- **Auction**: unchanged data (the Open homes tab). The section shows only when the agency set an auction there; a private sale has
  none, so an empty "Not added yet" box was dropped (2026-12-22). The button still adds to a calendar, not to the inspection plan.
- Agent stars show "0.0 • 0 reviews" until this site has a review (ADR 0128), on the listing card only.
