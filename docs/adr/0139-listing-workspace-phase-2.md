# 0139: The listing workspace, phase 2 — listing number, authority, private notes, offer terms, verified documents

**Status:** accepted 2026-12-27 (the user: "baqi bacha hua saara kaam" for the Stitch Listings screens, real data only,
ADR and migration first, a privacy test that nothing private reaches the public site).

The Stitch screens (docs/mocks/listings) draw facts the platform did not hold. This adds the ones a person records, and
the workspace tabs that show them. Nothing here is estimated or written by a model (non-negotiables #3, #4).

## Migration 0129 (additive, backward-compatible, re-runnable)

Every statement is `IF NOT EXISTS` / `DROP … IF EXISTS` / `ON CONFLICT DO NOTHING`; CHECKs and the new FK are
`NOT VALID` (no table scan under the 1 s lock timeout). No column is dropped or rewritten.

- **Listing number** — `listing.listing_number` (int), unique per agency (`listing_agency_number_idx`), shown as
  `AL-00248` (`listingNumberLabel`). The UUID stays the key. A `BEFORE INSERT` trigger (`listing_assign_number`,
  SECURITY DEFINER, revoked from public/anon/authenticated) takes the next number from `listing_counter` with one
  `INSERT … ON CONFLICT DO UPDATE … RETURNING`, so two inserts in one agency serialise on its counter row and cannot
  share a number. The migration seeds each counter with the agency's current listing count; `db:backfill-listing-numbers`
  then numbers the existing rows 1…count in creation order, in one statement. All Listings finds a listing by its
  number ("AL-00248", "al 248", "248").
- **Authority** — `authority_status` (pending | signed | ended), `authority_signed_on`, `authority_expires_on`,
  `authority_ref`. A signed one needs both dates, expiry ≥ signed (zod and a CHECK). Days left and "expiring in 14
  days" are worked out from the expiry in the agency's time zone, never stored. Partial index
  `listing_authority_expiry_idx` for the overview count.
- **Internal agent description** — `internal_description` (≤ 5,000 chars). Console only.
- **Features** — `features` jsonb `{interior[], exterior[]}` (≤ 40 each, ≤ 60 chars), **NatHERS** `nathers_rating`
  numeric(3,1) 0–10, **nearby facilities** `nearby_facilities` jsonb `[{label, detail}]` (≤ 12), as the agency writes them.
  Stored for the workspace; not on the public listing (a later decision may show them there).
- **Offer terms** — on `lead`: `offer_status` (under_review | accepted | countered | declined; null reads as
  under_review), `offer_counter_amount` (only when countered, > 0), `offer_unconditional`, `offer_deposit_pct` (0–100),
  `offer_finance_days` (0–365), `offer_settlement_days` (0–730). A CHECK keeps every offer field null on a lead that is
  not an offer.
- **Verified documents** — `document.verified_at`, `document.verified_by` (→ user, set null).

## Who may do what (can(), unchanged permissions)

- **Log Offer** (`logOffer`): `lead:create`, on a listing in the actor's listing scope, sale channel, not sold or
  withdrawn; unconditional with a finance clause is refused. It is a lead (kind offer, source manual, under review)
  assigned to whoever logged it, so ADR 0137's offer privacy applies; `lead.created` workflow event and an
  `offer_logged` audit line, in one transaction.
- **Answer an offer** (`respondToOffer`): `lead:read_offer` (else "not found") and `lead:update`. A counter carries its
  figure; any other answer clears it. The lead's triage status is left alone (moving it is triage). Audit
  `offer_responded`. Nothing is accepted, countered or declined automatically.
- **Verified**: whoever may delete the document (its uploader, or an admin), record documents only. Audit
  `document_verified`.
- Authority, internal notes and features are written by the listing form (`listing:edit` / `listing:create`, as every
  other listing field). An import and the assistant send none of them and leave them as they are.

## The workspace tabs (one core read each, query-count tested)

`listingAgencyTab` (Listing & Agency: method, dates, agents, office, team, price, reserve, price and status history,
authority), `listingOffers`, `listingEnquiries` (Hot/Warm only from a finished AI understanding; budget only the buyer's
own figure), `listingMarketing` (views by people outside the agency, saves, leads by week and source, social posts),
`listingTimeline` (price, status, deal events, documents, inspections, posts, and — within lead scope — enquiries,
offers and answers). Vendor and commission come from the deal (ADR 0063/0064), as the Deal tab reads them.

## Privacy

`packages/core/src/listings/public-privacy.test.ts` runs every public read (search, listing page, directory, agency and
agent pages, sale history, sold, nearby market, similar homes, extras…) against a real Drizzle over a fake postgres
client and fails if any statement names a private column (authority, internal description, offer terms, vendor,
commission) or takes a whole row of `listing`, `lead`, `deal` or `membership`; and fails if `apps/web`'s source names
one of those fields or a console-only read. Break-tested three ways.

## Deliberately not done

- **Mark as Leased.** Public "leased" is a rent listing with status `sold`; that reaches about ten sold-only reads
  (/sold, sale history, comparables, buyer opportunities). Not minor; its own decision.
- **Portal sync and spend** (realestate.com.au, Domain, Meta ads): not connected. Shown as "Not connected" and "—".
- **AI summaries** (document summary, enquiry summary, campaign recommendation, handover briefing): no pipeline exists.
  The enquiry line and the rail are counts from SQL, labelled "From your data".
- **Open-home registrations / attendance, marketing contribution, vendor marketing approval**: not recorded; dashes.

## Deploy order

The code reads the new columns directly, so: **migrate 0129 → `db:backfill-listing-numbers --confirm` → deploy the
code.** Applied on DEV 2026-12-27 (4,010 listings numbered). Production: not yet.

## Amended 2026-12-28: the screens behave like an app

The user's audit ("baar baar refresh, state only changes on refresh"). Decisions:
- **Status moves on the workspace.** Publish / Submit / Approve / Send back / Under offer / Mark sold / Withdraw sit in the
  listing's header (`workspace-status.tsx`), with the All Listings menu's rules (`sellable`, `mayPublish` from can()).
  Withdraw asks first. Delete stays on All Listings only.
- **An edit stays on its workspace.** Save no longer sends the agent to the Listings overview; the form is keyed by the
  listing's `updated_at`, so a save remounts it with what was stored and any other refresh keeps what is being typed.
- **Unsaved changes are asked about** (`use-unsaved-guard.ts`): a link click (tabs, sidebar) or a reload while the Add or
  Edit form has changes asks first. The browser's Back button is not caught: the App Router offers no hook for it.
- **A sold or under-offer listing cannot become a rental**: the form disables Rent, and `updateListing` refuses it.
- **All Listings filters use `next/form`**: the plain GET form reloaded the whole document on every filter change.
- **Deal tab dates are the property's**: history days, "settled on" and "paid on" defaults no longer come from the
  browser or the UTC server (a day out in an Australian morning, and a hydration mismatch).
- **A rental takes no auction** (ADR 0081's tab): the Inspections & Auction tab offers Open home and By appointment only on
  a rent listing; `addOpenHomes` / `updateOpenHome` refuse an auction on one, and the import refuses `auction_at` on a rent
  row. Production had none (checked read-only 2026-12-28: 15 times, 1 auction, on a sale).

## Amended 2026-12-29: the page margins are Stitch's 24px at every width

The user: "left right se margin padding chhor di bahut … full Stitch jaisa". Decisions:
- **No 1600px cap.** The Listings pages (overview, All Listings, the workspace's header, tabs and body) keep the mock's
  24px `page-margin` at every width, so the content lines up with the 48px bar above it; on a wide screen the cap left
  the content 56px in under a bar that started at 24px.
- **Add Listing uses the workspace's layout**: the form beside a rail (what saving does; where bulk imports go, with both
  CSV templates). The 1040px column left a third of a wide screen empty. The rail shows no figures.
- **The Listings imports wear the Stitch frame** (`import-frame.tsx`): breadcrumb bar, 24px page, Stitch controls. The
  import components are shared with Contacts, so the frame remaps the console variables they use instead of changing
  them; Contacts imports look as before.
- **The loading shapes are the Stitch pages' own** (`stitch-skeleton.tsx`), so a page fills in where it stands instead of
  jumping from the console's generic padding into the Stitch layout.
- **The workspace's 11 tabs fit on one line from 1440px** (16px gap below 1536px); narrower, the row scrolls under a
  fade with its scrollbar hidden. **All Listings' Workspace column is pinned** when the table scrolls sideways (below
  ~1384px), so open and the row menu never scroll out of view.
- **The address search runs only on what was typed** (`address-autocomplete.tsx`). Opening Edit searched the stored
  address and suburb — two Places lookups on every open, and suggestion lists popped over the form — and a suburb filled
  in from a picked address searched itself too. The spinner is a `role="status"` (axe: aria-label on a bare span).
