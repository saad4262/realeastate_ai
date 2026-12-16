# ADR 0114 — First-party intent: ad landings, what a browser did, and the morning's buyers and sellers

**Status:** ACCEPTED, 2026-12-10 (the client, through the user: no scraping of anyone's personal social media; instead
the site's own signals). Phase 2A of the plan; 2B (the agency's own Meta pages) is ADR 0115, 2C (consented ad audiences,
property data) ADR 0116. Builds on ADR 0051, 0083, 0111, 0112. Migration 0116.

## Decision
1. **Ad landing.** A link to `/` with filters (`suburb`, `state`, `postcode`, `beds`, `baths`, `type`, `intent`/`channel`,
   `price_min`/`price_max`/`price_range` — "1.2m", "850k" read once into numbers, #6) is a 307 to the site's own
   `/search` with them, in web middleware before any session work. That search *is* the personalised feed; there is
   no second one. A link without a filter stays on the guide (ADR 0110). `adLandingSearch`, pure, tested.
2. **First touch.** Any beacon carries the page URL's `utm_*` words, whether a `gclid`/`fbclid` came (never the id) and
   the referring host; `site_visitor.first_touch` keeps the first, once. Shown on the admin's visitor page.
3. **More first-party activity** (`site_activity`, ADR 0051's table): `listing_dwell` (visible seconds on a listing,
   1–1800, sent once as it is left), `property_view` (an address page; `property_id`, no agency — #1, ADR 0013),
   `suburb_view` (a suburb's market page), and `/sold` searches (`search`, channel `sold`). Every existing reader
   counts `listing_view` / `search` by kind, so none of them changed meaning; the admin's raw lists skip dwell rows.
4. **The CRM merge.** A signed-out enquiry names its browser: `lead.visitor_id`, from the server's `lah_vid` cookie,
   only if that visitor exists. With intent signals on, a contact's activity is their accounts' rows (ADR 0083) plus
   that browser's signed-out rows (`contactActivitySql`); the profile's tie reads "From the browser they enquired on".
   Signing in still claims the browser as before (ADR 0111 §6), so nothing is counted twice.
5. **The morning's interest** (`intent/signals.ts`, one statement): for the contacts the agent may read
   (`visibleContactIdsSql`), in the last 7 days — *seller*: looked up an address the agency recorded them as owning,
   vending or letting (`contact_property`), or ≥ 2 sold searches / market looks in that suburb; *buyer*: opened one of
   the agent's visible listings ≥ 2 times, or ≥ 120 s on one. Identities: the contact's own account, a lead's account,
   a **verified** matching email (never an unconfirmed one: an alert must not name a stranger) and a lead's browser.
   One line per contact, sellers first, at most 10; words fixed in code, every figure from SQL (#4). It is a Morning
   Brief section ("Showing interest on the site"); the brief's model may restate a line only by citing it, and a
   figure it did not copy is rejected (`checkCitedText`). No prompt changed.
6. **The switch.** `INTENT_SIGNALS_ENABLED=1` shows items 4–5 to agencies. Off (the default): recording continues,
   nothing new is shown. It stays off in production until the privacy policy wording below is reviewed by the
   client's lawyer and ADR 0083's open item is closed.
7. **Notice.** The enquiry form says the agency can see which of its own listings the person looked at, linking to a
   new privacy-policy section ("What an agency sees when you contact it"), which also covers the first touch.

## Alternatives
Scraping or "monitoring" personal Facebook/Instagram/LinkedIn (no API allows it; APP 3.5 "fair means" and 3.6 "from
the individual"; platform terms). A stored intent score (ADR 0083 rejected one: the rules read live facts). A model
deciding who is a seller (#4; and an unreviewable reason). Keeping click ids (an ad platform's identifier).

## Consequences
Sold-page searches now count among an agency's "searches in its suburbs" on Listing activity. A dwell beacon sent while
a tab is closed may be lost (the browser's choice); visible time is under-counted, never over. Two devices are two
browsers until the person signs in on both. Retention unchanged: 13 months after the last visit.
