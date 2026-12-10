# ADR 0116 — Ad audiences with consent, hashed; one door for property data

**Status:** ACCEPTED, 2026-12-10 (Phase 2C; the client, through the user). Meta's and Google's docs read 2026-12-10.
Migration 0118.

## Decision
1. **Consent first, per contact.** `contact.ad_audience_consent_at/_note/_by`: they agreed (how, in their words) to be
   matched, hashed, with the agency's ad accounts. Separate from marketing-email consent: it discloses their details,
   hashed, overseas (APP 6, APP 8). Recorded or withdrawn on the profile by whoever may edit the contact (activity
   `ad_consent_recorded` / `ad_consent_withdrawn`); an email opt-out refuses it and wins over it.
2. **Hashing** (`adtech/hash.ts`, pure, tested against Meta's own examples): Meta — email trimmed + lowercased; phone
   digits with the country code. Google — the same, plus gmail/googlemail dots removed, phone E.164 with "+". SHA-256 hex.
   A phone whose country cannot be known (not Australian and not written with "+") is left out, never sent wrong.
3. **Meta Conversions API** (`adtech/meta-capi.ts`): the agency's own dataset (pixel) id and Events Manager token
   (encrypted, `ad_destination`), optional Test Events code, a Send switch. Every 10 minutes the web cron sends each
   consenting, not-opted-out contact's leads of the last 6 days (Meta refuses a whole batch with any event older than 7)
   as `Lead`, `event_id` = lead id (Meta keeps the first), hashed em/ph only — never a name, a message or an address.
   `ad_event` records each lead once per destination: `sent`, or `refused` with Meta's message (a 4xx is not resent);
   a 5xx or network failure is tried next tick. `action_source: system_generated` (`shortcut:` — confirm in Test events).
4. **Google Customer Match** (`adtech/google.ts`): a download (`/api/ad-audience/google`) of the consenting contacts'
   hashed Email/Phone in Google's template, behind the export's emailed code (ADR 0108) and in the audit log
   (`data_exported`, dataset `google_customer_match`). The agency uploads it in Google Ads. Not the API: Google points
   new integrations at its Data Manager API, which needs each agency's Google Ads authorisation (`shortcut:`).
5. **Permission** `adtech:manage`: owners and admins (permission tests). Settings → Ad audiences.
6. **Property data** (`adtech/enrichment.ts`): the interface only — `PropertyDataProvider.lookup(address)` → facts
   (estimate low/mid/high, last sale, beds/baths/cars, land, year built) held to a zod shape; a wrong figure is an
   error, never guessed (#4, #6). `PROPERTY_DATA_PROVIDER=corelogic|pricefinder` names the slot and says it is not
   set up: each needs a contract and API keys. Licensed data is per agency: anything kept is keyed by agency.

## Alternatives
Sending plain emails (no platform needs it, and it is the worse breach). Matching everyone who enquired (an enquiry is
not consent — the user's rule of 2026-10-05 for marketing applies here too). Google's API now (each agency must
authorise its own Ads account; the file needs none of that). A property-data cache table before any caller exists.

## Consequences
What Meta or Google already received stays with them after a withdrawal (the profile and privacy policy say so).
`INTEGRATION_TOKEN_KEY` must be on the web project too (the cron decrypts the agency's token; it already does for phone).
