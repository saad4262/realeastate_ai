# Status — 2026-12-30 (Claude Code, Mac: site plan from the state's land records, ADR 0149, LIVE on `main` c65c116, production at 0137; earlier: agency approval ADR 0148 LIVE on `main` eeef7f0)

## SITE PLAN FROM THE STATE'S LAND RECORDS (ADR 0149, the user, 2026-12-30, Claude Code Mac): LIVE on `main` c65c116
- **Live 2026-12-30 on the user's go:** prod backup prod-20261230T173512Z.dump.enc (167 tables); prod journal ended at
  0136, 0137 applied (RLS on both, 3 indexes, no anon/authenticated grants); pushed 005434c..c65c116, 4 deploys Ready;
  `db:footprints` on prod: 40 published properties, 6 tiles, 1163 outlines (560 kB). Live check: Pakenham VIC 801 m² /
  160 m² / 20% / Lot 13 LP91451; Officer VIC 277 / 87 / 31%; one Officer listing says "no lot at this map point"
  (its point is off the parcels: likely a new estate or a street point). Re-run `db:footprints` with
  CONFIRM_PRODUCTION after new listings; figures are cached a day, so a fresh outline shows within 24 h.
- 2026-12-31, every state (the user: "koi property bhi kholein sab ka aana chahiye", on a Perth WA listing): QLD
  lots live (CC BY 4.0, base lots only, a road pin is "none here"); WA's cadastre is non-commercial, SA/TAS/ACT/NT
  licences unconfirmed, so there (and wherever no lot is under the pin) the building outline alone is drawn (nearest
  within 25 m, `buildingAt`). Read-only prod check: all 6 live QLD/WA listings get a plan. The tile opens the photo
  viewer at the plan (last slide); overlapping side labels are dropped, longest first. Smoke "Site plan" green and
  red with 100 m; ADR 0149 addendum; TEST-PLAN DW1/DW5/DW7.
- 0a1dad0 (live, same day): the user said the map picture did not show beside the photos — the gallery tile now
  draws the lot and house (icon only while the state answers or when it has no lot).
- Worktree `/Users/saadiii/Job/realestate_ai-site-plan`, branch `feat/site-plan` from origin/main 005434c, committed c65c116.
  The user (after a demo on 5 Kawana Court, Bella Vista): every listing or plain address shows a 2D site plan beside
  its photos; chose the house outline now and NSW + VIC first.
- Lot boundary asked live by map point (NSW Cadastre layer 9, CC BY; Vicmap `v_parcel_mp`, CC BY 4.0), checked
  strictly, cached 30 days per point; figures from one PostGIS query (land, house, coverage, sides ≥ 3 m), cached a day.
  House outlines: Microsoft Global ML Building Footprints (ODbL) in `building_footprint`, loaded by
  `pnpm --filter @repo/db db:footprints` only around properties that have been published (never near a draft: the
  unlisted page shows outlines); clipped to the lot, parts under 10 m² dropped.
- Shown: green "Site plan" tile in the gallery + section (Plan SVG from the server, Satellite = Google map on click) on
  /listing, /property/<id> (in a card) and /property/unlisted. Other states: nothing until their source is checked.
- **Migration 0137** (`building_footprint`, `footprint_check`, GiST, RLS): applied on DEV; DEV loaded (401 outlines,
  256 kB, 2 min 40 s for 3 tiles). **Production order, the user's go:** back up, 0137, deploy, then `db:footprints`
  with CONFIRM_PRODUCTION (downloads ~70 MB per 9-level tile the properties touch, nothing stored but nearby outlines).
- Checks: core site-plan 11 + db footprints 5 unit tests (ring guard break-tested red); core 3236/3238 (the 2 failures:
  classification fixed here; claims.test "OAIC Compliant" chip is main's f635273, not this branch); db 53, ui 4, web 22;
  tsc core/db/ui/web/smoke; web lint; `next build` exit 0 — /listing 174 kB (+1), /property/[id] 143 kB (=main),
  /property/unlisted 172 kB (+1). Smoke group "Site plan (ADR 0149)" green on DEV and red with clipping/sliver removed.
  Browser (Playwright on localhost:3000, DEV): Surry Hills NSW and Fitzroy VIC listings — tile, Plan, Satellite;
  unlisted Bella Vista NSW 697 m² / Lot 15 DP1016300; QLD shows nothing.
- Not done: outlines for new listings need a re-run of the loader (manual; a cron later); QLD/SA/TAS/ACT sources and
  licences not checked; no e2e spec (TEST-PLAN DW1–DW6 written).

## AGENCY APPROVAL BEFORE ITS OWN HOST (ADR 0148, the user, 2026-12-30, Claude Code Mac): LIVE on `main` eeef7f0
- Worktree `/Users/saadiii/Job/realestate_ai-approval` (rebased onto origin/main 704adcb). The user: "admin sb approve kre ga tb mille gi
  agency ko wrna nhi"; the 19 production agencies count as approved; signing in at findoraaus.com.au/login must take a
  member to their console/own host.
- Migration **0136** (`agency.approved_at` default now(), `rejected_reason`): applied on DEV only (all 203 DEV agencies
  approved). Follows main's 0135 (Site Ads, on production).
- Built: registerAgency writes approved_at null and no longer queues a host; accessBlock `agency_pending`/`agency_rejected`
  → console sends to `/pending`; admin Agencies "Waiting for verification" table + Verification card (Approve / Decline
  with reason); approve queues the host job (hosts on) or emails the console sign-in (hosts off); the host job emails
  "your address is ready" in the transaction that sets host_ready_at (only for admin-approved agencies); web signInAction
  sends a member to NEXT_PUBLIC_AGENCY_URL (D3 then sends them to their own host).
- Checks: core/console/web/db/smoke tsc; core 3222/3223 (the 1 is claims.test "OAIC Compliant" in admin-shell.tsx, already
  on origin/main); db 46, web 22, auth 53; eslint on changed files; console + web `next build`; smoke "Agency hosts (ADR
  0113)" + "Agency approval (ADR 0148)" 2/2 on DEV; break-tests red (gate, platform:manage, backfill filter in unit and
  smoke). Signed-out routes on a local `next start`. NOT done: signed-in browser run (TEST-PLAN DV1–DV6).
