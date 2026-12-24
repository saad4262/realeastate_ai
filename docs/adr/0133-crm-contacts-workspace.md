# 0133: CRM & Contacts — the customer list and an eight-tab contact workspace

**Status:** accepted 2026-12-23 (the user: Stitch "Remix of CRM and Contacts", project 2652654271736934170; mocks
`docs/mocks/crm-contacts/`). "Connect it with ours, like our customers screen; what was a popup goes to a new page — click a
customer, see their detail — and the UI the same, no difference."

- **Same routes, the design's look:** `/customers` (agency) and `/my-contacts` (agent) are the design's CRM & Contacts list —
  four cards, role segments, search, filter dropdowns that apply themselves, More Filters (Export CSV, Export notes, Save this
  filter), Saved Views (the person's saved filters, the ones Bulk email sends to), table or grid, a numbered pager. The console's
  own shell stays the sidebar; the design's left rail is ignored, as in ADR 0132.
- **The popup is a page:** `/customers/<id>?tab=…`, drawn as the design's workspace (header, Quick Add, Edit contact, close = back
  to the list, eight tabs, the AI Relationship Assistant on the right). Every older `?tab=` key still opens, inside the tab
  that now holds it: emails/sms/calls/messages → Communications (as chips), requirements/activity → Properties, notes →
  Personal Details, enquiries → Relationships, calendar → Tasks & Activities, reviews (never connected) → Overview.
- **Real data only.** Every card, column and tile is SQL (#4): new columns on the directory row (properties, open leads, the
  newest lead's stage, last enquiry or email, next action) are subqueries in the one statement, under the leads' and inbox's own
  scope, so no row says more than its screens would show; the cards are `contactDirectoryStats`, one statement. Sections the
  design draws for facts this platform does not keep — VIP tier, date of birth, employment, finance, household, organisations,
  referrals, opportunity values, verification badges — are left out rather than faked; adding them is a migration and a decision.
- **The rail's AI:** the summary stays the ADR 0083 button (labelled, not stored); "Insights" and the recommendation are
  `profileSignals`' fixed rules and say so; "Ask" types the question into the assistant's box with this contact, never sends it.
- **Styling:** the design's tokens (Live Hub's values) on a CRM root without Live Hub's element resets, because the workspace
  embeds the profile's existing panels (notes, inbox, SMS, leads, documents, appointments) and their own classes must win.
- **Not changed:** permissions (every read and action is the same `can()`-checked code),
  the admin’s read-only customer pages. No migration.
- **Amended 2026-12-24 (the user: "same to same, padding and margin"):** the workspace is the page itself, edge to edge (no
  framed card in the middle), on the design's three-column grid; rows, lines, buttons and the rail at the design's sizes.
  The profile's own panels are restyled only inside the workspace (`crm-embed` in contacts.module.css: no card of their own,
  body-sm text, timeline rows without icons); the admin's pages that use them are unchanged. Directory rows carry the one
  role pill; tags stay on the Tag filter and the contact's page, and ADR 0079's "missing" is a marked icon by the code.
- **Amended 2026-12-24 (the user):** the sidebar entry is "CRM & Contacts" on both consoles (was "Customers" / "Contacts"),
  and the help guide names it the same; routes stay `/customers` and `/my-contacts`. The admin's pages keep "Customers".