- **Live 2026-12-30 (the user's go):** prod backup `prod-20261230T135941Z.dump.enc` (167 tables, 17M), journal matched
  (0135 last), 0136 applied, checked read-only: both columns, 6 agencies all approved, 0 host jobs. Pushed
  704adcb..eeef7f0; 4 Vercel deploys Ready; /api/health 200, /pending and /overview 307 → /login signed out; web project
  has COOKIE_DOMAIN and NEXT_PUBLIC_AGENCY_URL. (Production has 6 agencies; "19" was the member count.)
- Agency hosts are still OFF (AGENCY_HOST_BASE unset): approval emails the agency.* sign-in. To turn hosts on: Cloudflare `*` CNAME
  (DNS only) → Vercel env (web: AGENCY_HOST_BASE, AGENCY_HOST_PROVISIONER=vercel, VERCEL_TOKEN, VERCEL_CONSOLE_PROJECT_ID,
  VERCEL_TEAM_ID; 3 console projects: AGENCY_HOST_BASE; check COOKIE_DOMAIN=.findoraaus.com.au and NEXT_PUBLIC_AGENCY_URL
  on web) → Supabase redirect `https://*.findoraaus.com.au/**` → redeploy. The 19 then get hosts (no email).

Short on purpose: where things stand now. History is in `docs/SESSION.md` and `docs/archive/`. The plan and the V1 to-do list
are `docs/PLATFORM-PLAN.md` (section 14, with progress). Overwrite this file at each handoff; do not append.

## SITE ADS (ADR 0147, the user, 2026-12-30, Claude Code Mac): LIVE on `main` (pushed on the user's go)
- The user: the 3 ads on the user side should be set by the admin; what the admin puts up is what shows.
- Admin console: Platform Management → **Site Ads** (`/site-ads`): per slot an image (signed upload to the media bucket,
  `ads/<adminId>/…`), a link (http(s) only), alt text, Live. Save = `saveSiteAd` (core, `platform:manage`, one
  transaction with a `platform_action` `site_ad_saved` row); a replaced image's file is deleted after the commit.
- Web: `/search` and `/sold` render `AdSlots` (streamed, cached under the listings tag, 5 min; cleared by the save's
  `revalidateWeb`). A slot that is not live keeps its "AD n" placeholder.
- **Migration 0135** (`site_ad`, RLS on, no grants): DEV and production. Prod backed up first
  (prod-20261230T115316Z.dump.enc, 166 tables); after: RLS on, 0 browser grants, slot check present, 136 migrations.
- Checks: core site-ads unit 4/4 (the permission guard break-tested red); isolation classification; core 3218/3219 —
  the one red, claims.test (admin-shell's "OAIC Compliant" chip), is red on origin/main too; db 46; tsc web, console,
  core, db, e2e; eslint; web + console `next build`; e2e `site-ads` + `search-sidebar` on DEV (web 3015, console 3016):
  admin uploads, saves live, /search shows the linked image, unticking Live brings back the placeholder. DEV left clean.
- Not built: scheduling, per-page targeting, click counts.

## UNLISTED ADDRESS PAGE (ADR 0099 amended 2026-12-30, the user, Claude Code Mac): LIVE on `main` (pushed on the user's go)
- The user: an address not in our database should open the property detail page, same design, address + map pin real,
  "Not defined" in every data field. Before, /address sent it to a 2 km radius search with no pin for the address.
- /address → /property/unlisted when number, street, suburb, state and pin are given and no public property matches.
  Drawn in the /listing/[id] layout (the user, same day: not the old /property design): search bar, yellow strip,
  gallery placeholders, map, Explore nearby, highlights/about/features, agency card, "Not defined" in each. The
  page is built from the URL alone (no DB read), noindex. A suburb/station/region still becomes the radius search.
- No migration, no core change. Checks: web tsc + lint, `next build`; curl both redirects; screenshot at 1440 (no page
  errors); break-tested (origin/main's route sends the address to /search). Not run: the e2e spec (2 tests added to
  address-look.spec.ts), a browser check on production. Maps key absent locally, so the map itself was not seen.

## E2E SUITE BROUGHT UP TO DATE (2026-12-30, the user, Claude Code Mac): on `main`
- 19 specs updated to the UI as it is now, and made independent of run order; three app fixes: "Enquiry sent" was hidden
  after sending on the listing page, CRM contact-ID contrast, the console ticker's ARIA. See SESSION 2026-12-30 (evening).
- Still open: directory-pages and past-sale failed under dev load (not looked into further); the last ten specs were not
  reached when the run was stopped; listing-looks and data-export DA4 fixes not re-run. Local runs need
  `--retries=1`: the console dev server restarts at its memory threshold mid-run.

## ADMIN OS — the Stitch admin console (ADR 0146, the user, 2026-12-30, Claude Code Mac): LIVE on `main`
- The user: "admin side ka same 100 percent ui isi trha". Stitch project 5211043836574993553 (13 screens) saved in
  docs/mocks/admin-os/. First pass f67fb23 (pushed on the user's go). Second pass on `feat/admin-os-exact` (the user:
  "jahan data ka issue bs likh no data yet … stich ka design change to nhi krna tha"), merged on their go.
- Built: the shell (grouped sidebar, collapse, drawer under 900px, six top tabs with counts, per-area chip, bell);
  Platform Intelligence on /platform (old operations panels kept below); Agencies Directory; Property Search Users;
  the seeker profile as 10 tabs under /users/[userId]. Subscriptions & Revenue, Privacy & Consent, Integrations are
  pages under /platform/… that say "No data yet" (not /integrations: that prefix is the agency-host OAuth stub).
- Rule now (ADR 0146 amended): every design label, row, column and button is drawn; a value the platform does not hold
  reads "No data yet"; a button with nothing behind it looks as designed and does nothing. Never a made-up number.
  Kept beyond the design (real features): owner · phone under the agency name, filter bars and pagers, Send Email,
  Customer At + Block, Saved Searches table, the other consumer switches and alerts on Consent, guide conversations.
- Core: `platform/admin-os.ts` (11 reads, admin-only, fixed statement counts); `preferenceProfile` = the design's 12
  rows; directory Consent = Personal Property AI switch × an active alert email, and search also matches a suburb.
- Checks: core platform 166 unit, core/console tsc, eslint, console `next build`; e2e admin-visitors 1/1 and
  agency-hosts 5/5 on worktree servers (web 3015, console 3016 with AGENCY_HOST_BASE); a throwaway spec opened all 17
  admin-os pages, design labels present, 0 page errors. admin-visitors had three stale web steps from 2026-12-25 (popup
  name, submit button, the "asked to sign up" badge): fixed in the spec. Not run: smoke, the rest of the e2e suite.
- No migration.

## CRM & CONTACTS BACK IN THE SIDEBAR (2026-12-29, the user, Claude Code Mac): LIVE on `main` (pushed on the user's go)
- The 2026-12-25 sidebar reorder (e9abc48) had put CRM & Contacts in a hidden group: the page worked, no link reached it.
  Now in the shown list on both consoles, after Automation Agent, as the Stitch mock has it. Nothing else in the nav moved.

## LISTINGS PAGE MARGINS TO STITCH (ADR 0139 amended 2026-12-29, the user, Claude Code Windows): LIVE on `main` (pushed 2026-12-29, the user's go)
- The user: too much margin left and right; "full Stitch jaisa". Measured on DEV at 1280/1440/1920 against
  docs/mocks/listings: Add Listing sat in a 1040px column (336px each side at 1920); every page stopped at 1600px.
- Now 24px at every width; Add Listing = form + rail; Listings imports in the Stitch frame (Contacts unchanged);
  Stitch-shaped loading skeletons; 11 tabs fit from 1440px; All Listings' Workspace column pinned when the table scrolls.
- Found on the way: Edit searched its stored address/suburb on open (Places calls, lists over the form). The search now
  runs only on typing; e2e added (break-tested red on the old code). Spinner role fixed (axe serious).
- No migration, no core change. Checks: console tsc + lint; e2e listings-frontend, listing-workspace,
  inspections-auction, past-sale, a11y on DEV; screenshots at 390/1280/1440/1920.

## AGENCY & TEAM MANAGEMENT, THE STITCH WORKSPACE (ADR 0144, 0145, the user, 2026-12-28, Claude Code Mac): LIVE on `main`
- **Live 2026-12-29:** prod backed up (prod-20261228T181502Z.dump.enc, 161 tables), 0133 + 0134 applied to production
  (19/19 memberships numbered, trigger and RLS verified read-only), pushed 52d5e0c..3338d63; all 4 Vercel projects Ready.
  INTEGRATION_TOKEN_KEY was already set on the agency/agent/admin projects. Then a spacing pass (the user: side margins):
  the team pages are full bleed like LIVE HUB/CRM (tab bar edge to edge under the header, 24px page margin, 1600px
  centred), the chip hides when it would be cut, lit tabs scroll into view, Team Chat's reply sits on the card edge, and
  Chat/Roles/Settings stack on narrow screens (their inline column splits had blocked it). Not yet done: a signed-in
  click-through on production.
- Worktree `/Users/saadiii/Job/realestate_ai-team-stitch`. Plan + screen map: docs/TEAM-STITCH-PLAN.md.
- The user: "pura stitch wala design … hr cheez"; decisions: HR data in an owner-only vault (0145); roles stay the 6 fixed
  roles, the matrix is read from can() (Create Custom Role shown, disabled).
- Migrations 0133 (member numbers + trigger, job facts, REIV/CPD, agent_target, member_hr, hr_document) and 0134
  (member_task): applied on DEV and production.
- Built: tab bar + Dashboard, Agents, Staff, Roles & Permissions, Teams & Office (team writes), Team Chat (on ADR 0035
  messages, Create Task from Chat), Agency Settings; Agent workspace (10 tabs) and Staff (8 tabs); job facts, targets,
  tasks; the HR vault (AES-GCM fields, Reveal audited, files in the private bucket via /team/hr-file, owner's HR access
  switch; excluded from the agency export, files deleted with the agency).
- Checks: core 3178 unit, console/core/smoke tsc, lint, console + web builds; smoke group "Agency & Team workspace"
  4/4 on DEV (trigger and vault checks break-tested red); browser on 3011: every tab rendered, job details, task,
  target, team, vault save/mask/reveal/file all saved on DEV. Not run: the full smoke, "Agency closure" group.
- Fixed on the user's go: can() no longer lets a read-only member edit, submit or sell a listing they are named on, or
  update a lead / write to its buyer (listing:edit|submit|sell, lead:update|mail:send now need write rights); guard
  tests break-tested.
- DEV test data removed: vault row, HR files and objects, task, target, Liam's job facts; the DQ test accounts (3) and
  invites (10); the polish pass's QA team and invite. Audit entries kept. A tool log printed the Harbour owner's DEV
  session cookie once: all 55 of that test account's sessions were ended.
- Polish pass (2026-12-28): Handover Records, Team on Create New User, Dashboard chat card, listing links fixed;
  deleteAgency HR-file test (break-tested). Final: 7 tsc clean, lint, core 3184 / ai 651 / db 45 / web 22, console +
  web builds; crawl 20 pages / 63 links / 0 broken on a production build.

## QUICK INVITE, AGENT OR STAFF (ADR 0140–0143, the user, 2026-12-27/28, Claude Code Mac): LIVE on main (pushed 2026-12-28, the user's go)
- **Production:** backed up first (`prod-20261228T115551Z.dump.enc`, 161 tables), then migrations 0130, 0131, 0132 applied
  (main's 0129 + listing-number backfill were already there); checked read-only after: 19 members, all agents.
- Worktree `/Users/saadiii/Job/realestate_ai-invite-v2` (branch `feat/invite-v2`), rebased onto origin/main add231d and pushed
  as main with `feat/buyer-notifications`' 12 commits. Client design: Stitch project
  394350011575160205 ("Remix of Agency and Team Management"; only a small "Create New User" popup, the rest drawn here).
- **Migration 0132** (`0132_member_kind.sql`): enum `member_kind` + `membership.member_kind` default 'agent', re-runnable.
  Applied on DEV 2026-12-28 with 0130/0131 (DEV re-ran those, already present, as no-ops); all 1012 DEV members are agents.
  **Production order, the user's go:** main's 0129 + `db:backfill-listing-numbers`, then 0130, 0131, 0132, then deploy
  (this code selects the column). ADRs renumbered 0139–0142 → 0140–0143 (main's listing workspace took 0139).
- ADR 0142 (security): an invite is claimed only with its token. Before, any sign-in with the invited email claimed it
  (sign-up does not confirm email). Invites now last 72 h (code default), safe only with 0142 in the same release.
- ADR 0140/0141: quick invite v2 beside v1 (every draft reader takes both); staff get no agent_profile and are never chosen by
  someone else for a lead, contact, listing, workflow assignment/round-robin, import match or offboarding receiver; agent→staff
  refused while they hold work; Edit sets role/kind (Q1: staff = admin/assistant/read_only) and the commission split;
  `profile:edit_own` + My profile on the agent desk; seats counted at invite. Assistant `invite_agent` is v2, prompt v34.
- ADR 0143: wizard permission toggles no longer written or shown (never enforced); column kept. Wizard folder deleted.
- Checks (after the rebase): core 3143, AI 651, db 43, web 22, typecheck (core, ai, db, console, smoke, e2e, web), console
  lint; before it: console + web builds; 15+ guards
  broken on purpose and red. New SQL checked READ ONLY on DEV. Screens screenshotted against Stitch (temporary preview, removed).
- Run 2026-12-28 on DEV: smoke 11 groups 75 passed / 0 failed / 3 skipped (data-dependent), Contacts re-run after the
  picker fix 15/0; TEST-PLAN DQ1–DQ13 in Chromium (port 3011, email off) all pass after three fixes: Done closes the
  popup first click; the confirmation email returns to the invite link (DEV confirms emails; ADR 0142 corrected);
  staff not offered in lead/contact pickers. Not reached in a browser: DQ2 "Invite sent" (email off), DQ4 seats full
  (Harbour has no seat limit; unit-tested). Gap: a staff member's invite names are dropped (no profile holds them).
- DEV test data left in Harbour Realty (TEST): Dana Quill (agent), a staff member shown as "Not Them", ~9 pending
  `dq-*` invites, one unattached auth user (`+harbour-dq-nolink-*`).
- `/team` page JS 5.79 → 9.4 kB (recorded in ARCHITECTURE.md § 11 with the cause).
- Not built: `update_agent` (assistant) still edits via the old role presets; handover without removal; teams.

## RENTAL HAS NO AUCTION (the user, 2026-12-28, Claude Code Windows): LIVE on main (rebased onto the invite release, the user's go). No migration
- Checked: open homes and the auction are separate rows and kinds (open / private / auction); one upcoming auction, no repeat,
  no overlap; `listing.auction_date` follows the auction row on add, edit and remove; the public page shows the open home
  under inspections and the auction in "Attend the auction". New e2e `inspections-auction.spec.ts` 2/2 on DEV.
- Fixed: a rent listing could take an auction time. Tab hides Auction on a rental; core refuses it (add + change); the
  import refuses `auction_at` on a rent row. Unit tests break-tested. Production had no rental auctions.

## LISTINGS FRONTEND AUDIT (the user, 2026-12-28, Claude Code Windows): LIVE on main add231dd (fast-forward, the user's go). No migration
- Production data checked read-only: 43 listings (sale live 26 / draft 2 / sold 5, rent live 10), no bad rows (sold price+date,
  no sold rentals, prices, numbers unique, agents, auction sync). No offers logged yet.
- Fixed (ADR 0139 amendment): All Listings filters on `next/form` (a plain GET form reloaded the whole page); an edit stays
  on its workspace (form keyed by `updated_at`); unsaved-changes guard on Add/Edit (`use-unsaved-guard.ts`; Back button not
  caught); status buttons in the workspace header (`workspace-status.tsx`, same rules as the row menu, Withdraw confirms);
  sold / under-offer listing cannot become Rent (form + `updateListing`, unit test break-tested); row-menu focus jump; Deal
  tab dates on the property's clock (hydration + AU-morning day); phone header overflow; "1 Live Listing".
- Checks: core listings 470 pass; tsc console/core/e2e; eslint; e2e `listings-frontend.spec.ts` 3/3 (two break-tested),
  listing-workspace 2/2, past-sale, flows publish, land-build #1, auction-estimate #1, a11y listings all pass on DEV.
  Fail on main too (not this change): auction-estimate #2, land-build #2, listing-looks — public web pages on DEV.
- Gotchas: `.env.dev` has no REVALIDATE_SECRET (the public-cache e2e tests need it in both the servers and the test env);
  two dev servers hit Next's memory threshold and restart; `.env.production.local` still on the laptop — the user should
  delete it and rotate the DB password.
- NEXT: the user's go to push/merge. Later (own decisions): accepting an offer could move the listing Under offer; workspace
  tabs re-render the whole page (5 reads) per click.

## LISTINGS WORKSPACE PHASE 2 (the user, 2026-12-27, Claude Code Windows): LIVE on main 40d21761 (fast-forward, the user's go)
- ADR 0139, migration 0129 (additive, NOT VALID checks, re-runnable): listing number AL-00248 (trigger + `listing_counter`,
  unique per agency), authority (status/signed/expires/ref), internal description, features, NatHERS, nearby facilities,
  offer terms on `lead`, `document.verified_at/by`. DEV migrated + `db:backfill-listing-numbers --confirm` (4,010 numbered).
  Production migrated 2026-12-28 (0129 + 43 numbered), live on main 40d21761.
- Core: `workspace-tabs.ts` (Listing & Agency, offers, enquiries, marketing, timeline — one statement each, query-count
  tested), `leads/offers.ts` (logOffer, respondToOffer), `setDocumentVerified`, overview `authorities` (expiring in 14 days).
- Console: workspace tabs Overview · Property Details · Listing & Agency · Photos · Marketing & Campaigns · Enquiries &
  Leads · Inspections & Auction · Offers & Transactions (offers + Log Offer + Accept/Counter/Decline, then the Deal) ·
  Documents (Verified mark) · Matching Buyers · Activity. Header "Log Offer". Number in header, table, cards; search by it.
  Overview KPI Expiring Authorities is real. Form: "Workspace details (console only)" section.
- Privacy: `listings/public-privacy.test.ts` (public reads' SQL + apps/web source scan), break-tested.
- Checks: core 3105 pass, 9 fail = the old Windows path/CRLF tests (entrypoints passes when CRLF/paths are normalised);
  tsc core/console/web(src)/e2e/db; eslint; new e2e `listing-workspace.spec.ts` 2/2 on DEV; screenshots vs mocks, fixed.
- Skipped on purpose: Mark as Leased (touches ~10 sold reads), REA/Domain/Meta sync and spend, AI summaries,
  open-home registrations, marketing contribution, vendor marketing approval.
- NEXT: the user's go to push/merge; production migration 0129 + backfill before that deploy.

## Buyer notifications + smoke on main (2026-12-08 → 2026-12-27, Claude Code Mac): LIVE on main with the quick invite (2026-12-28)
- Worktree `../realestate_ai-notif`, rebased onto origin/main 40d2176 (2026-12-28). Node 22 (brew `node@22`; the default Node 26
  is broken on this Mac: libsimdjson missing after a brew upgrade).
- Built: `/account/meetings` (the bell's "See all") lists "Recently sent alerts" (model summaries labelled) and "N unread" on
  agency emails; the guide drops a short "Now I'll search…" before a tool call (`packages/ai/src/pipelines/lead-in.ts`);
  the sidebar lists a chat just started; privacy policy "Automated decisions" section, marked
  `TODO: Lawyer Review Required before Production`; e2e `signed-in-buyer.spec.ts` (live guide step only with E2E_LIVE_AI=1).
- Found by a full `pnpm smoke` and fixed: migration **0130** (ai.listing lacked the facts ADR 0075 moved onto the listing:
  every query_data over leads/listings failed since 2026-10-31); migration **0131** (agency_id indexes on export_code,
  social_post_target); agency export catalog knows phone_account.auth_token, ad_destination.token_enc,
  social_page.page_token_enc (redacted) and review_report (not the agency's); Saved searches uses core's describeCadence
  (its copy read a 30-minute interval as "Every 1 h"); loading.tsx for 5 console pages; PROPOSED_ACTION_TOOLS matches 0111.
  Stale smoke checks brought to main's decisions: ADR 0088 chat scopes on card checks, ADR 0137 sold pages and offer
  visibility, the Stitch listing page's missing in-page bar, load-seed rows left out of per-row checks.
- **Renumbered 2026-12-28:** were 0129/0130, which clashed with main's 0129_listing_phase2 by number and by journal date
  (drizzle runs only migrations newer than the last applied, so they would have been skipped). Regenerated with drizzle-kit:
  fresh dates, snapshots chained to main's 0129. Both re-runnable; DEV ran them under the old numbers.
- **0130 and 0131 applied on production 2026-12-28 (with 0132)** (both additive; 0130 fixes the assistant's
  query_data on production too).
- Smoke: full run 353 passed / 18 failed; all 18 fixed; the failed groups re-run green. Search schedules and Open questions
  (cut off on 2026-12-27 when DEV stopped answering) re-run on 2026-12-28 after the rebase: 22 passed, 0 failed (~5 min).
- For the user: the Sold look page (ADR 0137) has no `noindex`, where the old off-market page did — a product call.

## RESILIENCE BATCHES 0-5 (the user, 2026-12-26, Claude Code Mac): LIVE on main 136ea8a (2026-12-27, fast-forward, the user's go). No migration. 5 Vercel projects (realeastate-ai-console, -console-4tcz, -console-pcuv, realestate-ai-console, realestate-ai-web) fail on every commit since 0df1081 — not this change; admin, agencyy, agent, users deploy fine
- Worktree `/Users/saadiii/Job/realestate_ai-resilience` from `origin/main` a700507, Node 22 (brew `node@22`; the 2 "known" core
  failures were Node 26's date format, all green on 22). Uncommitted until the user says; merge/push/production wait for their go.
- P0-1 minute tick: `runTick` hands each round an AbortSignal at the 45 s budget; understand-leads, social intent and workflow
  decisions start nothing after it and cut the call in flight; what is cut is RELEASED (not failed, not "Not sure", no attempt
  spent). Tick AI calls: 20 s / 1 retry (`tickCall`), drafts 30 s / 0.
- P0-2 assistant: model must answer in words after 35 s, call cut at 52 s; turn stored, conversation freed at once.
- P1-1 `Section` (console, Suspense + error boundary, rethrows redirect/notFound) on 17 secondary cards; web sidebar seed `.catch`.
- P1-2 buyer mail poll: POST `/api/mail/sync` (low priority, one at a time); smoke poll guard covers apps/web.
- P1-3 LiveRefresh refreshes a page only when a stamp part it shows moved (`@repo/core/mail/live-stamp`); badges/ticker from a
  client store fed by `/api/live` counts, sent only when the stamp moved (member-actor guard has that one exception).
- P1-4 `TabLink` ring on 19 tab/filter links. P2-1 memoised chat turns (web + console). P2-4 `SubmitButton` (now `@repo/ui`) on
  10 action forms. P2-2 only the Documents tab: the other popping cards render nothing when empty (design call for the user).
- P2-5 deleted both legacy AI loops, `LLM_AGENT_LOOP`, `WorkflowsPage` (+ css). Parity request snapshots kept.
- Checks: typecheck 11/11, lint, unit core 3047 / ai 645 / auth 53 / ui 4 / db 39 / web 22, both builds after every batch,
  10 + 1 break tests red, smoke "Console navigation" (break-tested), e2e on DEV (worktree servers :3015/:3016, no-spend AI key):
  overnight, ai-agents, api-errors, failures, leads-board, live-hub x2, sends-paused, sign-out pass (live-hub agency and
  sends-paused failed once in the long run, pass alone); 7 targeted browser checks + isolation proven both ways.
- Batch 6 done 2026-12-26 (read-only): no slow user-facing query; see SESSION. Optional: index deal_condition(due_on).
- NOT done: admin overview isolation in a browser, phone widths,
  communication-centre spec (skipped: needs tokens), a live model.

## NEXT (from the 2026-12-26 session)
1. `pnpm smoke` groups touched and not run: lead inbox offers, mail inbox, contact visibility, "no listing without an agent".
2. A real past-sales file through the console import (geocoding), with `agent_name` and two sales of one address.
3. Signed in on production: the leads board and Communication Centre, which ran without migrations 0126/0127 until today.
4. Vercel: the `*-console*` and `realestate-ai-web` projects fail on every main commit (old projects); the live four pass.
5. `secure_backups/backup.sh` reads the repo's `.env.local` (DEV): fix it to read the production env file.

## A HOME SOLD MANY TIMES (the user, 2026-12-26, Claude Code Mac, ADR 0138): on `main`, production migrated
- /sold: one card per address (latest sale), none while live/under offer; live ads show no sale history.
- Import: several sales of one address in one file; a sold row is a duplicate only of the same sale; `agent_name` keeps a
  past agent with no account (`listing.sold_by_name`, no listing_agent, offer to admins). Template + README updated.
- Checks: tsc all, unit (core 2 failing already on main), both builds, new tests break-tested red, DEV rollback stories
  (two sales + name-only agent: history, one /sold card, offers to the right person). NOT run: smoke, a real file import
  through the console (geocoding), a browser look.
- Production: 0128 first applied by hand (backup `prod-20261226T112857Z.dump.enc`), then the journal caught up below.
- Production had been missing 0126 (lead.outcome) and 0127 (communication centre) though their code was on main. On the
  user's go, after backup `prod-20261226T122008Z.dump.enc`, `db:migrate` with CONFIRM_PRODUCTION applied 0126, 0127, 0128
  (12:2x UTC): journal 129 = repo, all objects present, RLS on the two new tables, row counts unchanged.

## SOLD PAGE + OFFER TO THE SELLING AGENT (the user, 2026-12-26, Claude Code Mac, ADR 0137): on `main`
- `/property/<id>` with a sale redirects to that sale's `/listing/<id>` Sold look (buy/rent layout): "Last sold on", Watch,
  history with every sale's lead agent + agency and "Sold N times on this site", and on the latest sale "Make an offer" + form.
- A private offer is now `assigned_to` the sale's lead agent and emailed to owners/admins + that agent. `lead:read_offer`:
  admins all, any other member only an offer assigned to them; Offers tab, folder and badge stay admin-only. Later the same day:
  the offer's contact shows to its assignee, and an admin may (re)assign an offer to any active member (checked on DEV in a
  rollback: X sees lead + contact, after reassign Y does and X does not).
- Checks: tsc core/web/console/smoke, unit (core 2 failing already on main, web 22, ai 646), both `next build`, new tests
  break-tested red, new SQL run on DEV in a rolled-back transaction (agent sees own offer in leads + mail, another member does
  not, agent in recipients), local screenshot. NOT run: smoke (three offer checks edited, typechecked only), a real offer email.

## USER-SIDE UI FIXES + FIND AGENT FILTERS (the user, 2026-12-25, Claude Code Mac): on `main`
- Last old-topbar pages moved to the sidebar: legal pages, /account-deleted, /look into `app/(workspace)/` (addresses unchanged);
  404 and error wrap themselves in `WorkspaceShell`.
- Signed out, the sidebar's "My agents" keeps its heading and shows a small "Sign in" chip instead of the agent list.
- Portal pages (`[data-skin=portal][data-page]`): buttons drop the browser's outset border and use the page font (no preflight).
- Account, Messages, Meetings: `--shell-accent` fallback is the brand red, not the old green.
- Find Agent card (ADR 0123 amended): smaller appraisal button, "Suburb sales & performance", suburb figures count **lead-agent
  sales only** ("Properties sold (as lead agent)"; All suburbs unchanged). New Filters: language, specialty (public profiles
  only), minimum rating (SQL average of visible reviews). Review highlights NOT built (user's decision; ADR 0128 not planned).
- Teal buttons the user saw were a Chrome extension on their machine (Incognito shows red). Not a code issue.
- `.env.local` and `.env.dev` both point to the DEV project (`jhiale…`, checked 2026-12-26); production is only in Vercel.
- Checks: web + core tsc, eslint, core local-agents + query-count 66/66 (lead and public gates break-tested red), local browser
  check signed out at 1440. NOT run (user: no tests): smoke, e2e, dark theme, phone widths, signed-in account pages by eye.

## PUBLIC PAGES TO STITCH (the user, 2026-12-25, Claude Code Mac): on `main`
- /sold to Stitch "Browse Pakenham (2, v4)"; home Explore tiles, section titles and Browse pills in Stitch's card style; the results
  search bar at Stitch sizes; the Stitch scope (Inter, greys, crimson) on every `[data-skin=portal][data-page]` page.
- /affordability, /inspections, /opportunities, /renovation moved into `app/(workspace)/` (sidebar shell, addresses unchanged).
- Checks: tsc, eslint, web unit, `next build` exit 0, screenshots. NOT run: smoke, e2e, dark theme, phone widths.
- Follow-up 2 (same day): /sold is now /search's frame exactly (1200px 12-column grid, same heading, tabs, three ad slots; the
  Buying/About/suburb panels and the round Back are gone) and SoldResultRow is ResultRow's card (banner, photo carousel with all
  photos, specs) plus a "Sold" pill and "Sold on 23 Dec 2026 · 2 days ago" (`soldAgo` in apps/web/lib/days.ts, tested).
- Follow-up 3: the sold card has the Save star. `addToShortlist` now takes a live listing OR a sale /sold shows (status sold with
  sold_price and sold_date); withdrawn/draft still refused. New smoke assertion in the Shortlist (C4) check — NOT run yet.
- Follow-up (same day): /sold cards carry the search card's yellow banner (agency colour, else yellow; lead agent's name and face).
  `recentSales` now selects agency colour and the lead agent inline (still one statement). /search stays as it was: a Stitch restyle
  of it (62ea98d) was pushed and reverted (b1ace0b) on request.

## RESERVE PRICE (the user, 2026-12-25, Claude Code Mac): branch `feat/auction-reserve-price`, NOT merged or pushed
- Two prices on a sale: the free price text (the card's title) and the **reserve price** (the seller's minimum, public). ADR 0124 amended:
  the existing `auction_estimate` number is relabelled "Reserve price ($)" on the form and "Property reserve price: $X" on the search card
  (with an info tooltip), the listing page and the buyer's Auctions hub. No migration.
- Same branch: the chat's right sidebar lost its "Your search" brief (Matches and the map stay).
- Same branch: **the guide needs an account** (ADR 0111 amended). `/api/chat` answers signed out `401 sign_up_required` before any
  key/cap/read/model; one **sign-in popup** (`apps/web/components/sign-in-dialog.tsx`, in the root layout) opens instantly on the chat's
  Send, a heart, and every same-site link to /login or /signup; the forms are the pages' own (`app/(auth)/forms.tsx`). Help, search and
  listing pages are not gated. e2e DH5 rewritten; new smoke check "a signed-out chat turn is refused"; smoke's live-AI `chat()` now
  skips on 401 (`shortcut:` — smoke has no web session).
- Checks: core + web unit tests (2 unrelated core failures: card-updates date, due-diligence), typechecks (web, console, smoke, e2e),
  lint, `next build` of web, and a headless Chromium run on `next start` (DEV): popup in ~90 ms with no /api/chat request, sign-up switch,
  Esc, links, heart, a wrong password lands on /login with its error, a real sign-in from the popup saves the pressed heart.
  NOT run: smoke (new check not broken-on-purpose), the e2e specs, the console in a browser.

## SIDEBAR REORDER (the user, 2026-12-25, Claude Code Mac): e9abc48 + help fix 98aecac on `main`, both pushed on the user's go
- Both consoles, top of the sidebar in the user's order: Live Hub · Communication Centre · Leads & Opportunities (was Leads) ·
  New Task (was Overview; agent: `/assistant`) · Automation Agent · AI Agents (My Agents right under it) · Listings · Properties ·
  Agents & Team (agency only). Recents (chat history) moved under the nav. Only `components/shell/` changed: no page, route or logic.
- Every other group has `hidden: true` in `surfaces.ts` (Daily work, People, Properties = Pipeline only, Marketing, Automation,
  Knowledge & insights, Money): off the sidebar, pages still open by URL. Remove the flag to bring a group back (the user: "may
  add some back later; don't delete them"). Settings stays visible because Sign out lives only there.
- My first version handed the help bot only the visible groups. That left it not knowing which page it was on for any hidden
  page (e.g. `/bulk-email`) on production, and broke core help.test (`/assistant` is now "New Task"). Fixed in 98aecac: all groups go to help again, `HelpNavGroup.hidden` makes the guide say "not in the sidebar for now,
  opened by its link", and stale steps were corrected (Recents position, Listings, Agents & Team). New test, break-test red.
- Checks: core help 47 (break-test red), core 3015/3017 (only main's own card-updates and due-diligence fail), core typecheck,
  console `next build` exit 0. NOT done: looking at the sidebar in a browser. The guide's other "Section → Page" steps (Marketing
  → Bulk email etc.) still name hidden sections; one guide line tells the bot to give the link instead.

## LIVE HUB ON THE AGENT DESK (ADR 0130 amended, 2026-12-25, Claude Code Mac): on `main`, no migration
- `/my-live-hub` (+ approvals, recommendations, dashboards, workforce, schedule), first in the agent sidebar. One page body for
  both consoles (`components/live-hub/pages.tsx`); links mapped per console by `hubHref` (`components/live-hub/paths.ts`).
- Fixed on the way: `mayPause` was always false for an agent (core `mayPauseHubAgents`); AI Agents' Reminders "Open" led an
  agent to agency pages.
- Checks: core live-hub 23 (new test, break-test red), core (main's own failing: card-updates, due-diligence; the help.test
  failure after the sidebar reorder is fixed, see SIDEBAR below),
  core + console typecheck, eslint, console `next build` exit 0; e2e `live-hub.spec.ts` both tests green on DEV (agency + new
  agent test; break-tests red ×2: a `/customers` link, the shortlist cookie path), and again after merging main; ai-agents e2e green. Needs `next dev` for e2e: a `next start`
  build over http drops the Secure pins cookie, so Shortlist fails there (both tests, not a code bug).

## COMMUNICATION CENTRE (ADR 0135, 2026-12-24, Claude Code Mac): on `main` (d9c6d8d, d5327ad, then the channel isolation), live on Vercel. Migration 0127 on DEV; **production: the user runs it themselves** (0125?/0126/0127 pending there)
- Production `/communication` (and `/inbox`, which redirects there) showed `relation "social_reply" does not exist` until 0127 is
  applied. The user runs backup.sh + `db:migrate` (CONFIRM_PRODUCTION) in their own terminal so DIRECT_URL stays out of chats;
  check it with `select created_at from drizzle.__drizzle_migrations order by created_at desc limit 1` = 1798100627219.
- Channel isolation: `listCommunication` loads Email, Texts, Facebook & Instagram with `Promise.allSettled`; a failing source is
  empty and named in `failed` (a notice on the page, the error in the server log); client details failing degrades too.
  2 tests (break-test red), console `next build` exit 0.
- Inbox moved in (ADR 0135 amended): Inbox and Social inbox gone from the sidebar; `/inbox`, `/inbox/texts`, `/inbox/new` (and
  `/my-inbox…`) redirect to the same conversation (`lib/to-centre.ts`); folders `?f=` Unread / Assigned to me / Offers / Agency
  mailbox over every channel; the lead's form message, Status + Assigned to, original formatting, attachments, Send again,
  "Sent from"; New email (`/communication/new`), New text (`?new=sms`); Tie/Untie a Facebook/Instagram sender; the AI's intent
  pill; `MailSync` pulls inbound mail while the page is open. `/social` stays for connecting Pages (Manage Pages link).
  Checks: core 3009 (same 2 of main's failing), 5 new tests (break-tests red ×2), e2e extended and green on DEV (redirect
  break-test red), console `next build` exit 0. DP10–DP15 added to TEST-PLAN.
- From the Stitch project "Remix of Communication Centre" (9681368144395797908). Mocks: `docs/mocks/communication-centre/`.
- `/communication` (sidebar under Live Hub) and `/my-communication` (agent, top): Messages, four cards, channels, the list, the
  open conversation with a reply box, Client information, and the "Client Role & Action Likelihood" modal (`?edit=1`, no JS).
- Core `@repo/core/comms`: merges each channel's own scoped reader (mail threads, SMS conversations, the agency Pages' senders),
  cards, channel states, `getConversation`, `getClientCard`, `markAllConversationsRead`. Replies go back the way they came:
  email `sendReplyAction`, SMS `sendSmsAction` (own number), Facebook / Instagram DM and Instagram comment `sendSocialReply`
  (new, `social:reply`, Meta v27.0, 24-hour window; a Facebook comment opens on Facebook). WhatsApp / TikTok / X: drawn "Soon".
- Migration 0127 (DEV applied 2026-12-24): `social_reply`, `social_read`, `contact.likelihood`. **Production not yet** (DEPLOY.md
  "Communication Centre"); the code is safe before it except the new page itself and saving a likelihood.
- Checks: core 3004 (2 failing are main's own: card-updates, due-diligence), ai 646, db/ui/auth/web green; core + console + e2e
  typecheck, eslint, console `next build` exit 0; 15 new unit tests (break-test red ×4); e2e `communication-centre.spec.ts` green
  on DEV (console :3017 with a throwaway `INTEGRATION_TOKEN_KEY`, stub Page token), break-test red at the agent check.
- Not done: a real Facebook/Instagram send (needs Meta App Review + a real Page), an email or SMS sent from the page (same actions as
  Inbox/Texts), DP5/DP9 by hand, smoke. The modal has no Esc/focus trap (it is a link-driven page state).

## LEADS BOARD + lead workspace (ADR 0134, 2026-12-24): merged to `main` (the user's go), no migration
- From the Stitch project "Remix of Leads and Opportunities" (3086961314573487264). Saved mocks: `docs/mocks/leads/`.
- `/leads` and `/my-leads` are one board of every inbound thing: enquiries, inspections, appraisals, offers, auctions (an enquiry or
  inspection on a listing with an auction date), emails no lead owns, texts, missed calls, meetings, social messages. Core
  `leads/board.ts` merges the existing scoped readers (a refused source is simply absent); filters stage/type/temp/role/agent/since/q, 25 a page.
- View opens the workspace as pages, not a popup: `/leads/<contactId>[/<tab>]` with eight tabs (Overview … Notes), Next/Back in the footer,
  Close back to the board. Rows without a contact open where they live (inbox thread, texts, missed calls, calendar, social).
- 2026-12-24 second pass (merged to `main`): matched to the mocks screen by screen — Likelihood + lead score (core `scoreLead`, a fixed
  rule, never AI), checkboxes, filters/More filters as drawn, Sync portals → Integrations, one-line tabs, flat journey, notes | documents.
  Converted and Lost added (migration 0126 on DEV; **production migration still to do** — dump first, see DEPLOY.md
  "Lead outcomes"; the code is safe before it). "Lead score", not "AI lead score".
- Checks: core + console typecheck, eslint on new files, 10 board unit tests (break-test red), help test lines, console `next build`,
  e2e `leads-board.spec.ts` green on DEV (console :3013 with `.env.dev`). Its red runs were all the dev server restarting or the
  machine sleeping mid-run, never the page.
- Overlap to decide: the lead workspace and the CRM contact page (below) are both eight-tab pages on one person.

## CRM & Contacts (ADR 0133, 2026-12-23, Claude Code Mac): LIVE on `main` (b345cbe, spacing fix 8cc5762, 2026-12-24), no migration
- Sidebar entry renamed "CRM & Contacts" on both consoles (was Customers / Contacts); the help guide says the same (help.test.ts
  goes red on the old name). Routes unchanged; admin pages keep "Customers". The user checked it and gave the go.
- Spacing fix (the user: "same to same, padding and margin"; they checked it in the browser and gave the go): the workspace is
  the page edge to edge, design sizes measured against the Stitch screens; the profile's panels restyled only inside it via
  `crm-embed` (contacts.module.css); list rows one role pill, "missing" as a marked icon. TEST-PLAN DO9. Console tsc, lint,
  `next build` exit 0 after merging main (leads board, ADR 0134); e2e ad-audiences, DA1/DA2/DA6, DA3/DA12 green on DEV.
- Merged on the user's go after they passed TEST-PLAN DO1–DO8 in the browser. Fast-forward of `feat/crm-contacts`; console + web
  `next build` exit 0 before the push. Vercel: admin, agent, agencyy, users Ready; the five `*-console*` / `realestate-ai-web` fail as on
  every commit. CI `check`: typecheck, lint, test green; only `pnpm audit` fails, same as on 8a93eed. Not run: smoke, live AI summary, DA19.
- From the Stitch project "Remix of CRM and Contacts" (2652654271736934170, this account). Mocks: `docs/mocks/crm-contacts/`.
- `/customers` and `/my-contacts` are the design's list: cards (`contactDirectoryStats`, one statement), role segments, filters that apply
  themselves, More Filters (Export CSV / notes, Save this filter), Saved Views (saved filters), table or grid. New row columns are subqueries
  under the leads' and inbox's scope. The design's popup is the page `/customers/<id>?tab=…`: eight tabs, the AI rail; old `?tab=` keys land
  inside the tab that holds them. Facts the platform does not keep (VIP tier, DOB, employment, finance, household, referrals, values) left out.
- Checks: core contacts + query-count + help tests, core/console/e2e typecheck, eslint, console `next build` exit 0, 6 new guards broken and red
  (one was green at first; its test was tightened), browser on DEV (port 3016) as owner and agent: list, grid, filters, all eight tabs, old
  tab links, Quick Add, Ask (typed, not sent), close; e2e `ad-audiences.spec` and `data-export` DA1/DA3 green on DEV.
- Not done: no live summary (a model call), DA19 (sends an email), smoke, TEST-PLAN DO1–DO8 by hand. Sidebar labels still say Customers/Contacts.

## AI AGENTS on both consoles (ADR 0132, 2026-12-23): merged to `main` (the user's go), no migration
- From the Stitch project "Remix of AI Agents" (3394776648606265637, this account). Saved mocks: `docs/mocks/ai-agents/` (agents-directory,
  agent-open, upcoming, scheduled, reminders, routines, routine-detail).
- One AI agent per Skills card (22 agency, 18 on an agent's console; names like Email AI, SMS AI, Listing Writer AI). Sidebar: "AI Agents"
  (agency under Live Hub; agent at the top) and "My Agents" = hearted agents, three shown, "Show more (N)". Hearts: cookie `ai_agent_favs`.
- Routes `/ai-agents` and `/my-ai-agents`: directory (tabs by skill group, heart, the skill's switch), `/<slug>` (chat on the left,
  Intelligence on the right: Upcoming, Scheduled, Reminders, Routines, two each + popups), `/<slug>/<section>` View All pages (search,
  filters, sort, list/calendar for Upcoming), `/<slug>/routines/<key>` (instructions, schedule, on/off, run history).
- Create Routine turns the form into words in the agent's chat box (typed, never sent); the chat proposes a card as today.
- Checks: core + console + e2e typecheck, eslint on new files, 13 unit tests (break-test red when the agency-only filter is removed),
  console `next build` (10 new routes), e2e `ai-agents.spec.ts` green on DEV (console :3013 with `.env.dev`, throwaway agency, teardown
  clean). Fixed from screenshots: filled buttons without a colour, heart turning dark on hover, a waiting card showing its made time.
- Not done: no live chat send (a model call — the user's go). Overlap to decide: the Automation Agent below has its own
  Upcoming/Scheduled/Reminders/Routines pages. Known, not from this work:
  `isolation/entrypoints.test.ts` fails on Windows (backslash paths and CRLF).

## 12 on at a time (ADR 0131 amended, 2026-12-23, Claude Code Mac): on `main`, no migration
- The user: like the buyer side, one limit of 12 active per person across tasks, repeating sends, workflows and AI skills (reminders, a workflow's
  own run tasks and anything off do not count). Checked under a per-person lock at every switch-on: task approve, createAutomation /
  setAutomationStatus, saveWorkflow / setWorkflowStatus, setSkillEnabled; the owner's allowance. Replaces 5 active tasks per person.
- Checks: core 2961 (2 failing are main's own), ai 646, typecheck, console + web build exit 0, 7 guards broken and red.
- Not checked: whether anyone on production already has more than 12 on (nothing is switched off; they cannot add until under 12).

## Automation Agent (ADR 0131, 2026-12-23, Claude Code Mac): built on branch `feat/email-agent-pages` in worktree `../realestate_ai-emailagent`, NOT committed, no migration
- The user: the console's version of the buyer's Scheduled tasks, named Automation Agent, on agent and agency; every skill's context but schedules only;
  a task of up to 12 steps in their order; right-hand panel; "View all" opens the Stitch "Grok Email Agent" screens (REAL AI USER PROJECT).
- New chat scope `automation` (`?chat=automation`, sidebar Automation → Automation Agent / Automations). Holds exactly `SCHEDULING_TOOLS`; each action asks its
  own skill's switch. `TASK_LIMITS.steps` 10 → 12. `create_automation.channel` (only where the chat has none). Prompt `chat-scope@v4`.
- Core `automationBoard` (`@repo/core/automation-agent`): meetings, tasks with % done, reminders (`remind` steps), routines. API `/api/automations?view=board`.
- Pages `/automations/{upcoming,scheduled,reminders,routines}` and `/my-automations/…`; `?open=<key>` is the existing automation detail.
- Not built (the user): the design's AI-research routine and inbox reading. Its "Automatic sending" option is not offered (non-negotiable 7).
- Checks: core 2928+ tests (failing ones are main's own: live-hub help lines, card-updates date format, due-diligence), ai 646, typecheck, lint,
  console `next build` exit 0, 7 guards broken on purpose and red. Browser on DEV (port 3016): agency owner + agent chat panel, four pages, a routine's
  detail. NOT done: a live model turn in the new chat (costs), smoke, TEST-PLAN lines.

## LIVE HUB in the agency console (ADR 0130, docs/LIVE-HUB-PLAN.md, 2026-12-23): merged to `main`, no migration
- From the Stitch project "LIVE HUB" (owned by another account; remixed into this account as 4914566480815743957; a duplicate remix
  12611731412579994847 can be deleted — the user's call). Saved mocks: `docs/mocks/live-hub/`.
- Sidebar: Live Hub only (the timeline opens inside the hub; the user, 2026-12-23). Routes `/live-hub` (Home: 4 tiles, approvals, recommendations, dashboards,
  workforce), `/approvals`, `/recommendations`, `/dashboards` (Shortlist), `/workforce`, `/schedule` (day/week/month).
- Core `packages/core/src/live-hub/`: six agents as views over skills/tools, `listHubApprovals`, `editProposedEmail` (author only),
  `hubEvents` (one statement, 11 sources, agency clock), `hubWorkforce`/`pauseHubAgent`, `listHubRecommendations`, Shortlist pins.
- Writes reuse existing actions (approve/reject/cancel card, resolve opportunity, unschedule post) plus `lib/live-hub-actions.ts`
  (edit email, pause agent, shortlist cookie). Postpone only with `ASSISTANT_SCHEDULING=1`.
- Checks: core + console typecheck, lint on the new files, 14 new unit/permission tests green, console `next build`. On DEV with a
  throwaway agency (removed after): every tab and dialog screenshotted next to the mocks; fixed what differed (reset specificity ate
  button padding, drawer under the Help button, select caret, cancelled/failed items, a scheduled card showing its approval time
  instead of its run time). Save Draft and Dismiss tried for real.
- Sign-off (2026-12-23, branch `feat/live-hub`): e2e `packages/e2e/tests/live-hub.spec.ts` green on DEV in both modes. Default mode
  (CI-safe) approves and postpones `add_note` cards only and checks a stale card's error; `E2E_MAIL_OFF=1`, only against a console
  started with RESEND_API_KEY and EMAIL_DEV_ALLOWLIST empty, also approves the edited email: "Email is not set up", card failed, no
  mail_message. Fixed: a reopened dialog could show the old draft until the refreshed list arrived (now applied locally on save).
  `.mcp.json` (Stitch key) is in `.gitignore`. QA screenshots archived outside the repo (Desktop/live-hub-qa-shots-2026-12-23).
- Then (the user, 2026-12-23, branch `feat/live-hub`, not pushed): the agent popup chats for real (ADR 0130 §8; no live send tried —
  it costs); interest signals in AI Recommendations (§7; the website part needs INTENT_SIGNALS_ENABLED=1, unset in .env.local);
  whole rows open their popup; Shortlist as drawn. Checks: console build, typecheck, lint, 58 core tests, e2e green on DEV (mail-off).
- Then (the user, 2026-12-23, on `main` uncommitted): approvals list the decided cards after the waiting ones, three shown and
  "Show N more" (ADR 0130 §9); recommendations always show four, topped up with tips (§10). Checks: core + console + e2e typecheck,
  lint, 22 live-hub unit tests, e2e green on DEV (mail-off), teardown clean, console `next build` green.
- Known, not from this work: `isolation/entrypoints.test.ts` fails on Windows (backslash paths vs the allowlist).
- Known, not from this work: `packages/core/src/permissions.ts` has `case 'review:read'` twice (lines 1054 and 1147; esbuild warns).

## Detail pages, Build = land, agent and agency pages, reviews (DETAIL-PAGES-PLAN, ADR 0127, 0128, 2026-12-19): on `main`, migration 0124 on production
- Built in `../realestate_ai-detail` from the Stitch project "REAL AI USER PROJECT" (id 16158106449588743216, shared with this account).
  All seven plan steps: 1 Buy/Rent/Land on the listing form and Build finds land (ADR 0127); 2 one listing page in four looks (Buy, Rent,
  Build/Land, Sold; a sold ad renders its own look); 3 an address search opens the current listing's look; 4 search sidebar is Popular,
  Cheapest, Suburbs near (topSuburbAgents and its panel deleted); 5 Find agents cards to the design with real Enquire and appraisal leads;
  7 reviews (ADR 0128: tables, can() rules, bell + email, console /reviews, /my-reviews, admin /review-moderation, stars everywhere);
  6 `/agency/<slug>` and `/agent/<slug>`.
- Not built, by the user's choice (2026-12-19): Property highlights (AI). The section is not drawn.
- **Production, 2026-12-19 (the user's go)**: encrypted dump `prod-20261219T165422Z` (17M, 156 tables with data, read back in full);
  migration 0124 dry-run in a rolled-back transaction, then applied with its ledger row (sha256 of the file, journal `when`); checked
  read-only after: both tables, RLS on, 11 valid indexes, 5 CHECKs, 0 rows, 43 listings untouched. Then merged to `main` with main's
  ADR 0125/0126 (buyer help centre, Property Hub tabs): this branch's ADRs were renumbered 0127 and 0128.
- Checks: unit (core's 2 known Node 26 failures only), typecheck all 11, lint, both `next build`s, e2e specs per step on DEV (see SESSION),
  guards broken on purpose and red. Smoke on DEV (the user's go): "Search sidebar" and "Reviews (ADR 0128)" both green.
- Decisions the user kept (2026-12-19): a lead from a card asks for the visitor's address (lead.property_id is NOT NULL); "Add auction to
  plan" (changed 2026-12-22 on the user's ask) saves the home, so it shows in Property Hub → Auctions; the .ics is a small link under it,
  and the open-home plan still holds open homes only; reviews show the author's first name; reporting needs sign-in.

## Buyer help centre and help chat (ADR 0125, 2026-12-19): on branch `feat/buyer-help-centre`, not pushed, no migration
- The name at the foot of the sidebar → Help → Help center / Chat with help / Terms / Privacy, each in a new tab. `/help` (10 collections,
  ~40 articles in `packages/core/src/help/buyer.ts`), collection and article pages, and a corner chat (Home | Messages) on `/api/help`.
- The chat is ADR 0088's help bot with `audience: 'buyer'` (prompt `help-buyer@v1`, `ai_run.feature = 'consumer:help'`): public, per-IP limit,
  `AI_HELP_DAILY_CAP`, the AI budget. Registered in the isolation and AI-budget guard tests.
- Checks: core buyer tests (link guard broken on purpose → red → restored), ai help-bot + parity, typecheck core/ai/web/console, lint, web unit,
  browser screenshots (light, dark, phone; signed out; signed in with a throwaway DEV `e2e…@e2e.test` buyer, deleted after).
  Live (user's go, 2026-12-19): one Haiku 4.5 answer on DEV, right and in 6.1 s, one `ai_run` row (`consumer:help`, `help-buyer@v1`,
  US$0.0071: the first call writes the 4,555-token cache). It answered Roman Urdu in Urdu script.
- **English by default (the user, 2026-12-19):** the bot answers in English whatever the person writes in; Urdu or Roman Urdu only when asked
  for. A rule in the list was ignored live (casual Roman Urdu in, Roman Urdu out, US$0.0064, cache write 4,632, no cache read: a changed
  prompt writes the cache again). Now a `Language:` paragraph before the rules, with that very example. Unit-checked, **not run live yet**.
- `next build` of apps/web passes (/help static, every collection and article prerendered). No smoke or e2e.
- On Windows, core's `help.test.ts` (2) and the route guards in `entrypoints.test.ts` / `ai-budget.test.ts` (4) fail for every route on `main`
  too: they compare `relative()` paths, which have backslashes here. Not this change.
- This Windows checkout has no `apps/web/.env.local`, so `pnpm dev` runs with no DB, Supabase or AI keys (login 500s). Started here with
  `node --env-file=../../.env.local node_modules/next/dist/bin/next dev` from `apps/web`.

## Estimated auction price; a new listing opens on Open homes (ADR 0124, 2026-12-18): on `main`, migration 0123 on production
- Inspection and auction times were already on a listing's Open homes tab (ADR 0081). "Save as draft" on a NEW listing now lands there, and the
  tab says what each kind does publicly (Open home: Inspections search; Auction: Auctions; by appointment: neither).
- `listing.auction_estimate` (migration **0123**, one nullable column): "Estimated auction price ($)" on the form for a sale; shown on a search card
  beside an auction still to come. Not a reserve (the seller's private number). Not on the listing page, imports or exports yet.
- Fixed with it: a card showed an auction that had passed (`auction_date` is only re-synced on an open-home write).
- Migration 0123 applied on DEV, then on production 2026-12-18 (user's go) after an encrypted dump `prod-20261218T145516Z` (156 tables with
  data, read back in full). Checked read-only after: the column is there, 43 listings untouched.
- Checks: unit (core 2 failures also on `main`), typecheck, both `next build`s, rolled-back DEV check, guards broken on purpose and red.
  New e2e `auction-estimate.spec.ts`: see the latest SESSION entry for its last run.

## Search views and Agent | Agency (ADR 0123, 2026-12-18): on `main` (996dd80), no migration
- `/search` has List | Map | Inspections | Auctions (Rent: no Auctions), `/sold` List | Map, `/agents` Agent | Agency inside the workspace.
- Map draws on `realestate-ai-users.vercel.app` (5 pins for Pakenham). A per-deployment `…-<hash>-real-estate-project.vercel.app` address
  is refused by the Google Maps key (RefererNotAllowedMapError) and shows a grey box: open the main address. TEST-PLAN SV2 (click a pin) is the user's.

## The buyer's sidebar workspace (ADR 0120, 0121, 0122, 2026-12-16): pushed to `main` on the user's go (2026-12-16), migration 0122 on production
- **Second round, 2026-12-16 (`docs/USERSIDE-UI-PLAN-2.md`, steps 1 to 5 built, unit tests, typecheck, lint and both builds pass on the merged code; smoke and e2e were stopped by the user part way, 6 of 18 browser tests red: 4 console ones that wait for
  "networkidle", `admin-visitors` (the test server had no AI budget) and `data-export` DA19/DA20, whose cause was not looked at).** Browse | AI Search
  above the menu (`/` is AI Search); Favourites is a tab of Property Hub (`/account/hub`); the guide's steps show as they run (`tool` frames now
  come twice, `running` then `done`); what to ask next sits in the message box; the name at the foot opens a menu; All settings is a window
  (`#settings/<tab>`); light, dark and system, kept in a cookie (`lib/theme.ts`). Drawn and marked "Soon", no logic: add account, language,
  text size, personalisation, notification choices, Google Calendar, phone, picture, data download. Not started: attachments, several accounts.
- Migration 0122 (this branch's own 0115 to 0117 in one file, dated behind `main`'s) applied on production 2026-12-16 after a rolled-back dry
  run. **No backup was taken before it: the user chose to skip it** (the last one known is `prod-20261215T173500Z`).
- New search has every tool. **Scheduled tasks is a chat** (`/chat?agent=tasks`) that sets up tasks, saved-search alerts and automations: one list,
  one limit of 12 active. The form, the Automations page and editing an alert's time are gone (delete it and ask again); old addresses lead to the chat.
- **An agent does only its own work.** A small model sorts each message in an agent's chat before the agent answers (`agent:scope`, about
  US$0.0012 a message); another's work gets fixed words and a button to the right chat. If that check fails the turn goes on, with the tools still refused.
- An agent may schedule its own work: AI Property Search, Discovery, Opportunity, Suburb, Comparison, Inspection AI and Property Monitor. The others say
  their work cannot be put on a schedule (the user has not decided on this one; `AGENTS_WITH_TASKS`).
- Tasks and Automation are on until switched off (were off until switched on). Their emails still stop with one click.
- Panel: Activity by day, Library with switches and chats, Details of the open task. Every chat is in Searches, with its agent as a chip.
- New in chat: watch an address, what is watched, which homes have notes (never what they say), what Personal Property AI knows. Prompt v24, 27 tools.
- Signing in with nowhere to return to now lands on `/` (was the Automations page).
- Still with the old header: the 404 and error pages, Affordability, the Agents directory and the other public pages.
- Fonts: `FONT_SET` in `apps/web/app/site-fonts.ts`; `'portal'` brings the old ones back.
- Live AI on DEV (Haiku 4.5): US$0.335 in all of the US$0.50 allowed. The scope check was right on 44 of 46 sentences; both misses were then fixed.
- Not tried: real speech, a real phone, a task's own next-morning run on a server, the agency side's smoke groups. Five console e2e tests fail waiting
  for "networkidle" (the live stream never goes idle); not compared with `main`. Chrome sends the mic's sound to Google: the privacy policy may need a line.
- Manual steps: TEST-PLAN section DN. 46 Finder copies are in `_duplicates/` (ignored by git): 36 identical, 10 differ; the user looks, then delete.

## Account page + Suburb AI discoverability (2026-12-08): LIVE on `main` 6be0529, 2026-12-10 (the user's go), no migration
With the three skill-bug fixes below. Both `next build`s passed; Vercel admin, agent, agencyy, users green; live pages checked signed out.
Smoke on dev (6 groups): all passed except 3 local-setup or check faults (no Google or revalidate key in `.env.dev`; "actually styled" cannot
read a production build's CSS, live serves the same), and "a run that finds nothing new still sends an email" NEVER completed (the laptop
slept mid-run; code not touched here): rerun `SMOKE_ONLY="Search schedules"`. CI on `main` fails at `pnpm audit` (cross-spawn), since before this.

## Social Media Control (ADR 0119): built on `feat/social-agent` (DEV only, NOT committed, NOT pushed) — 2026-12-16
The user: a skill "Social Media Control", its own agent/chat, that asks which listing, photos or video, which platforms,
and when ("kal subah 7am"), then does it. Built: platform skill `social_media` (Communication, Starter plan), chat scope
`social` ("Social Media Control"), tools `social_post_options` (read: this person's accounts via listPostingAccounts,
a listing's photos by number) and `schedule_social_post` (ONE card; Approve = saveSocialDraft + publishSocialPost as the
person; media fixed at the card: listing JPEGs copied into `social-media`, uploads HEAD+sniffed), a paperclip in that chat
only (`[photo: key]`), Overview hands over via `open_chat`. TikTok stays on the composer. Prompt `chat-scope@v3`
(v1 file deleted, unused). Migration 0121 (proposed_action CHECK + `schedule_social_post`) applied to DEV.
Checks: typecheck core/ai/console/smoke/e2e; core unit (1 old Node 26 date failure, fails without these changes too);
ai unit (parity: the tool-list hash moved, open_chat's enum gained `social`); smoke "Social posting (ADR 0117)" green
incl. the new card (past-time guard broken on purpose → red → restored from a copy); e2e social-posting 3/3 (new: skill
→ chat → paperclip); listing-photo copy run against DEV storage (test file, deleted); console `next build` exit 0.
Seen, not ours: smoke "AE" CHECK-vs-code differs before this change too (DB also has propose_ai_brief, save_buyer_brief,
tag_contact; PROPOSED_ACTION_TOOLS does not). Production go: backup → 0121 → merge + push (prompt cache re-warms once).

## Separate accounts (ADR 0118): LIVE on `main` 72743cb (2026-12-15 17:4x UTC, the user's go)
**Production:** git tag `backup/main-before-social-split` (6007b11) → DB backup `prod-20261215T173500Z.dump.enc` (155 tables)
→ 0120 dry run (rolled back) → applied (column, 2 partial unique indexes valid, 4 constraints valid, providers +instagram
+linkedin_org, RLS on, 0 invalid indexes) → fast-forward push → 4 Vercel deploys of 72743cb Ready → minute tick 200,
`socialPublish` clean → smoke groups green on 72743cb. Vercel: no META_*/INSTAGRAM_*/LINKEDIN_*/TIKTOK_* on any project
(only INTEGRATION_TOKEN_KEY): every social card says it cannot be connected here yet until the apps exist.
The user (2026-12-15): agents and agencies each their own accounts; Facebook and Instagram apart; LinkedIn for the agency.
Built: Facebook Pages (`meta_pages`) a person's OR the agency's, Pages chosen on Social posts (`social_page.owner_user_id`;
a person's own Page = posting only, never the inbox); Instagram its own login (`instagram`, graph.instagram.com, no Page,
`INSTAGRAM_APP_ID/SECRET`), the agency's chosen on Social inbox for messages; LinkedIn Company Page (`linkedin_org`, a
SECOND LinkedIn app `LINKEDIN_ORG_CLIENT_ID/SECRET`, Community Management API). Checks: typecheck, lint, unit core (2
old Node 26 failures only) / db / web, smoke "Social inbox", "Social posting", "Integrations" green on DEV, two guards
broken on purpose → red, e2e social-posting + social-inbox green (stub, port 3021), `next build` console + web exit 0.
Next: the env pairs (console projects AND web) when each app exists — `docs/SOCIAL_REVIEW_CHECKLIST.md`.

## Social posting (ADR 0117): LIVE on `main` 6007b11 (2026-12-15, the user's go), with ADR 0113–0116's code
**Production:** backup `prod-20261215T132625Z.dump.enc` (153 tables) → migration 0119 dry run → applied (RLS on, CHECKs valid,
no invalid index, no anon grants) → bucket `social-media` (private, **50 MB**: the project's global upload limit refused 200 MB;
raise it in Supabase → Storage → Settings, then the bucket) → push → 4 Vercel deploys Ready → minute tick 200 with
`socialPublish` running → `/privacy` `/terms` `/data-deletion` live on findoraaus.com.au; no idle-in-transaction.
Not on Vercel yet: `META_*` (no Meta app), `LINKEDIN_*`, `TIKTOK_*`: no account can connect until those apps exist.
`AGENCY_HOST_BASE` unset: ADR 0113 hosts stay off. **Rotate the production DB password** (it reached a transcript on
2026-12-15), then update DATABASE_URL/DIRECT_URL on the 4 Vercel projects and in the password manager.
Agent console's address is `realeastate-ai-agency.vercel.app` (project `realeastate-ai-agent`).
### What it is (branch `feat/social-posting`)
Facebook Pages + Instagram (ADR 0115's connection, two more scopes), a person's own LinkedIn, TikTok (person or agency).
Social posts in both consoles (`/social-posts`, `/my-social-posts`): composer, private `social-media` bucket uploads,
"Draft with AI" (figures from SQL only, `ai_listing_copy` skill), the assistant's `draft_social_post` card (a draft
only), previews, Publish now / Schedule by a PERSON only (a CHECK: no non-draft post without `approved_at`), a minute
tick worker (`socialPublish`: Instagram containers, LinkedIn/TikTok chunked uploads, status polling, retries), audit
log. TikTok forced private until `TIKTOK_AUDITED=1`. Dev mock: `INTEGRATIONS_STUB=1`. Web: `/data-deletion`, `/privacy`,
`/terms`, privacy + terms sections; Meta deletion callback on the console. Migration 0119 on DEV only.
- Checks: unit core 2803 (2 fail, base branch too: Node 26 dates) / ai 618 / auth / ui / db / web; typecheck; lint;
  `next build` console + web; smoke "Social posting (ADR 0117)", "Social inbox (ADR 0115)", "Integrations" green on DEV;
  e2e `social-posting.spec.ts` + `social-inbox.spec.ts` green (Chromium, DEV, stub); guards broken on purpose → red.
- NOT done: any real platform (needs the domain + each review: `docs/SOCIAL_REVIEW_CHECKLIST.md`), a live model run,
  production. Live-only `shortcut:`s: Facebook `file_url` video and `attached_media` albums, LinkedIn `sub` as the
  person URN and little-text escaping (TEST-PLAN SP2/SP3).

## Agency hosts + intent engine (ADR 0113–0116): branch `feat/agency-subdomains`, rebased on `6be0529`, NOT pushed
**2026-12-14, the user's go: prod backup `prod-20261214T073951Z.dump.enc` taken, slug check 0 rows, migrations 0115–0118
applied to PRODUCTION and verified (columns, tables with RLS, constraints validated, no invalid index).** The code is not
deployed yet: next are the Vercel/Cloudflare/Supabase settings, then the push. Prod's current code is unaffected (additive).
The client's plan, the user's decisions D1 (one host per agency, the path picks the surface), D2 (Cloudflare `*` +
Vercel API per agency), D3 (agents.*/agency.* send members home). Migrations 0115–0118 on DEV and, since 2026-12-14, PRODUCTION.
- **0113** `{slug}.findoraaus.com.au`: a door, never a key (agencyId still from the membership); reserved slugs; the
  `agency.host` job + health probe decide readiness; admin Logs tab; session cookie under COOKIE_DOMAIN from sign-in.
  Off until `AGENCY_HOST_BASE` is set.
- **0114** first-party intent: ad landings → `/search`, first touch, dwell/address/market/sold lookups, a signed-out
  enquiry ties its browser to the contact, Morning Brief interest lines. Shown only with `INTENT_SIGNALS_ENABLED=1`
  (off until the client's lawyer reads the new privacy-policy section).
- **0115** the agency's own Facebook Page + Instagram: OAuth, Page picker, signed webhook, AI word per message, tie a
  sender by contact email, Messages tab, brief line. Needs a Meta app + App Review (DEPLOY.md).
- **0116** ad audiences with consent: hashed Meta CAPI (10-minute cron) and a Google Customer Match file (export code,
  audited); property-data interface (CoreLogic/PriceFinder named, not wired).
- Checks (final tree): unit core 2763 / ai 612 / auth 53 / db 29 / web 7 / ui 4; typecheck; lint; next build web +
  console; smoke groups "Agency hosts", "First-party intent", "Social inbox", "Ad audiences" (all 4 green on DEV);
  e2e agency-hosts, first-party-intent, social-inbox, ad-audiences (Chromium, DEV); guards broken on purpose → red.
- NOT done: anything on production (see the go list in SESSION), a live Meta app, a live Vercel domain, Instagram's
  live payload (TEST-PLAN DL8), the lawyer's review.
## Account page + Suburb AI discoverability (2026-12-08): branch `feat/user-account-and-suburb`, NOT committed, no migration
The branch also carries the three skill-bug fixes below (all uncommitted).
- **Account:** only `/account` itself changed (the user rejected a side menu on every account page; all 27 sub-pages are
  back to `HEAD`). `/account` in the site's Tailwind tokens: identity + Log out, saved-search count, tiles grouped from
  `lib/account-nav.ts` (incl. Opportunities, as before), a settings-style Sign-in and security list. No new DB reads.
  `lib/account-nav.test.ts`: every /account tile has a page, every account page has a tile.
- **Automations (`/account/automations`), the user's ask after seeing /account:** same look as /account. Two counts at the top
  (saved searches, automations; from rows already read), each section with an icon head, dashed empty cards, pill buttons,
  notice-coloured "switched off" banners with an Open Skills link, and the New automation form as a two-column card.
  `alerts/alert-sections.tsx` restyled (only this page uses it); `alerts/alerts.module.css` deleted (unused). Seen on DEV at
  both widths, skill off and on; "Save automation" pressed through the real form and the row appeared. Revert = these 3 files
  + the CSS file, if the user does not like it.
- **Suburb AI:** searching one suburb shows "About {suburb}" (sale count, 12-month sales, Census people, link to the profile) at the
  top of the sidebar, plus an "About {suburb} →" button beside Save this search (a phone sees the sidebar only after the results).
  Same panel on `/sold`; every listing's neighbourhood card links to its suburb. (A "Where:" line per skill on the Skills page
  was built, then removed with the sub-page revert: the user wants the other pages untouched for now.)
- Checks: `pnpm test` green, web typecheck, web unit 14/14; screenshots (desktop + phone, signed-in DEV buyer) of `/account`, the
  account pages, `/search?suburb=Pakenham…`, `/account/automations` (reverted). NOT run: smoke, `next build`.
- **Suburb AI in the chat:** after `suburb_profile` finds a suburb, the guide's answer gets an "Open the {Suburb STATE} profile ↗"
  pill (same style as "View all N in search"). New `page_link` frame (chat-events.ts), `ToolOutcome.pageLink`; the CHAT ROUTE
  builds the href with `suburbPath` (the model never writes it). The tool result tells the model a button is shown and not to
  write a link. No prompt version change. Not stored with the thread (`shortcut:` in chat-view.tsx). Tests: tool + pipeline,
  both red with their line removed. NOT seen with a real model (costs a turn; the user can try it on the local server).
- **`/renovation`, one page in three numbered steps (the user rejected tabs: a first-time visitor would never find
  "quotes" in a third tab):** a step strip at the top (Describe · Plan and estimate · Compare quotes, each a link; one row
  of short words on a phone), then the form (sticky on desktop, below the site header), step 2 = estimated budget + the
  work + permits, step 3 = quotes, always visible. Anchors and the phone auto-scroll clear the sticky header. Bug fixed:
  "Add quote" threw on plain http (`crypto.randomUUID` exists only on HTTPS/localhost).
- **Renovation price ranges (ADR 0080 amended 2026-12-09, the user's decision):** `packages/core/src/renovation/estimates.ts`
  — 10 kinds of work, 19 finish options, each from ≥2 public Australian cost guides, supply + install, GST incl., national.
  Kitchen/bathroom/laundry per job; flooring/deck/insulation per m²; fencing per metre; lighting/heating-cooling/solar each.
  Structural work and the rows the guides disagreed on (budget kitchen, painting, plastering, guttering) say "ask a builder".
  The buyer picks the finish and types the size; core sums in cents (low down, high up) + 15–20% for surprises. "An estimate,
  not a quote" box, sources and date on every row, "Next: compare builders' quotes ↓". No figure past 548 days. Behind
  `RENOVATION_ESTIMATES=on` (in `.env.example`), **OFF in production until every source page is opened and its figure
  confirmed** (`shortcut:` in the file). Tests: 7 in estimates.test.ts; a one-source row, no expiry and no size check each
  went red. Screenshots with `/api/renovation` MOCKED (no model call); total checked by hand ($48,070 – $101,280).
- **Local server note:** `.env.dev` has no `ANTHROPIC_API_KEY`, so the local app had no AI ("The AI is not available right
  now"). Restarted with ONLY that key taken from `.env.local` (dev DB unchanged) on the user's go.
- **Not done (needs the user):** renovation ranges: open each source page and confirm before `RENOVATION_ESTIMATES=on` in production; not in the guide's chat yet; Immersive (test
  floorplans on dev, agent hint in console).

## User-side skill bugs (2026-12-08): LIVE on `main` 6be0529, 2026-12-10, no migration
- **Immersive:** the floorplan reader returns `{ refused: true }` on a refusal or cut-off (was a throw: paid, retried every 5 min);
  a failed call counts `attempts` in `media.ai_tags`, retried an hour apart, stops at 3; never-tried plans go first; the batch
  checks `aiBudgetAllows`. Unit + new smoke check, both broken on purpose (red), restored.
- **Web caches:** `apps/web/lib/cached.ts`, 21 readers caught failures INSIDE `unstable_cache`, so a blip was stored for the TTL
  (`cachedPlace` a day, untagged; suburb, compare, comparables, similar homes, floorplans an hour). Now `uncached(run, fallback)`
  catches outside; same fallbacks. `lib/cached.test.ts` red on the old file.
- **Suburb AI:** `isKnownSuburb` in core, used by the layout's 404, `?vs=` (typo → "No suburb called…") and `researchData`
  (an unknown name → not found, no model call). Test red without it.
- Left on purpose: Visual Search's embed batch has the same stall (`shortcut:` in `visual-search/look.ts`), fix before
  `VISUAL_EMBED_ENABLED=on`. Development's advice words are checked only by smoke, not on live replies (the user's choice).
- Checks: `pnpm test` all green (core 2696, ai 481, …); web + core typecheck. Smoke group "Nearby AI" (holds the C9 checks) 26/26
  on DEV via `.env.dev`. NOT run: whole smoke, `next build`, a browser.
- **The user must know:** this folder's `.env.local` points at PRODUCTION (`xjklp…`), not dev as "Databases" below says. Smoke's
  guard refused; runs here used `DOTENV_CONFIG_PATH=../../.env.dev npx tsx --require dotenv/config src/index.ts`. Not changed.
  DEV has no SA zones loaded (`planning_zone` empty).

## Buyer notifications, signed-in browser run, ADM privacy draft (2026-12-08): branch `feat/buyer-notifications`, NOT pushed
- `/account/meetings` (header "Notifications"): "Recently sent alerts" (Automations' own `listRunsForUser`, 5 sent, the
  "Written by the property guide" label on a model summary), "N unread" on Latest emails and "New" on each unread thread
  (`listCustomerThreads`' existing window count). No table, no migration; the page's reads go 2 → 3, in one `Promise.all`.
- Privacy policy: new "Automated decisions" section (APP 1.7–1.9, in force 10 Dec 2026), written from the code: 5 free
  guide questions, AI/rate limits, which homes are shown and in what order, alerts/automations, hot/warm/quiet and
  "What to do next" (ADR 0083 §8), "AI understands enquiries" (ADR 0078). Marked in the code
  `TODO: Lawyer Review Required before Production`; ADR 0083's open item (agencies see signed-in viewers by name) is
  flagged there for the lawyer, not written into the policy.
- Found by the browser run and fixed:
  1. **Guide lead-in came back** ("Now I'll search for…", v23, Haiku 4.5): the prompt alone is not reliable. Now
     `packages/ai/src/pipelines/lead-in.ts` holds each round's first ≤200 characters; a round ending in a tool call
     with only that drops it (stream and saved answer). Both loops (adapter + legacy). Parity snapshots: only the
     "Let me look." frame and its separator gone; requests unchanged.
  2. `/api/activity` 503s on every signed-in page: the shell is in each page AND its loading.tsx, so one view sent 2–3
     presence pings at once and the ADR 0098 gate (2) shed them. `PresencePing` now sends at most one per tab per 50 s.
  3. The chat rail said "No conversations yet" beside the conversation just started; it now lists it, current, until
     a reload brings the stored title.
- Checks: AI 615 (+4 lead-in, +2 pipeline), web 7, typecheck web/ai/e2e, web lint (one old `<img>` warning), web
  `next build` exit 0; lead-in guard broken on purpose → 2 red, restored.
- New e2e `packages/e2e/tests/signed-in-buyer.spec.ts` on DEV against `next start` (lvh.me:3011, Chromium): sign-in on the web
  login, the 5 header links, 12 account pages, Notifications with seeded alert + unread email, no console error or 5xx;
  the live guide step only with `E2E_LIVE_AI=1`. Final run 5/5 green. Live spend (the user's go): 3 chats, US$0.039.
- Not fixed, environment only: the Maps key refuses `lvh.me` (RefererNotAllowedMapError); production listing page checked,
  map loads with no error. The spec ignores that one message.

## Guide lead-in + per-user AI cost (2026-12-08): branch `fix/guide-lead-in-and-user-cost`, one commit, pushed to `main` on the user's go (2026-12-08)
- Prompt **v23** (v22 kept): call a tool first, say nothing before it; every round streams, so "I'll search…" stayed in
  the answer (seen live in DH6). `property-chat@v23`; parity snapshots: only the prompt hash and version changed.
- `/api/chat` now writes the signed-in user on its `ai_run` rows. The per-person skills cap
  (`AI_DAILY_BUDGET_USD_PER_USER`) skips `property-chat` as it skips `assistant`, so chatting cannot spend a buyer's
  alert-summary cap (no change to who is limited). Admin → a user: "AI cost (30 days)", in `getSiteUser`'s first
  statement (still 8, on `ai_run_user_created_idx`).
- Checks: AI 609, core 2715, typecheck ai/core/web/console, console + web lint, `next build` web and console (exit 0);
  3 guards broken on purpose, each red, then restored.
- Live on DEV (the user's go, up to $0.10; spent $0.045, Haiku 4.5): 3 guide answers on v23 read (Bondi, Manly, Coogee),
  none with an "I'll search…/Let me…" line; a signed-in turn's 3 `ai_run` rows all carry the user and
  v23; the admin user page shows "AI cost (30 days) US$0.01". One-off spec, not committed.
- Smoke on DEV (`SMOKE_ONLY="Skills,Platform admin,Visitor history (ADR 0112),Chat history"`, ~6 min): 18 passed,
  20 skipped (live AI, opt-in), 1 failed: "Assistant skills (ADR 0041) › skills by the assistant…" with "This card is
  not part of this chat" — **fails the same on unchanged `main` 1d4f5a3**, so it predates this branch; not fixed here.
  Chat history's 3 GETs went to the production web URL (`NEXT_PUBLIC_WEB_URL`), signed out, no writes.

## Provider adapter, Phase 3–5 (2026-12-07): branch `refactor/llm-adapter`, 15 commits (5cd309c..1d4f5a3), merged to main and pushed (1d4f5a3)
Every model call in packages/ai now goes through `packages/ai/src/llm.ts` (`createLlm` → `complete` / `stream` / `parse`, routed by
`model.provider`; Anthropic only). Phase 0–2 (client.ts, usageOf, ModelChoice.provider, unpriced warning) is on `main` already.
- Neutral: messages and parts (text, image, PDF, tool call, tool result), system blocks with `cache`, tools as `ToolDefinition`
  (`inputSchema`), effort, thinking, toolChoice, cacheConversation, serverFallback; stream events text_delta / tool_use / usage / stop.
- Not lowest-common-denominator: Anthropic-only knobs are `providerOptions.anthropic` (beta endpoint, thinkingBinding, emptyBetas);
  every decoded block keeps its original under `native` and is sent back untouched (thinking + signature, caller, citations: null).
- Proof: `packages/ai/src/parity/` records every SDK call (params + options) for all 20 pipelines (22 entry points) under three model profiles,
  recorded BEFORE each group moved; no snapshot changed after any move. Agent loops: every round, frame, ai_run row, stored message.
- Switch-back: `LLM_AGENT_LOOP=legacy` runs property-chat and the assistant on their old loops (kept word for word, `shortcut:`
  markers); parity requires both loops to give identical output. Delete after one release in production.
- Verified: typecheck 11/11; AI unit 502 → 608, all green. Smoke not run (no DATABASE_URL, and no paid calls).
- Still Anthropic-shaped, on purpose: the assistant's stored `api_messages` (decoded/encoded at the edge). A second provider needs
  its own section in llm.ts and a decision on those stored conversations.

## AI cost (2026-12-04): on `main` and pushed on the user's go; `ANTHROPIC_CHAT_MODEL=claude-haiku-5-5` on `realestate-ai-users` Production
One commit, put on top of `origin/main` (local `main` was 158 behind). Only this section is new.
- **Step 1, done:** the console assistant (agents.* and agency.*, one pipeline) now puts a cache breakpoint on its last system
  block, so a new chat reads tools + system from the cache instead of paying full input. Prompt text unchanged, no version bump.
- **Step 2, done:** `claude-haiku-5-5` priced ($0.10 / $0.50, cache 1.25x / 0.1x, from the pricing page 2026-12-04; over 100K tokens is
  5x and under-counted, `shortcut:` comment) and given effort, adaptive thinking and the system role. No default changed: nothing
  runs on it until `ANTHROPIC_CHAT_MODEL=claude-haiku-5-5` is set. Alert emails read `ANTHROPIC_ALERT_MODEL`, untouched.
- Checks: AI unit 465/465, typecheck. Four guards broken on purpose, each red, then restored. Not run: smoke, any live model.
- **Step 3, run 2026-12-04 on the user's go (dev database, local server on 3011, nothing deployed):** Buyer Guide on Haiku 5.5.
  Smoke `AI property chat` 12/12 guide checks green at both efforts, plus 9 fixed questions each (incl. Roman Urdu). 18 turns per arm:
  | effort | output tok/turn (median) | cost/turn | model time/turn | cache share of input |
  | medium | 690 (680) | $0.00102 | 5.7 s | 94.7% |
  | low    | 538 (416) | $0.00081 | 4.0 s | 96.3% |
  Quality: same on every question; no figure outside the tools, no other site named. `low` once gave a soft verdict ("could suit a
  family"); `medium` declined one. Both write some prices without commas ($563000). Haiku 4.5 baseline NOT run (no past turns on dev).
  The user chose `low`: now the guide's code default (`CHAT_EFFORT`), sent only to a model that takes effort, so nothing changes
  until `ANTHROPIC_CHAT_MODEL=claude-haiku-5-5` is set on the users' Vercel project (`DEFAULT_CHAT_MODEL` stays Haiku 4.5 for alerts).
  Unplanned spend: the group's first run also ran the console assistant's live evals (Sonnet 5.5, ~$1–1.5 est., rows rolled back).
  Those 14 dashboard phrases missed 4 there; not compared with `main`.
- **Next:** after the deploy, check
  `ai_run`: console `assistant` rows with cache reads on a chat's first call; `property-chat` rows on `claude-haiku-5-5` with a cost.

## Milestone
`main` = `e9745e0`: everything through ADR 0090 (hybrid Twilio) and ADR 0091 part A (control centre), live since 2026-11-16.
V1 production-readiness: about 12% (PLATFORM-PLAN 14). Steps 0–2 nearly done; step 3 (backups) next.
Branches waiting for a PR and merge: `chore/dev-db-and-prod-guard` (production guard + 0001 extensions fix), `docs/platform-plan` (this).

## Visitor history (ADR 0112) + ADR 0111 — on `main` 2026-12-07 (the user's go); migrations 0113 + 0114 on production (the user ran them, count 115)
- The client (through the user): remember signed-out visitors by cookie, keep their chats and searches, join them on sign-up,
  and show the admin unique visitors and conversions. "Do it, we will check it later with them" (their lawyer).
- Migration **0114** (`chat_thread.visitor_id`, `user_id` nullable on `chat_thread` and `chat_message`): **applied on DEV**
  2026-12-05; not on production. Needs 0113 first (same order as the branches).
- Built: signed-out guide chats saved and listed on that browser; searches keep filters; claim on sign-in/up and through the
  emailed link (`authCallback({ onSignedIn })`); sign-out deletes `lah_vid`; account deletion deletes its visitors; the ping
  marks known visitors online; admin home "Visitors" card (total, online, became users); visitor page chats, guide searches,
  filters; cookie notice under the header; privacy policy section "If you are not signed in".
- Checked: core 2712 / auth 43 / AI 477 / web 7, typecheck (core, auth, web, console, smoke, e2e), lint, web + console builds;
  smoke group "Visitor history (ADR 0112)" green on dev; e2e `visitor-history.spec.ts` and `admin-visitors.spec.ts` green on
  dev servers 3011/3012; 6 guards broken (DB check) + 1 (smoke) + 2 (e2e), each red, then restored. No model called.
- Pushed: `feat/admin-visitors` (e2fbf16), `feat/visitor-history` (b968a0b). The user ran backup + 0113 + 0114 on production
  (count 115, 2026-12-07); then `merge/visitor-history` (with main's provider-seam commits merged in) pushed to `main`. Retention 13 months (user, 2026-12-05).
- NOT done: legal review of the policy text (later, at the real launch, the user said); a real model
  turn signed out (the save path is the same `persistTurn`; stored in SQL in the tests instead).

## The site opens on the guide (ADR 0110) — on `main` 2026-12-03 (the user's go), no migration
- `/` is the guide chat (same page as `/chat`, now in the middleware matcher); the portal home moved to `/home`, still static.
- Header: Homes, Automations, Skills, Saved, Notifications (= `/account/meetings`; no inbox of its own yet), Ask the guide, Account (always shown).
  Buy/Rent/Sold/New homes/Find agents are a row on `/home`. Phone: guide + Account beside the name, links scroll sideways.
- My alerts merged into Automations (same day): saved-search alerts with Pause/Edit/Delete, Recently sent, then the rules and their log. `/alerts` redirects; sign-in lands on Automations.
  Signed in as a DEV buyer: sign-in, `/alerts` redirect, all four sections render. The DEV database has no saved-search alerts, so a filled row was not seen.
- Checked: web typecheck + build, web unit tests, the built site at 3 widths (screenshots), session marker on `/` and none on `/home`.
  NOT run: `pnpm smoke` (its `/`→`/home` checks are typechecked only, not broken on purpose), signed-in browser run, a chat sent from `/`.

## Admin: visitors, five free guide questions, phone, credits, failed work, access log (ADR 0111) — in the same merge as ADR 0112 above
- Migration **0113** (`site_visitor` incl. `user_id`, `site_activity.visitor_id`, `platform_view_log_created_idx`): **applied
  on DEV** 2026-12-03; not on production. Public `/chat` signed out: 5 questions, then 403
  `sign_up_required` with Sign up / Sign in; a password sign-in or sign-up claims the browser's anonymous activity.
- Admin: Users → Not signed in (+ "signed in as"); Agencies show Phone and Plan; an agency shows AI cost (30 days), credits
  left, and Controls → AI credits (admin grant, reason, recorded); Failed work (dead jobs + workflow events, Replay);
  Access log (every admin page view); Agents indented under Agencies. Privacy policy updated (for the owner to review).
- Browser: `packages/e2e/tests/admin-visitors.spec.ts` (Chromium, DEV) passes — DH1–DH5 and DH8–DH12 (no model called:
  the questions are spent in SQL and the web server had an invalid AI key). **DH6 and DH7 PASS** (2026-12-08, the user's go, DEV,
  Chromium, `main` 1d4f5a3, a one-off spec not committed): DH7 two windows → one IP hash, "2 visitors", the link lists just them;
  DH6 sixth question 403, then signed in the guide answered (live Haiku 4.5, 3 calls, US$0.022). NOT run: smoke. Shortcuts: a cookie-less client is a new visitor each time (`apps/web/lib/visitor.ts`);
  the emailed sign-in link does not claim the browser (`apps/web/app/(auth)/actions.ts`).

## Nearby AI and the homes on screen (ADR 0109) — on `main` 2026-12-03 (the user's go), no migration
- The public guide remembers the homes in its results panel: the browser sends their ids (`onScreen`), the server reads
  their addresses from public listings into a `<homes_on_screen>` block. Before, "this house" on a later turn had no id.
- `nearby_places` (Google Places API (New), straight-line distances from core, at most 10 Google requests a turn),
  **off until `NEARBY_PLACES_ENABLED=1`**: off, no tool, no prompt text, no Skills card. Prompt `property-chat@v22`
  (`@v22+nearby` when on): never name Google Maps or another site. v21 ("never send") was live first and Haiku
  still wrote "Google Maps or Street View would show you" (the user's screenshot, flag off).
- Checked: typecheck, lint, `pnpm test` (core 2695, AI 476), web `next build`, break-tests red.
  NOT run: smoke "Nearby AI (ADR 0109)" (typechecked only), TEST-PLAN DG1–DG8, a live model, a real Google call.
- To switch it on (the user): Places API (New) on the server key, a daily quota on it, then the flag on Vercel users.

## Email code, complete backup, offline viewer (ADR 0108) — LIVE: merge `8755f4f` on `main`, 2026-11-29
On the user's go: backup `prod-20261128T220012Z.dump.enc` (146 tables; decrypted: 6 agencies), migration **0112 `export_code` on
production** (113 applied; read-only check: 8 columns, `export_code_user_idx`, 2 FKs, RLS on, 0 rows, no anon/authenticated grant,
6 agencies). Merge by `commit-tree` (parents `ebc642e` + the branch), pushed. Vercel: admin, agent, agencyy, users Ready (22:14 UTC);
the other five fail on every commit, as before. Live: login 200; `/settings/data`, `/my-data`, `/api/exports/viewer`,
`/api/exports/contacts` signed out → sign-in.
- An emailed 6-digit code (hash only, 10 min, 5 tries, 3 per 15 min, 10 a day) opens 15 minutes of exports, quick CSV and full
  backup alike, for every member. A quick CSV link without one lands on the data page and resumes after the code.
- The backup: 25 CSVs (11 new: buyer needs, customer properties, price history, deal conditions/history, attendees, campaigns and
  recipients, templates, team messages, opt-outs, audit log), cut at the request's moment, in one folder
  `LocalAgentHub-backup-<agency>-<date>/` with README, manifest.json and viewer.html; photos/documents parts unpack into it.
- `viewer.html`: one file, CSP `default-src 'none'`, opens the zip(s) or the extracted folder offline, read-only.
- Checked: core 2687 / db 23 / auth 43 unit tests, typecheck (core, console, smoke, e2e), lint, smoke "Data export (ADR 0104)" on dev
  (29 steps, real SQL), e2e DA1–DA3/DA9–DA21 and DF1–DF8 (Chromium + WebKit) on dev, console + web builds, break-tests red.
  DA4 fails on dev on Google's geocoder for the seeded address (the import's check, not touched here). See SESSION.
- Open: a real agency's backup size and the viewer on a large one in Safari/Firefox by hand; privacy policy must mention export.

## Round-robin, tags, Nurture, booking link (ADR 0107) — LIVE: merge `1b77538` on `main`, 2026-11-28
On the user's go: backup `prod-20261128T113334Z.dump.enc` (146 tables; 6 agencies, 0110's index present), migration **0111 on
production** (112 applied; read-only check: nurture before closed, the three columns, the tool CHECK valid with `tag_contact`),
merge (parents `12dd933` + the branch), pushed. Vercel: admin, agent, agencyy, users Ready (11:46 UTC); the other five (`*-console*`, `realestate-ai-web`) fail on every commit, as before. Live login pages answer 200.
Migration **0111**: `lead_status` nurture, `contact.tags`, `user.booking_url`, `workflow.turn`, `tag_contact` in the tool
CHECK. Workflow steps `assign_in_turn` (lead + contact, in turn), `message_assigned_agent`, `tag_contact`; tags by hand, filter,
export; `{{booking_link}}` (contact's agent's link, else sender's, else skipped); prompt `assistant@v33`. With it the user's
12-step new-lead prompt is ONE workflow. Checked: typecheck, lint, `pnpm test` (core 2657, AI 466), both builds, smoke ADR 0107
group 3/3, break-tests red, TEST-PLAN DE1/3/4/5/6/7 in the browser on dev with the live model. The first live check still to do: a real agency with Twilio, email → wait → text, and a reply.

## Workflows: stop on reply, run from the AI Assistant, 12 steps, Stop, run panel (ADR 0103, 0105, 0106) — LIVE: merge `e55284a` on `main`, 2026-11-28
On the user's go: production backup `prod-20261128T092303Z.dump.enc` (146 tables; checked: 6 agencies, export_job present, no new
index), migration **0110 `workflow_run_task_id_idx` on production** (111 applied; read-only check: index valid), merge (no-ff,
two parents `cd0563e` + the branch), pushed. Vercel: admin, agent, agencyy, users Ready (09:37 UTC); the other five (`*-console*`, `realestate-ai-web`) fail on every commit, as before. Live login pages answer 200; `/api/automations` signed out redirects to sign-in.
- ADR 0103: a run's later steps stop when the person emails or texts back after it began (default on; `stop_on_reply: false` to carry on).
- ADR 0105: Overview's AI Assistant holds `create_workflow` / `change_workflow` (email + text steps in one); each step's switch is asked.
- ADR 0106: up to 12 steps; Stop per run in the panel and "stop" from the chat (pause + end runs in flight); the run panel names who a
  run is for and each step's time; 7 fixes from the 2026-11-28 browser run (ADR 0106 part 3).
- Checked before merge: typecheck, lint, `pnpm test` (core 2641, AI 466), console + web `next build`, smoke "Workflows: stop on reply"
  4/4 and "Workflows: stop a run" 4/4 on dev, TEST-PLAN DB1–4 / DC1–7 / DD1–10 in Playwright on dev with the live model (all pass).
- **NOT tested anywhere:** a real SMS from a workflow (no TEST agency has Twilio), a real email (test contacts not on the dev
  allowlist), a real reply through Resend's inbound webhook (the reply was inserted on dev). First live check: one agency with
  Twilio, a workflow email → wait → text, and a reply.
- Still on hold (the user): tags, a Nurture stage, round-robin; not built: a notice/task for the agent a run assigned, a per-agent booking link.
- Dev: nothing ticks workflows on dev; the trial AI pool is $1/day across all trial agencies (hit during the run). Harbour (TEST)
  keeps the run's data: templates Welcome/Hi, contacts Sara Khan + Ali Raza, 3 workflows (paused).

## Agency data export (ADR 0104) — LIVE: merge `569792b` on `main`, 2026-11-27
On the user's go: production backup `prod-20261127T104903Z.dump.enc` (145 tables, checked: no export_job, 6 agencies), migration
**0109 `export_job` on production** (110 applied; read-only check: 14 columns, 3 indexes, RLS on, no policy), merge `--no-ff`, pushed.
Vercel: admin, agent, agencyy, users Ready; the other five projects (`*-console*`, `realestate-ai-web`) fail on every commit, as before.
Live: `/settings/data`, `/my-data` and `/api/exports/*` all ask for sign-in when signed out.
- Quick CSV on Customers (+ notes), Listings, Leads, Calendar, Pipeline; full export ("Download your data") built by the minute tick's
  new `bulk` lane into `exports/` in the documents bucket, bell + email, 60 s signed links for the asker, deleted after 24 h.
- Checked before merge: `pnpm test` (core 2606, AI 466), typecheck, lint, console and web builds; smoke on dev; TEST-PLAN DA1–DA18
  in a browser on dev (8/8, real Storage, Resend `delivered`). NOT done live: an export on production (no real agency asked yet).
- The workflow branch's clashing 0109 was renamed 0110 before it merged (above).
- Later (the user): the privacy policy must mention export; a large agency's timing is not measured.

## Import: exact address (ADR 0029 amendment) — LIVE: merge `3e2b132` on `main`, all 4 Vercel builds Ready, 2026-11-27
Google's nearest guess for an unknown address ("14 Henry St" → "214 Henry St") is no longer kept: the CSV dry run marks the row
✗ with what Google found; the listing form's server geocode and the backfill leave it unpinned. No migration.
Checked on the merge: typecheck, lint, `pnpm test` (core 2583, AI 466), both `next build`s, smoke "Listing import" 7/7 on dev;
break-tests red (on the branch). **Not done, on purpose (the user: a separate task):** production listings pinned before this
fix keep their pins; nothing was backfilled or rewritten. Only new imports and saves are checked. The export merge `569792b` above contains this merge.

## Listing import: photos from a folder (ADR 0102) — LIVE: merge `8c8a17b` on `main`, all 4 Vercel builds Ready, 2026-11-25
CSV + a dropped folder of photos, matched by the address in a folder name at any depth (or the listing id); the browser
shrinks and uploads straight to Storage; every listing says what photos it got (links or folder). No migration.
Checked: `pnpm test`, typecheck, lint, smoke group (2/2, dev), break-tests, Playwright on the local console against dev
(Chromium + WebKit: Y18/19/21/22/23/24 pass). NOT run: Firefox, Edge, a real folder drag, Y25 timing (do it live).
Found and fixed since: the dry run took Google's nearest match for an address it could not place exactly (section above).

## Home page search like realestate.com.au (ADR 0099) — LIVE: `main` = `1d3ad71` (ADR 0099 merge `ba6ba16`, then the no-lag fix `501eb4b` + `1d3ad71`), 2026-11-25
On the user's go: production backup `prod-20261125T065102Z.dump.enc` (145 tables), migration 0108 on production (109 applied,
the column checked read-only), merge `--no-ff`, pushed; Vercel built all 4 projects. Mock `docs/mocks/home-search.html` (approved 2026-11-24; Build tab option A).
- Built: tabs Buy / Rent / Build / Sold / Address / Agents; several suburbs as chips (`loc=Suburb|STATE|pc`, up to 10) with a
  Distance around each, on `/search`, `/sold`, saved searches and alerts; "within 10 km of X" read without the AI; Filters panel;
  recent searches in the browser; AI toggle; the same box above `/search` and `/sold` results; `/address` pin-point (property
  page only where the public once saw a listing); `/agents` (counts only); "New home / off the plan" tick on the listing form
  (`listing.is_new_build`, migration **0108, on dev and production**); header Buy, Rent, Sold, New homes, Find agents.
- Checked: typecheck, lint, `pnpm test` (core 2518, AI 462), both builds, break-tests, new SQL on dev (read-only), headless Chrome
  on dev (TEST-PLAN CZ mostly). NOT run: smoke; a sold page with real sale rows (dev's sold listings have no price/date);
  the drafts-only address case against real data (unit test only).
- Still open: agents tick "New home" on real listings before the Build tab shows anything on production (0 of 43 today).
- **Sold tab Filters (brief `docs/briefs/rea-home-search-parity.md`) — LIVE: merge `d61dd3c`, all 4 Vercel builds Ready,
  checked on findoraaus.com.au.** Type (several), beds, baths, cars and a recorded sold-price range on the Sold tab and above `/sold`; kept by
  the pager, sort, "Homes for sale" (not the price) and a Clear link; the sales cache key is now the whole query. Checked:
  `pnpm test`, break-tests, full `pnpm --filter @repo/web build`, headless Chromium on dev (15/15), smoke (below).
  First-suggestion latency parked: measured, the server adds nothing a cache could remove (see SESSION).

## Databases
- **Dev:** `realestate-dev`, ref `jhialeuioqqlwpzukdzo`, Sydney, Micro. Every `.env.local` on this laptop points here. Use the pooler
  URLs (`postgres.<ref>@aws-0-ap-southeast-2.pooler.supabase.com`, 6543 and 5432): the direct `db.<ref>` host is IPv6-only and fails
  with ENOTFOUND. 109 migrations (0000–0108), census loaded, buckets `media` (public), `documents`, `inspection-photos`, platform admin
  `admin@test.com`. **No agency yet**, so `pnpm db:seed` waits for a sign-up at `localhost:3001/get-started`.
- **Production:** ref `xjklpoyxcvnlhjlxasmv`. Its values live only in Vercel (Production) and the password manager. 112 migrations
  (0112 applied 2026-11-29, after a backup and a dev run). **PITR is off** (PLATFORM-PLAN decision 7).
- **Backups:** encrypted `pg_dump` with `/Users/saadiii/Job/secure_backups/backup.sh` (key kept apart, full decrypt check). Last:
  `prod-20261128T220012Z.dump.enc` (before 0112). The script reads `.env.local` (now DEV): export production's `DIRECT_URL` first. Run it before every production migration until the scheduled dump (0.4) exists.
- **The other laptop's `.env.local` still points at production.** Switch it to the dev values.
- Smoke on dev, 2026-11-17: Database & migrations, Database health, Credentials, Tenant isolation (`SMOKE_CHECK_TIMEOUT_S=900`),
  Platform admin, all green.

## Vercel
Preview and Development hold the dev Supabase values (5 keys) on all 4 projects; Production is unchanged (checked by hash). Other
preview values (`CRON_SECRET`, Retell keys) are still shared with production. Earlier: `AI_DAILY_BUDGET_USD=20` on all 4,
`REVALIDATE_SECRET` on Agent. `ASSISTANT_OVERVIEW_READ_ONLY` is no longer read; the local line can go.

## DNS (checked 2026-11-09 10:34 UTC; not rechecked since)
The registry delegates to `haley` and `garret`, and those two serve **no A records for the apex and NXDOMAIN for `www`, `agency`, `agents`, `admin`**. The SOA serial has not moved.
Authoritative servers do not wait for propagation, so waiting may not fix this: check the Cloudflare zone first. **Switch nothing until all five addresses load over HTTPS.**

## Final shape of the assistants (the user, 2026-11-10, on `main`)
The AI Assistant (Overview) does everyday work and no skill's; each skill has its own assistant (Email, SMS, Listing, Dashboard, Meetings, Team, AI Skills); Help only guides. The Daily work chat is gone: an old one opens as the AI Assistant. Clicking an automation opens its chat with a details panel on the right (or a drawer for someone else's): the run going now, what is left, its history.

## Overview is the AI Assistant (2026-11-10, on `main`)
Overview's chat looks things up and does everyday work (notes, leads, appointments, contacts, the team for owners and admins) on cards; a skill's job goes to that skill's assistant by a button. The read-only flag is gone: every new Overview chat is `general`, and so is every chat from before skills had chats. Recents names each chat's assistant. An automation one run of which would pass a daily limit is not made. **Watch CX40 on live:** old chats now run as the AI Assistant with fewer tools than they were made with.

## ADR 0089: skills and automations (merged, on `main`)
A skill is what the platform provides; an automation is what a person sets up with it. A repeating bulk email or text is approved once from its chat and runs on the minute tick (`recurring/`). Skills → Automations lists everything set up, whatever it is underneath; the top bar's Skills opens to each skill's automations and chats, and Automations shows only what is running or just ran. Bulk email, AI email drafts and Workflow emails are one Email card and chat; Bulk SMS and Workflow texts one SMS card and chat; their parts keep their own switches, and chats saved under the old names open as the combined one.
Checks: unit core 2207 / AI 458, typecheck, lint, both builds. NOT done: a browser run of TEST-PLAN CX56–CX68, a live model, the new SQL on a real database, a real text. **From this push the deployed cron runs every active automation at its time, with real sends.** `WorkflowsPage` (the old tab and its library) is unused and left in place.

## ADR 0088: three kinds of chat (merged, on `main`)
Overview (read-only behind the flag above, with a button into the right chat), eleven skill chats opened from Skills (each its own tools,
switch and face; enforced on the server, not by the prompt), and a floating Help window with no tools and no history. Also: two top-bar
panels, Skills (what is on, its switch and chat) and Automations (running with progress, failed, on, paused, with Stop, Pause and Off; TEST-PLAN CX50–CX55 not run, its SQL not yet run on a real database), `usageFor`, `ai_run.chat_scope` and cached tokens, the
assistant by chat on the admin's AI cost page, and Bulk SMS by chat.
Checks: unit core 2116 / AI 458, typecheck, lint, both builds; 100+ guards broken on purpose and red. The user tested in a browser:
Bulk email chat, the help window, the bolt panel, Skills. NOT done: smoke (typechecked only), a live-model run, TEST-PLAN CX1–CX49 in full.
**Watch CX40:** with the flag on, an old chat is replayed with tools it no longer has. Unverified on a live model.
Phase 8 (per-chat limits) is not built: the user is to give numbers, or keep today's caps.

## The user's decisions, 2026-11-06
Domain `findoraaus.com.au`. Brand LocalAgentHub. Public API and webhooks: version 2. REAXML: skip for launch, CSV. Sentry: yes. Visual Search: off until real photos.
Meaning-based search: off (`EMBEDDINGS_PROVIDER` unset). Zoning: VIC, NSW, SA. AI: $20 a day. Alpha's listings are test data.
For now, while testing (the user): the sender stays on the old domain and the test Resend account is not touched; test listings stay live; sign-up stays without email confirmation.
Revisit all three before real customers: the sender name and postal address are placeholders.

## Merged: ADR 0087 part 1, an agent's own Twilio
On `main` with ADR 0088. Part 2, the office line, is not built. TEST-PLAN CW1–CW11 not run (needs live Twilio credentials).

## Blocked
- DNS: the records above. Then the switch: `docs/DNS-CUTOVER.md` sections 5, 6 and 7, and the Supabase Site URL.
- Sentry: needs the user's Sentry project; the four variables are on neither Vercel nor `.env.local`.
- Twilio: Test Credentials cannot connect or test real traffic (SESSION). Real tests need live credentials with an approved AU bundle.
- The client: SMS rules, Control Centre 4.6/4.7, triggers 4.4, Microsoft Entra, brand colours, legal details, real listings.

## Next
0. **USER ORDER 2026-11-25 — agency data export.** Brief: `docs/briefs/agency-data-export.md`.
   Decisions locked: agents AND agency (owner/admin) can export (scoped); full export = all business data including message bodies; photos + documents as real files in the zip. Exclusions: tokens, AI internals, platform logs, consumer-only shortlists, ADR 0083 viewer identity until policy. Start with ADR, then phase 1 Customers + Listings quick CSV. Ask before merge/live.
1. Fix the two smoke checks that assume a small database (`paging walks the result set…`, `the page agrees with the database`).
   Search box layout fix LIVE: merge `10b4394` (layout shift 0.18 → 0 on findoraaus.com.au, 1280 and 390 px).
   Typed placeholder examples LIVE: merge `ddd517e`. Smart search LIVE: merge `65419ca`.
   Distance per suburb (ADR 0099 amended) LIVE: merge `a18b1de`, the user's case checked on findoraaus.com.au (13/13).
   **Branch `feat/saved-search-kw`: NOT merged, waiting for the user's go.** It carries keywords in saved searches and
   alerts, the fix for saving a one-suburb search with its own distance (broken on live since `a18b1de`), and the two
   smoke checks fixed.
   **Smart search (ADR 0101) — branch `feat/smart-search-rules`, NOT merged, waiting for the user's go.**
   - Rules read a sentence in the box. The model (Haiku, faked in every test) reads only the leftovers, checked against the
     user's words.
   - New: `POST /api/search/understand`, and `kw` on /search. No migration.
   - Live-tested on dev: 5 real sentences on Haiku (prompt v2), all right, about $0.001 each.
2. Merge `chore/dev-db-and-prod-guard`, then `docs/platform-plan`.
3. Step 3, backups: a scheduled encrypted off-site `pg_dump` with a missed-dump alert (0.4), then one restore into a scratch project.
4. Step 4, accounts and alarms (the boss): spend stops, Sentry, Upstash, 2FA; branch protection, gitleaks, Dependabot.
5. Dev: sign up an agency, then `pnpm db:seed`. The other laptop's `.env.local` to dev.
6. The user: set `ASSISTANT_OVERVIEW_READ_ONLY=1` on Vercel when ready; run TEST-PLAN CX, CX40 first.
7. Limits (the user's numbers, still open): today 50 emails per agent and 200 per agency a day. DNS cutover (`docs/DNS-CUTOVER.md`), Sentry project, real phone tests.

## Watch
- Once the guard is merged, a script against production needs `CONFIRM_PRODUCTION=xjklpoyxcvnlhjlxasmv` for that run.
- ADR 0083, before real customers: Listing activity names signed-in viewers to agencies, and the privacy policy does not say so yet. The user parked this for testing only.
- Stamp duty and permit rules: re-check every 1 July. SA zones: reload at most fortnightly (`pnpm --filter @repo/db db:zones`).
- Do not import `@sentry/nextjs` in browser code; use `lib/browser-monitoring.ts` (37 kB).
- Never run `/api/cron/minute` locally; test only on `phone-test-agency-20261030-dev`; alias emails only.
