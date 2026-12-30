# Session log (newest on top)

Entries before 2026-10-31 (late) are in `docs/archive/SESSION-to-2026-10-31.md`. Keep this file short: when it
passes ~10 entries, move the older ones to a new archive file.



## 2026-12-30 (night) — Claude Code (Mac) — Site plan from the state's land records, ADR 0149 — LIVE on main c65c116 (prod at 0137, 1163 outlines)
- The user showed Archistar and a realestate.com.au floorplan; explained rooms need the agent's floorplan; a demo site
  plan (Bella Vista, NSW cadastre + Microsoft outline) → "aesa hi bana do", outline now, NSW + VIC first.
- Built on `feat/site-plan` (worktree realestate_ai-site-plan, uncommitted): core `development/site-plan.ts`, migration
  0137 + `db:footprints`, ui `SitePlanMap`, web section + gallery tile on 3 pages. Found and fixed on the way: a
  terrace row's outline gave 162% coverage (now clipped to the lot); importing DetailSection cost /property/[id] 17 kB
  (frame drawn locally); outlines only around published properties (a draft could be hinted on the unlisted page).
- Google Static Maps is not enabled on the project (403), and Vicmap's aerial basemap is licensed, so Satellite is the
  Maps JS map the page already uses. The browser key refuses localhost:3015; :3000 works.



## 2026-12-30 (late) — Claude Code (Mac) — Site Ads, ADR 0147 — LIVE on `main`
- The user: the three ad slots on /search and /sold, set by the admin. Built table `site_ad` (migration 0135, DEV),
  core `site-ads` (read live / admin read / save under `platform:manage` + platform_action), admin page `/site-ads`
  with signed image upload, web `AdSlots` on both pages. e2e `site-ads.spec.ts` green on DEV; both builds clean.
- The user's go: prod backup, 0135 applied and verified read-only, rebased onto d690373 (only these docs conflicted), pushed.
- Found, not mine: core `claims.test` fails on origin/main (admin-shell chip "AU Region · OAIC Compliant").

## 2026-12-30 (night) — Claude Code (Mac) — unlisted address opens the property page, "Not defined" (`feat/unlisted-address`)
- The user: "address hamari database mai nahi … property detail screen same design … data ki jagah not define".
- New `(workspace)/property/unlisted/page.tsx`. First pushed in the old /property/[id] layout; the user, on prod: use the
  listing page's design. Now the /listing/[id] layout from the URL's address and pin, "Not defined" in facts, price,
  agency strip and card, highlights, about and features. The agency card has no buttons (nobody to contact or save). Address
  params moved to `apps/web/lib/address-params.ts` (route + page). ADR 0099 amended. Wording is "Not defined" as the
  user wrote it (Stitch pages use "No data yet"; one constant to change).
- Checks as in STATUS. e2e tests added, not run (the spec file seeds DEV).

## 2026-12-30 (evening) — Claude Code (Mac) — the whole e2e suite run; stale specs fixed; three app bugs (`fix/e2e-stale`)
- The user: run e2e properly, then fix the old failing tests. First full run on main f635273: 51 passed, 23 failed, 8
  skipped, 12 not run. None from the admin console (admin-visitors passed).
- App bugs found and fixed: (1) the listing page hid "Enquiry sent" after sending (the form only shows while it is the
  `:target`; the sent state was a new element) — the `#enquire` id is now on one wrapper both states share; (2) CRM
  `.mono` contact IDs at 4.48:1 contrast (→ #707070); (3) the console ticker's `aria-label` on a bare div (→ role=group).
- Stale specs (UI moved on, nobody updated them): Inbox/Team messages → Communication Centre, Homes → Browse, reserve
  price wording, the enquiry form behind #enquire, the sign-in popup, two Save buttons, the portal brand red, search ad
  slots instead of the panels, cards show the address not the headline, the skill chat welcome, sold = Make an offer.
- Specs that broke each other in a full run: two `-buyer` emails, auction-estimate's leftover auction date and draft,
  ai-agents' leftover waiting card, two agent appointments at day 3, an offer numbered #1. `networkidle` replaced by load
  + h1 on console pages (the 5 s /api/live poll) and the listing page (its ping timer).
- Last run (stopped at the user's word, the laptop was lagging, at test 91 of 94): 60 attempts passed; flaky on dev
  memory restarts but green on retry: ai-agents, flows publish, live-hub, offline-viewer webkit. Fixed after that run,
  not re-run: listing-looks (Make an offer), data-export DA4 (auction-estimate's draft). Not resolved: directory-pages
  (a review POST waited 62 s on a dev compile; retry 404'd the agent page) and past-sale (timeouts while two builds ran).
  Not reached: photo-resize … visitor-history (the last specs). web + console `next build` exit 0. Teardown run by hand.
- e2e env that works locally (in memory: browser-testing-from-a-worktree): console with INTEGRATIONS_STUB=1,
  NEXT_PUBLIC_AGENCY_URL/AGENT_URL + INTEGRATION_OAUTH_RETURN_BASE on lvh.me:3016, EMAIL_DEV_ALLOWLIST=@resend.dev.

## 2026-12-30 (later) — Claude Code (Mac) — Admin OS: the design exactly, "No data yet" for what is not held (`feat/admin-os-exact`)
- The user, after f67fb23 went live: the design was not to change for missing data; write "No data yet" instead. Every
  screen re-read against its mock text: restored labels (Search Impressions, Qualified Enquiries, AI … headings,
  Inspections Booked, Match Score, Deep Actions, Results, Phone Verification, Preferred Name/Language/Timezone, the 12
  preference rows, the five consent channels, the AI tab's inferred rows and Next Actions), bell, live sidebar items.
- Core: `preferenceProfile` replaces `statedPreferences`; directory consent levels and suburb search; tests updated.
- e2e admin-visitors + agency-hosts green after fixing three stale web steps; all 17 pages screenshot-checked.

## 2026-12-30 — Claude Code (Mac) — the admin console in the Stitch "Admin OS" design (`feat/admin-os`, local)
- The user asked for the whole admin side 100% as Stitch project 5211043836574993553. Downloaded the 13 screens to
  docs/mocks/admin-os (download_file prints inline: pulled from the session transcript to files; the two 2–4 MB screens
  are one inlined photo, replaced by a placeholder).
- ADR 0146; core admin-os reads + tests; new shell; /platform, /agencies, /users and 10 profile tabs; TEST-PLAN DU1–DU9.
- Found and kept: the agencies list's phone and owner (DH1), the old platform panels, Block/Unblock, guide chats.
- My mistakes: a seed script that failed half-way left two DEV accounts (found by name and removed); a nowrap brand
  overflowed the collapse button (fixed: "LocalAgentHub" + "Admin" in the sub-line).

## 2026-12-30 — Claude Code (Mac) — a new agency waits for a platform admin; its own host after approval (ADR 0148, `feat/agency-approval`, uncommitted)
- The user asked how agency subdomains work and how to switch AGENCY_HOST_BASE on (steps given: Cloudflare `*` CNAME
  DNS-only, Vercel env on web + 3 console projects, Supabase redirect, redeploy), then: approval first, the 19 existing
  agencies left as approved, and signing in at the public site should land a member on their own domain.
- Found: switching hosts on today would give every registration a host with no review; the admin plan form writes
  agency.status, so "pending" went into its own column; the platform email outbox (ADR 0052) already queues mail in a
  transaction, so no new mail path. The ADR 0113 smoke check assumed registration queues a host; updated.
- Migration 0136 on DEV; unit, smoke (2 groups), builds and break-tests green. A request to read the untracked
  test-accounts file was refused by the permission check, so no signed-in browser run: TEST-PLAN DV1–DV6 cover it.
- The user's go: committed, rebased onto origin/main 704adcb (Site Ads 0135; journal/snapshot regenerated as 0136),
  re-checked (tsc, unit, both builds), prod backup → 0136 applied and verified read-only (6 agencies, all approved) →
  pushed eeef7f0 → 4 deploys Ready, HTTP checks green.

## 2026-12-29 (late) — Claude Code (Mac) — CRM & Contacts back in the sidebar
- The user could not see CRM & Contacts. Main folder was on `feat/hybrid-twilio` (546 behind); its uncommitted edits are in
  `git stash` ("feat/hybrid-twilio uncommitted WIP…"); folder and local `main` fast-forwarded to origin/main.
- Cause on main: e9abc48 left `/customers` and `/my-contacts` in the hidden "People" group. Moved into the shown group.
  Checked: owner and agent logins on DEV, link shown and opens the page; help tests, console tsc, eslint, build clean.
  A stale `apps/console/.next-dev` (old routes) breaks `next build` locally; moved aside, not a code issue.

## 2026-12-29 — Claude Code (Mac) — Agency & Team live on production; side margins to the Stitch design
- On the user's go: prod backup, journal check (0132), INTEGRATION_TOKEN_KEY present on the 3 console projects, 0133 +
  0134 applied and verified read-only, pushed 52d5e0c..3338d63, 4 deploys Ready, team pages answer 307 to /login.
- The user: the side margin/padding was off. Cause: the team layout lacked `data-full-bleed`, so the shell's 24/32px
  padding wrapped the Stitch frame (tab bar inset 32px and 24px below the header, content at 56px, chip cut). Fixed as
  LIVE HUB/CRM do it; also the chip, lit-tab scroll, the chat reply's inbox margins, and three inline grid splits that
  blocked stacking (Team Chat at 390px was a sliver). Checked: 18 team pages × 1920/1440/1280/390 on a production build
  against DEV — tab bar meets sidebar and header, 24px (16px phone) margin, no sideways overflow, lit tab visible: 0 bad
  (the before-run failed these). Console tsc, eslint, prettier, build clean.

## 2026-12-28 (late) — Claude Code (Mac) — the whole Stitch Agency & Team design, and the owner-only HR vault (`feat/team-stitch`, local)
- The user saw only the invite popup in Stitch style on production and said the whole design was wanted. Asked two
  decisions: HR data → owner-only encrypted vault; roles → the six fixed roles with a matrix read from can().
- ADR 0144, 0145, plan; migrations 0133/0134 (DEV); core team-workspace (roster, member, tabs, job, tasks, targets,
  teams, settings, HR vault); console pages for all 24 screens; smoke group; TEST-PLAN DT1–DT15; budgets.
- Fixed on the way: a closure-export regression the vault's *_enc columns would have caused (excluded + files deleted
  with the agency); View file now a checked redirect route (a window opened after an await is a blocked popup).
- My mistakes: committed a test file with a quote error (amended before moving on); a weak smoke assertion that
  could not fail (rewritten); a prettier run that reformatted an old file (restored, only the change kept); a crawler
  error printed a DEV test owner's session cookie (all its sessions ended).
- Then (the user's go): Agency closure smoke 1/1; read-only may no longer edit listings/leads (can()); DEV test data
  cleaned; polish pass (Handover Records, Team on invite, chat card, a 404 listing link) and final checks green.

## 2026-12-28 — Claude Code (Mac) — buyer notifications into local main; invite v2 rebased; migration 0132 on DEV
- The user's go: `feat/buyer-notifications` fast-forwarded into local `main` (b3f581f, not pushed: prod migrations first).
  Its two smoke groups cut off on 12-27 re-ran green (22/0). `feat/invite-v2` rebased onto it (only the handoff docs
  conflicted), `0132_member_kind` generated (drizzle-kit, then the house form: lock_timeout, re-runnable) and applied on
  DEV with 0130/0131. Old tips kept: `backup/invite-v2-a06d741`, `backup/buyer-notifications-474ce2f`.

## 2026-12-28 — Claude Code (Mac) — buyer notifications rebased onto main; its migrations renumbered 0130/0131
- main took migration 0129 (listing workspace, ADR 0139) with a newer journal date than this branch's 0129/0130, so drizzle
  would have skipped ours on production. Rebased onto origin/main 40d2176 (the old merge's resolutions replayed with
  rerere), both migrations regenerated with drizzle-kit (fresh dates, snapshots chained), SQL unchanged. Old tip kept as
  `backup/buyer-notifications-474ce2f`. Nothing pushed, nothing applied anywhere.

## 2026-12-27 — Claude Code (Mac) — buyer notifications branch merged with main; full smoke; DEV stopped answering
- The user asked: smoke 100% green, then merge `feat/buyer-notifications` to main, asking once more before the push.
- The machine slept 19 days mid-run; scratchpad logs were lost. Merged origin/main (143 commits, 7 conflicts), re-built the
  e2e spec on main's sidebar/popup/bell, dropped the ping throttle main no longer needs (guard red with a doubled ping).
- Full smoke found 18 failures, mostly main's: two real DB gaps (migrations now 0130, 0131), the export catalog, a duplicate cadence
  formatter, missing loaders, and stale checks. All fixed; re-runs green until DEV stopped answering. Nothing pushed.

## 2026-12-27 — Claude Code (Mac) — Stitch "Agency & Team" audit; ADR 0140–0143 quick invite, agent or staff (`feat/invite-v2`, local)
- The user connected the client's Stitch project, asked for a read-only conflict audit, then a product verdict, then locked a
  plan: replace the 5-step wizard with a quick invite, Agent vs Staff kind, legal names kept apart, 72 h invites, no custom roles
  or data scope. Q1 (the user): staff hold admin, assistant or read_only.
- Found during the audit: tokenless invite claim by email (fixed, ADR 0142); permission toggles never enforced (ADR 0143); HR
  documents would be admin-wide and AI-readable in `document` (not built; any HR vault needs its own ADR).
- Built in a worktree, committed locally: ADRs, token claim, member kind + v2 beside v1, staff kept out of assignment, Edit with
  role/kind/commission, My profile, assistant v34, Stitch-styled popup/edit/invites/profile, wizard removed, TEST-PLAN DQ.
- Migration deferred: DEV already holds 0129/0130 from `feat/buyer-notifications`; generate ours after that merges.
- 2026-12-28: main took ADR 0139 and migration 0129 (listing workspace phase 2), so the ADRs became 0140–0143 and
  buyer-notifications' 0129/0130 now clash with main's 0129 by number and by date order (see STATUS).
- My mistakes, told to the user: printed 8 Stitch screens into the chat early on (CLAUDE.md rule); Edit first defaulted a
  switched-to-staff member to admin (caught in review, fixed, tested).
- NOT run: smoke, browser run, live model. Nothing pushed; production untouched; `feat/hybrid-twilio` untouched.

## 2026-12-26 (late) — Claude Code (Mac) — audit, then resilience batches 0-5 on a branch
- The user asked for a full audit (isolation, reactivity, races, glitches, branch gap) as a report first, then batches 0-5 with
  checks after each, a final e2e round, and a stop before Batch 6 and any merge.
- Built on `fix/ai-timeouts-and-isolation` (see STATUS). Repo guards caught three of my breaks (a whole error object logged, an
  unlisted low-priority route, counts in a poll); fixed honestly, the counts now come only when the stamp moved.
- My mistakes, told to the user: a conversion script matched the outer `<Suspense>` on two nested pages (typecheck caught it);
  one weak test passed while its guard was broken (split in two, now red); printed the DEV test-account password in a grep.
- Batch 6 (after the user's go, production, `BEGIN READ ONLY` checked = on, only DIRECT_URL taken from the env file):
  pg_stat_statements since 2026-10-09. By total time: 65% is the backup's `COPY planning_zone`, then the minute cron's
  deal-condition reminders (81k calls, 3.0 ms, advisor: index on deal_condition(due_on)), postgres.js type lookups on connect
  (148k, 0.8 ms), one-off migration/planning loads. By mean (>= 20 calls): pg_dump catalog reads, the planning load, then
  `update mail_message set status…` (691 calls, 47 ms mean, ONE 13 s max: a PK update with no trigger, so a lock wait or a
  slow instance moment), comparables 13-19 ms. No user-facing query is slow; nothing changed.
- NOT run: a live model, admin overview in a browser.

## 2026-12-26 — Claude Code (Mac) — ADR 0137/0138: sold history, offers to the selling agent, production migrated
- The user (screenshot of `/property`): the sold home's page should look like buy/rent, say when it last sold, list every sale
  with agency and agent, and take an offer that reaches only the last agency/agent. Then: "agent ko bhi lead aur email jaye".
- `/property` redirects through `addressDestination` (never bounces); timeline gains the lead agent (inline, one statement);
  the offer insert assigns `leadAgentIdSql`; `lead:read_offer` opens for the assignee; list/thread SQL filters match it.
- Found: STATUS said `.env.local` is production; both env files are DEV. Corrected.
- NOT run: smoke, a real email. Pushed to `main` on the user's go.
- Then the user: contacts too, and allow reassigning. visibility.ts counts an offer's assignee (SQL and can()'s facts);
  `maySeeKind` and the picker ask as if the offer were theirs. Smoke expectations updated (A1 sees P3).
- Then the user's whole concept (ADR 0138): past sales uploaded by agencies, one address sold many times. Gaps found and
  fixed: /sold showed every sale and kept relisted addresses; live ads drew history; an import refused a second sale of
  one address and could overwrite a live ad with an old sale; a past agent with no account became the uploader. The user
  chose to keep that agent's name (migration 0128, applied on DEV).
- Production: `backup.sh` would have dumped DEV (it reads the repo's `.env.local`); backed up with the production env file
  instead. A read-only check found 0126 and 0127 never applied on production though their code was live. 0128 by hand
  first, then on the user's go `db:migrate` with CONFIRM_PRODUCTION: journal 129 = repo. Memory saved.
- Pushed to `main` on the user's go: 726bdc6, f2af886, 1797322, 11b23a4, 0df1081. Live checked: /sold, the Sold look,
  a live ad without history. NOT run: smoke, a real email, a console file import, signed-in production pages.

## 2026-12-25 — Claude Code (Mac) — /sold drawn as /search
- The user: "sold wali UI same jesa buy ka", with a reference card (Sold pill, "Sold on 23 Dec 2026"). /sold now uses /search's
  layout and card; recentSales also returns photoKeys (inline array, still one statement). Search page untouched.
- Then the Save star on the sold card: addToShortlist accepts a recorded sale (it reads "Sold" in Property Hub). Smoke assertion
  added to the Shortlist (C4) check, not run.
- Checks: tsc (core/ai/web/console), unit (web 22, ai 646, core 2 failing already on main), `next build` exit 0, screenshots.

## 2026-12-25 — Claude Code (Mac) — yellow banner on /sold
- The user wanted the /sold card (from the home page's "Recently sold") to have the search card's yellow banner. Restyled /search to
  Stitch by mistake (62ea98d), reverted (b1ace0b). Now: `Banner` exported from result-row and used by SoldResultRow; `recentSales`
  selects agency colour, lead agent name and photo inline; the sale date moved beside the price.
- Checks: tsc (core/ai/web/console), core+ai+web unit (2 core failures are on main already: card-updates, due-diligence dates),
  `next build` exit 0, screenshots. NOT run: smoke, e2e, dark, phone.

## 2026-12-25 — Claude Code (Mac) — user-side UI fixes, Find Agent filters
- The user, from screenshots: old topbar on some pages, teal buttons, "My agents" listing agents when signed out. Teal was a Chrome
  extension (Incognito red). Moved the last old-shell pages into the sidebar shell, added the "Sign in" chip, reset portal buttons
  (border, font), and the account pages' green fallback to brand.
- From the Stitch Find Agent HTML: appraisal button size, sort label, lead-agent-only suburb figures, and Filters (language,
  specialty, rating). Review highlights skipped by the user. ADR 0123 amended.
- A scripted browser check using e2e fixtures was stopped by the user ("no tests"); its dev test user was deleted.
- NOT run: smoke, e2e, dark theme, phones, signed-in pages by eye.

## 2026-12-25 — Claude Code (Mac) — public pages to Stitch (sold, Explore, the tool pages)
- The user, from screenshots of /sold and the home's Explore tiles: "everything inside these still has the old design; the UI is
  Stitch now". Stitch has no screen for these pages, so: /sold drawn to "Browse Pakenham (2, v4)" (the sold search: 920px column,
  round Back, 22px title, 290px side column, card with the "Sold" pill and price under the photo); the Explore tiles, section titles
  and Browse pills in the Stitch card style; the results search bar (/search and /sold) at Stitch sizes.
- The Stitch scope in tailwind.css (Inter, neutral greys, #d91643) now covers every portal page (`[data-page]`), not only agents.
- /affordability, /inspections, /opportunities, /renovation still opened in the old top-header shell from the sidebar: moved into
  `app/(workspace)/` (addresses unchanged) with `WebShell bare` and the Stitch scope; the sidebar counts them (and /agent, /agency)
  as Browse.
- Checks: web tsc, eslint, web unit 20/20, `next build` exit 0 (/home still static), screenshots of /home, /sold, /search,
  /affordability, /opportunities at 1440. NOT run: smoke, e2e, dark theme by eye, phone widths.

## 2026-12-25 — Claude Code (Mac) — reserve price on auction listings
- The user, from a card screenshot: the title text is free; the reserve price (the minimum) is set separately and shown. Chose to relabel
  ADR 0124's estimate as the reserve; no new column. ADR 0124 amended. Branch `feat/auction-reserve-price`, worktree `realestate_ai-reserve`.
- NOT run: `next build`, a browser, the e2e spec (its text updated). Not pushed: waits on the user's go.
- Then, from a chat screenshot: the "Your search" brief at the top of the chat's right sidebar is removed; Matches and the map stay
  (the chat still keeps the slots for its searches). Same branch, own commit.
- Then: "signed out, anything that needs an account opens a sign-in popup at once; no chatting with the AI before sign-in". Built one
  client popup (no request to open), reusing the pages' forms, plus a server refusal in /api/chat. Visitor free questions (ADR 0111) end.
  A same-page sign-in remounts the tree, so no reload was needed (tested: the heart pressed before sign-in is saved after it).

## 2026-12-25 (later) — Claude Code (Mac) — sidebar reorder on both consoles
- The user, from a screenshot: Live Hub, Communication Centre, Leads & Opportunities, Overview renamed New Task, Automation
  Agent, AI Agents, Listings, Properties (asked to split them after a first combined item), Agents & Team, chat history below.
  Hide the rest from the UI only, keep the pages and logic. Then: commit, merge with `main` and push (deploy), sidebar files only
  (the other session's uncommitted Live Hub work was left in place; its `/my-live-hub` link was kept out of the commit).
- Pushed e9abc48 via merge 7c2fd62 after a console build. My mistake: I did not run core tests before that push. Core
  help.test went red, and the help bot lost its knowledge of hidden pages. Both fixed in 98aecac with a
  test and a break-test, pushed to `main` on the user's go.
- NOT done: a browser look at the sidebar.

## 2026-12-25 — Claude Code (Mac) — Live Hub for the agent desk
- The user asked whether every new screen (Live Hub, Communication Centre, CRM & Contacts, Automation Agent, AI Agents, Leads)
  exists on the agent console too. All did except Live Hub (ADR 0130 had built it for the agency only). They asked for it, then
  push and merge to `main`.
- Built `/my-live-hub` from the same body as the agency's; `hubHref` maps the hub's links to the agent desk. Found and fixed:
  `mayPause` false for every agent; AI Agents' Reminders "Open" pointed agents at agency pages.
- Verified: unit + break-test, typecheck, lint, console build, e2e both consoles on DEV with two break-tests red.
- NOT done: a person looking at it in a browser; the e2e against a production build (Secure cookie over http, see STATUS).

## 2026-12-24 (latest, 2) — Claude Code (Mac) — prod page empty before 0127; channels isolated
- The user pushed d5327ad before the prod migration; prod `/communication` showed `relation "social_reply" does not exist` and no
  rows (25 unread emails behind it). They run the migration themselves (backup.sh, then `db:migrate` with CONFIRM_PRODUCTION).
- Checked 0125/0126/0127 for them: additive only; the two CHECKs scan `lead`/`contact` once under a short exclusive lock;
  `lock_timeout 1s` makes a busy table fail the whole run cleanly rather than queue.
- Isolated each source in `listCommunication` (allSettled + `failed` notice), test + break-test, build green; pushed to `main`.

## 2026-12-24 — Claude Code (Mac) — the inbox moved into Communication Centre
- The user: "commit and merge to main" (done: d9c6d8d, Vercel green ×4; prod migration 0127 still waiting on their go), then:
  everything from every platform comes and goes from Communication Centre; move the Inbox there; keep it the Stitch design.
- Moved: folders, the lead's controls and form message, original formatting, retry, New email/New text, Tie/Untie, intent pill,
  MailSync; old routes redirect; Inbox/Social inbox off the sidebar; dead InboxPage/InboxView/TextsScreen deleted.
- Found while moving: the first version dropped the enquiry form's own message from the conversation, and did not pull inbound
  mail (MailSync) — both fixed. SMS "undelivered" now shows as not sent.
- Not pushed: shipping before migration 0127 on prod would take the inbox away there.

## 2026-12-24 — Claude Code (Mac) — Communication Centre (ADR 0135)
- The user: connect the Stitch "Communication Centre", make it the same, and make the logic right: every platform attached and
  plain messages arrive there, and the reply goes from there.
- Built in `../realestate_ai-comms` (`feat/communication-centre`, uncommitted): the page on both consoles, core `comms`, social
  replies to Meta (`social:reply`), the role/likelihood modal, migration 0127 (DEV). Contacts read `likelihood` via `to_jsonb`
  so the code can deploy before the migration; the live stamp also watches texts and Page messages.
- Found: `.env.local` has no `INTEGRATION_TOKEN_KEY`, so connector features need one given to the dev server process; a lead's
  insert trigger opens its mail thread (a second insert is a unique violation).
- NOT done: a real Meta send, production migration, commit/merge — the user's go.

## 2026-12-24 — Claude Code (Mac) — sidebar says "CRM & Contacts"
- The user: name the sidebar entry like the design. Both consoles' People → "CRM & Contacts"; help guide text and its test
  follow; ADR 0133 amended. Core help tests 46/46, core + console tsc, lint green. Pushed to main on the user's go.

## 2026-12-24 (later) — Claude Code (Mac) — CRM workspace spacing, same as the design
- The user: the contact page was "pushed into the middle"; match padding and margins. Measured design vs ours element by
  element (scratch script); the framed card is gone, the design's 3-column grid, header on one row, reset no longer wipes
  margins, embedded panels restyled under `crm-embed` only. List rows: one role pill, missing-details icon. Merged main
  (ADR 0134 leads board) cleanly; console build green; pushed on the user's go. Not run: smoke, mobile widths.

## 2026-12-24 — Claude Code (Mac) — ADR 0133 merged to main
- The user passed DO1–DO8 and gave the go. `feat/crm-contacts` (b345cbe) fast-forwarded onto `main`; console + web builds exit 0
  first. Vercel live projects Ready; CI only `pnpm audit` red (already red on main). Open: the design's data fields with no column
  (VIP tier, DOB, employment, finance, household, referrals, values) need a migration and the user's decision; sidebar label unchanged.

## 2026-12-23 — Claude Code (Mac) — ADR 0133 CRM & Contacts from Stitch

- The user (Roman Urdu): connect "Remix of CRM and Contacts" to ours, like the customers screen; the popup becomes a new page (click a
  customer → their detail); UI the same as the design.
- Built in `../realestate_ai-crm` (`feat/crm-contacts`): the list and the eight-tab workspace on the existing routes, old tab links kept,
  real data only (sections for facts we do not keep left out, listed in the ADR). No migration, no new endpoint.
- Found and fixed while checking: Live Hub's element reset stripped the embedded panels' buttons (moved the tokens to a CRM root without
  resets); a long-date LocalTime hydration mismatch (formatted on the server); the tab bar clipped its eighth tab; a scope test that
  stayed green when the inbox scope was removed (tightened); e2e selectors for the moved Export CSV and consent.
- NOT run: smoke, a live model, DA19, TEST-PLAN DO by hand. Not committed or merged: the user's go.

## 2026-12-23 (later) — Claude Code (Mac) — 12 automations on at a time

- The user: 12 active automations at once; asked which count, chose one shared 12 like the buyer side. `automation-agent/allowance.ts`, wired at the
  five switch-on points; reminders exempt. ADR 0131 amended. Merged to `main` on the user's go.
## 2026-12-23 — Claude Code (Mac) — ADR 0131 the Automation Agent

- The user asked to connect Stitch's automation design. Asked where and how much: agent console, existing data only. Then the user: it is the buyer side's
  Scheduled tasks for agents and agencies, named Automation Agent, every skill's context, scheduling only, up to 12 tasks in their order, a right panel
  with progress and on/off routines, View all to the Stitch screens.
- Built in a worktree off `main` (branch `feat/email-agent-pages`, not committed, not pushed): scope `automation`, `automationBoard`, the panel, four pages,
  help lines, ADR 0131. ADR 0088's one-chat-per-action rule kept for the skills' chats; the Automation Agent is the pinned exception.
- Verified: unit tests, typecheck, lint, console build, guards broken on purpose, screenshots on DEV. Not run: a live model turn, smoke.

## 2026-12-19 — Claude Code (Mac) — DETAIL-PAGES-PLAN steps 1 to 7 (ADR 0127, 0128), merged to `main`, migration 0124 on production
- The user: follow docs/DETAIL-PAGES-PLAN.md end to end from Stitch "REAL AI USER PROJECT", stop only before production. The project is
  shared, not owned (id 16158106449588743216); its screens have no stored screenshots, so each was downloaded once and rendered locally.
- Lesson: a Stitch download returns the whole screen, up to 1.2 MB with inlined images, and two came back inline into the context. Rule
  added to CLAUDE.md/AGENTS.md (main folder, uncommitted there): download to a file once, extract only what is needed.
- Found by the guards, not by hand: the member backup's table list, the help guide's page list, the tenant matrix and the schema
  classification all failed until the review tables and actions were placed. Lesson: a heredoc `cat >` clobbered an existing
  `apps/console/lib/review-actions.ts` (Google place picker); restored from git. Check a path is free before writing.
- Lesson: a break-and-restore on an UNTRACKED file cannot be undone with git checkout; keep a copy (it was restored from one).
- e2e on DEV, all passing: land-build, listing-looks, address-look, search-sidebar, agent-leads, site-reviews-console, directory-pages,
  plus flows, a11y and devices for regressions (3 console tests time out on "networkidle", known, pages untouched). DEV left with no test rows.
- The user's go (same day): smoke "Search sidebar" and "Reviews (ADR 0128)" green on DEV; encrypted production dump; 0124 dry-run, then
  applied (drizzle-kit refuses production by design, so the file's statements and its ledger row ran in one transaction); merged.
- Found at merge: `main` had taken ADR 0125 and 0126 the same day (another session). Renumbered here 0127 and 0128. Lesson: check the
  newest ADR number on `origin/main` before naming one. Migration 0124's comment keeps "ADR 0126": its sha256 is in production's ledger.

## 2026-12-19 — Claude Code (Windows) — ADR 0125: a help centre for buyers, with a help chat
- The user sent four Manus help-centre screenshots: the profile menu should open Help, Help opens a new page laid out like theirs, and a chat
  that guides a buyer through the whole user platform (not the agency or agent side). Built with Property Platform's name, not Manus's.
- Reused ADR 0088's help bot rather than a new pipeline: `answerHelp` takes `audience`, and its `userId`/`agencyId` may be null.
- Lesson: this site skips Tailwind's preflight, so a page drawn only with utilities shows browser buttons, bullets and blue links. `/help`
  zeroes them in its own module, inside `@layer base` (unlayered CSS would beat every utility).
- Lesson: `TaskStop` on `pnpm dev` left Next's child holding :3000, so a restart "worked" against the old, env-less server.
- Live answer (user's go): right, US$0.0071, logged as `consumer:help`. It replied to Roman Urdu in Urdu script; the prompt was tightened, not re-run.
- The user then made English the default (Urdu or Roman Urdu only on request). Lesson: Haiku ignored that as one rule among many and
  mirrored casual Roman Urdu; it now opens the prompt as its own paragraph with the exact example. Not re-run live (one query was allowed).
- Committed on `feat/buyer-help-centre`. Waiting on the user: one live check of the English rule, then push and PR.

## 2026-12-18 (later) — Claude Code (Mac) — ADR 0124: estimated auction price; a new listing opens on Open homes
- The user: agents and agencies need a proper place to add inspection times when listing (no time, not in Inspections), the same for
  auctions, plus an auction price field they set, shown on auction properties. Times already existed (ADR 0081, Open homes tab), so the
  change is the way there (new listing → that tab) and one column, `auction_estimate` (migration 0123, DEV only). Branch `feat/auction-estimate`.
- Named an estimate, not a reserve (the design said "reserve"; the user said "estimated auction price"; a reserve is the seller's private figure).
- Found: a card showed a past auction, because `auction_date` is only re-synced on an open-home write. The summary now reads only a future one.
- Earlier the user saw a grey map on `…-n9r0g0n55-real-estate-project.vercel.app`: the Maps key refuses per-deployment addresses; the main
  `realestate-ai-users.vercel.app` draws. Not changed in code (offered: a "can't load on this address" message instead of the grey box).
- Checks: unit (core's 2 known failures), typecheck, lint, both builds; rolled-back DEV check; e2e `auction-estimate.spec.ts` 2/2 on DEV.
  Broken on purpose and red: the omit-leaves-it rule (unit), future-only auction (DEV check), the redirect (e2e). DEV left with no e2e rows.
- A Node DNS outage on this Mac (curl fine, getaddrinfo ENOTFOUND for ~1 min) failed one e2e setup; not the code.
- On the user's go: encrypted production dump (`backup.sh` reads `.env.local`, which is DEV now, so its steps were run with the
  production URL), then migration 0123 on production, checked read-only, then merged to `main`.

## 2026-12-18 — Claude Code (Mac) — ADR 0123: search views (List, Map, Inspections, Auctions); Agent | Agency
- From six Stitch screens. The user: Buy has 4 views, Rent all but Auctions, Sold List and Map, Build like Buy for now; Address and
  agent/agency pages later; auction logic not decided, so its UI only. Built on `feat/search-views` in `../realestate_ai-searchviews`.
- `?view=` and `?day=` in the URL; one statement per view (query-count guards). `/agents` moved into the workspace (same address).
- Found on DEV: a NULL inside a raw `array_agg` comes back as the string "NULL". Photos use '' instead.
- Checks: core unit (2 failures, also on `main`: Node 26 dates), AI unit, web typecheck, lint, `next build`. New SQL run on DEV read-only,
  then seeded in a rolled-back transaction. Browser: every view screenshotted; inspections and auctions with 3 temporary DEV rows,
  then deleted and the old values restored. Three guards broken on purpose, red, restored.
- Smoke "Search (live data)" on DEV (user's go): 10 passed, 2 skipped (no auction or open home on DEV). Auction filter broken on purpose:
  red ("found 3610, SQL counts 0"), restored. DEV checked read-only afterwards: no seeded row or changed value left.
- NOT done: the map drawing (Google refuses localhost): check it on the Vercel preview before merging. Not pushed.

## 2026-12-16 (evening) — Claude Code (Mac) — Browse / AI Search, Property Hub, live steps, settings, dark theme
- From six Stitch screens the user sent; plan in `docs/USERSIDE-UI-PLAN-2.md`. The user: no tests now, no backend for attachments or several
  accounts, draw the settings first and give them logic later.
- The steps were invisible because a tool's name was sent after it had finished. `startingLabel` now says what is about to run.
- `text-danger` and `bg-danger-soft` were used on pages but never defined, so they drew nothing. Both exist now.
- Crimson words need their own name (`brand-text`): crimson on dark is too dim for words, and lighter crimson is too pale under white ones.
- Open: run every test before a merge.

## 2026-12-16 — Claude Code (Mac) — Scheduled tasks as a chat, strict agents, one list of 12 (ADR 0122)
- The user compared with the reference and found Scheduled tasks was a page, not a chat, and that Discovery AI agreed to plan a renovation when
  asked a second time. The stored chat showed it: refused once, gave in on "in this chat".
- The user's answers: only active tasks count towards 12; remove the form and the Automations page; the extra check per message is fine. Whether
  Affordability and Renovation may be scheduled is undecided: they say no for now. Searches keeps every chat, with a chip (the user left the choice).
- Lesson: an instruction does not hold an agent to its work; a decision made before it runs does. The check's own answer word "here" clashed with
  the person's "do it here": renamed "own".
- Lesson: `max-w-xl` is this site's own spacing, not Tailwind's: the popup's line wrapped a word a row. Use a rem value.
- Found by the live run: a task chat was not linked to its first task; the panel offered "Open chat" for the chat already open.
- Waiting on the user: migrations 0115 to 0117 on production, push and PR, `_duplicates/`, schedules for Affordability and Renovation.

## 2026-12-15 (later) — Claude Code (Mac) — the rest of the user-side plan, worked to the end
- The user answered one round of questions and asked for the whole of `docs/USERSIDE-LOOP-PLAN.md` without stopping. All done but 7.3 and 7.4, theirs.
- The user's rule: an agent does only its own skill's work; New search does everything; a scheduled task is a different thing from an agent.
- The live run (US$0.165 of the US$0.50 allowed) found five faults no offline test had. Two lessons: a tool's error text must say what to call
  next, not "offer"; and calls in one round run together, so one that needs another's result must wait (`dispatchTools`).
- A rule in a tool's note did not stop the guide giving a range from the 8 sales it was handed. Figures have to come from SQL.
- Lesson: check that a break really hit the line meant. One replaced the first match, another line, and the test stayed green.
- Waiting on the user: migrations 0115 + 0116 on production, push and PR, `_duplicates/`.

## 2026-12-15 — Claude Code (Mac) — the user side redesigned around one sidebar (ADR 0120)
- The user gave a reference design (layout only; our name and colours) and went page by page on the local server. What was built is in STATUS.
- Reversed here, on the user's ask: 2026-12-08's "no side menu on account pages".
- Running the tests at the end found three real gaps: the new table was in no isolation group, its migration had no lock timeout, and
  a test and a smoke check still named the folders from before the move to `(workspace)`.
- Lesson: a whole smoke run against DEV takes hours now; run it by group (`SMOKE_ONLY`). Break-tests on a dev server need `/` opened
  first, or the checks skip with "web app is not running". A new `NEXT_DIST_DIR` makes `next dev` rewrite `tsconfig.json`: reuse `.next-dev`.
- Found for the next step: Tasks already has the schedule, the SQL report, the email and the run history, so agents as steps need no new table.
- Waiting on the user: public pages in the sidebar, production migration 0115, push.

## 2026-12-16 — ADR 0119: Social Media Control, a skill chat that asks then schedules a post on one approval
- Asked: a separate agent in Skills that asks listing / photos-or-video / platforms / time and posts or schedules; the
  Overview assistant may do it too (it hands over with open_chat: an action tool lives in one chat, ADR 0088).
- Branch `feat/social-agent` from `feat/social-split` 2fa4ce5. Migration 0121 on DEV. Not committed (not asked).
- Decided alone, named to the user: TikTok not from the chat (its own screen), Starter plan, no photo previews on the card,
  copies for an unapproved card are left in the private bucket (`shortcut:`).
- DEV has no listing photos at all: the copy was checked with a test file uploaded and deleted.

## 2026-12-15 (late) — ADR 0118: separate Facebook / Instagram, own accounts for everyone, LinkedIn Company Pages
- Asked: agents and agencies each keep their own accounts; Facebook and Instagram not combined; LinkedIn on the agency
  side. Chosen by the user: Instagram on its own login (not two cards over one login); build the Company Page now.
- Built on `feat/social-split` (from main + the STATUS docs commit): migration 0120, providers `instagram` +
  `linkedin_org`, `meta_pages` for both owners, `pages.ts` rewritten (owner-aware picker for Facebook / Instagram inbox
  / Company Pages), worker and posting accounts per owner, Instagram publisher on graph.instagram.com, webhook + data
  deletion take either secret, legal pages, ADR 0118, checklist, DEPLOY, TEST-PLAN SP9–SP11.
- Mistake caught: a break-test restored `posts.ts` with `git checkout`, wiping the uncommitted change; e2e showed it,
  restored from the backup and re-checked. Restore break-tests from a copy, never from git, while work is uncommitted.
- `.env.local` (shared DEV) now has NEXT_PUBLIC_AGENCY_URL/AGENT_URL = the Vercel hosts: a local stub consent then goes
  to Vercel. e2e ran with those overridden on the dev server's command line (port 3021).

## 2026-12-15 (later) — Claude Code (Mac) — ADR 0113–0117 to production on the user's go
- Vercel env checked (names only): INTEGRATION_TOKEN_KEY, CRON_SECRET, service key on all 4; no META_*/LINKEDIN_*/
  TIKTOK_*/AGENCY_HOST_BASE; INTEGRATIONS_STUB absent (good).
- Backup → 0119 dry run (rolled back) → applied → bucket at 50 MB (200 refused by the global limit) → `origin/main`
  re-checked (fast-forward) → pushed 6be0529..6007b11 → 4 deploys Ready → live checks (STATUS).
- A mistake: the prod DIRECT_URL in env.local.production is quoted; postgres.js printed it, password included, in an
  error. Told the user to rotate it; memory `never-source-prod-env` says how not to repeat it.

## 2026-12-15 — Claude Code (Mac) — ADR 0117: posting to Facebook, Instagram, LinkedIn and TikTok

- The user: agents and agencies connect their social accounts and post photos/videos from the platform. Brought forward
  from "Version 2, not now" (PLATFORM-PLAN §15 decision 14). Organic posts only; ads stay later.
- Built on `feat/social-posting` (worktree `realestate_ai-social`), stacked on `feat/agency-subdomains` f15aa69 because
  it reuses ADR 0115's Meta connection and `social_page` tokens. Migration 0119 applied to DEV only (DEV also holds an
  unknown migration from 2026-12-14 14:37 UTC that no checkout has; 0119 sorts after it). NOT committed, NOT pushed.
- Docs read 2026-12-15 (Meta v27.0, LinkedIn, TikTok): TikTok unaudited = SELF_ONLY + 5 users/day, PULL_FROM_URL needs a
  verified domain (so FILE_UPLOAD), Instagram JPEG only and 50 posts/day, LinkedIn Company Pages need a separate app.
- The user asked for `SOCIAL_MOCK_MODE`; the existing `INTEGRATIONS_STUB=1` (refused in production) does it instead: a
  second switch for the same thing was not added. And no separate `facebook`/`instagram` providers: one Meta login.
- Found by the checks and fixed: a step whose time budget was spent uploaded nothing (unit), raw SQL refused a JS Date
  (smoke), the stub's accounts have no external id (e2e), the floating Help button covered Publish now (e2e).
- Not ours, seen on the way: Node 26 here formats dates without the weekday comma, so two core unit tests fail on the
  base branch too and every `LocalTime` logs a hydration warning in local dev (Chromium has the comma).
- DEV bucket `social-media` made at 50 MB (the DEV project's global limit); production wants 200 MB (DEPLOY).
- Production go list (each on the user's go), after `feat/agency-subdomains` is live: migration 0119 → private bucket
  `social-media` → env on console AND web (META_*, INTEGRATION_TOKEN_KEY on web; LINKEDIN_*/TIKTOK_* when the apps exist)
  → merge + push → the agency reconnects Facebook once (new scopes). Platform reviews: `docs/SOCIAL_REVIEW_CHECKLIST.md`.

## 2026-12-10 — Claude Code (Mac) — ADR 0113–0116: agency hosts, first-party intent, social inbox, ad audiences

- The client asked for per-agency databases and AI watching contacts' personal Facebook. The user agreed instead: one
  shared database with a per-agency host, and first-party/agency-owned signals only. Decisions D1/D2/D3 (STATUS).
- Built on `feat/agency-subdomains` (worktree `realestate_ai-subdomain`), from `origin/main` d6b87c8 (the main folder
  was 348 commits behind on another session's branch). Four commits, one per ADR; migrations 0115–0118 on DEV only.
- Found and fixed on the way: a reserved-name hole (an agency named "Admin" would have owned admin.<root>); slugs up
  to 100 chars (a DNS label is 63); the sign-in cookie was host-only until the first refresh (a member sent to their
  agency host arrived signed out); Chrome refused the JSON dwell beacon (now text/plain); an enquiry with a purged
  visitor cookie would have failed on a foreign key. The parity snapshots moved once, on purpose (the assistant's
  integrations enum gained `meta_pages`).
- Production go list, in order (each on the user's go): backup → read-only slug check → migrations 0115–0118 →
  env (AGENCY_HOST_BASE, AGENCY_HOST_PROVISIONER/VERCEL_*, META_*, INTEGRATION_TOKEN_KEY on web) → Cloudflare `*` CNAME
  → Supabase Redirect URL `https://*.findoraaus.com.au/**` → merge + push → watch Admin → Logs. INTENT_SIGNALS_ENABLED
  only after the lawyer. Meta App Review is the client's.
## 2026-12-10 — Claude Code (Mac) — latest `main` (d6b87c8) pulled under the uncommitted user-side work
- Fast-forwarded 31 commits, then put the work back on top. Conflicts: STATUS, SESSION (both sides kept), `floorplan.ts` (the
  `llm.ts` adapter's shape with our `{ refused: true }`).
- Silent one, no conflict shown: git put the `page_link` line only in `runPropertyChatLegacy`; our pipeline test went red, the
  line is now in both loops. Any change to the chat loop must go in both until the legacy one is deleted.
- Typecheck, lint, `pnpm test` green on the result. Not run: smoke, `next build`. Still not committed.

## 2026-12-09 — Claude Code (Mac) — renovation: price ranges and a three-step page
- The user decided: a price estimate "from the Australian market, not a guess", with a note that the builder gives the real
  price; no maintained database, no quantity surveyor. Researched public cost guides; kept a row only where ≥2 agreed.
- Built `estimates.ts` in core (table + cents maths + 548-day expiry), ADR 0080 amendment, `RENOVATION_ESTIMATES` switch.
  The model still writes no figure: it picks the kinds of work, the buyer gives finish and size.
- The user rejected the tabs layout (quotes hidden from beginners): `/renovation` is now one page in three numbered steps.
- Local server restarted with `RENOVATION_ESTIMATES=on` (dev DB, AI key from `.env.local` only). Screenshots mocked the API.
- Waiting on the user: review, commit; before production, open every source page in `estimates.ts`.

## 2026-12-08 (later) — Claude Code (Mac) — account page redesign; Suburb AI made findable
- Branch `feat/user-account-and-suburb` (uncommitted). The user: account settings were hard to find and looked unlike the rest
  of the app; after searching a suburb there was no visible way into Suburb AI.
- Account: shared menu + shell, `/account` rewritten, 27 pages moved onto the shell. Suburb: panel + button on search, panel on
  sold, link on listings, "Where:" lines on the Skills page. Details in STATUS.
- Screenshots taken with a throwaway e2e buyer on DEV (local server, `.env.dev` preloaded, URLs overridden to lvh.me); the buyer
  is deleted at the end. An earlier full smoke attempt was invalid: `.env.local`'s second NEXT_PUBLIC_*_URL block points at the
  Vercel sites. Pass local URLs when running smoke.
- The user saw it running and rejected the side menu on every account page ("I only asked for the account page"): sub-pages
  reverted to HEAD, the shell and the Skills "Where:" lines deleted, `/account` redone as one standalone page. Lesson: a
  redesign of one page stays on that page unless asked.
- Then, on the user's asks: `/account/automations` restyled like /account; the chat's Suburb AI answer now carries a
  server-built "Open the … profile" button (`page_link` frame). Decided against model-written links: no parser or prompt
  change, and no wrong URL possible.
- Waiting on the user: review of /account and Automations, renovation cost source, Immersive test data, commit.

## 2026-12-08 — Claude Code (Mac) — user-side skills reviewed; three bugs fixed

- The user asked what Property Development, Suburb and Immersive AI do, then for every user skill's problems, then a plan, then "start".
  Read each skill's gate and entry points; the switches hold everywhere (acts skills in core).
- Fixed (details in STATUS): the floorplan queue (paid retries forever, a stall, no budget check); 21 web cache readers storing
  their own failures (`cachedPlace` for a day); unknown suburbs reaching the model and a dead "No suburb called" message.
- Each new check went red with its fix removed, then green. `pnpm install --frozen-lockfile` was needed (`fflate` missing locally).
- My mistake, told to the user: I first said an unknown suburb gets no 404; the layout already gives one — I had not read it.
- Found, not changed: `.env.local` here is production. Nothing committed.

## 2026-12-07 — Claude Code (Windows) — provider adapter, Phase 3–5 (llm.ts)

- The user asked for Phase 3–5 end to end without stopping: every pipeline through a provider-neutral `llm.ts`, with no
  lowest-common-denominator loss (cache_control, thinking/effort, mid-conversation system, block_binding, fallbacks, PDF blocks,
  beta parse all kept), commits on a local branch only, docs updated at the end.
- How: a recording fake client snapshots every SDK call per group BEFORE the group moves (three env profiles), then the move must
  leave the snapshot untouched. Groups: A 14 one-request pipelines → complete(); B floorplan/renovation/document-read; C import-assist
  → parse(); D property-chat and assistant → stream() with neutral tools, tool calls and results.
- Found: import-assist's fake parse answer has no `content` (decoder made tolerant, test untouched); the assistant always sent a
  `betas` list even when empty (kept via `emptyBetas`); tool_result key order for the lookup-limit case differs (JSON key order,
  same request); recorded tool lists made the snapshot ~180k lines (now names + hash).
- Kept the old agent loops behind `LLM_AGENT_LOOP=legacy` for one release (env.ts, DEPLOY.md), parity-checked against the new ones.
- Verified: typecheck 11/11 after each commit; AI unit 502 → 608, all green. Core's 10 Windows-only failures untouched. Not pushed.

## 2026-12-05 — Claude Code (Mac) — ADR 0112 a signed-out visitor's chats and searches are kept and join their account

- The user relayed the client's go ("Do it and we will check it later with them") on remembering signed-out visitors.
  Most of the cookie side existed on `feat/admin-visitors` (ADR 0111, unmerged), so this branches from it: worktree
  `../realestate_ai-visitors`, branch `feat/visitor-history`.
- Decisions taken without asking (in ADR 0112): chats owned by the cookie until claimed; sign-out deletes the cookie (shared
  computers); the admin sees a visitor's chat count, not the text; retention unchanged (90 days chats, 13 months visitors);
  the ping never creates a visitor. Told the user "12 months" earlier; the code keeps 13, matching site activity and ADR 0111.
- Found while building: account deletion left the visitor rows, so pre-sign-up history would turn anonymous again (fixed);
  the cookie notice was 34px wide on desktop (e2e caught it); a first-visit ping raced the view beacon and minted two
  visitors (the ping now only touches a known visitor); the ADR 0111 e2e checked the old policy wording.
- Verified as in STATUS. Migration 0114 on dev only. Committed b968a0b and pushed (feat/admin-visitors, feat/visitor-history); merged on `merge/visitor-history`, main waits for migrations 0113 + 0114 on production.

## 2026-12-05 — Claude Code (Windows) — provider seam, Phase 0–2

- The user asked what switching away from Anthropic would cost, then for a read-only audit, then to execute Phase 0–2 (C1–C4).
- Found: the SDK is imported only in packages/ai; no pipeline catches SDK error classes (SDK retries do the work); the console
  assistant stores Anthropic-shaped `api_messages` for replay (the real lock-in, untouched); three pre-existing metering gaps left
  alone (aborted stream rounds unmetered; fallback answers recorded under the requested model; unpriced = silent $0, now logged).
- Verified: typecheck 11/11 after each step; AI unit 480 → 502, all green. Core has 10 failures on Windows before any change
  (repo-scanning tests expect `/` paths; viewer build check) — not touched. Smoke not run: no DATABASE_URL here.
- Committed as four atomic commits (C1 05029cd .. C4 2f68899) on `refactor/ai-client-seam` once the user set their git identity;
  local only, not pushed or merged.

## 2026-12-04 — Claude Code (Mac) — AI cost: assistant cache breakpoint; Haiku 5.5 priced, not switched on

- The user asked how to cut AI cost on agent, agency and user side, then set a four-step plan: cache fix now, Haiku 5.5 entries now,
  paid test and any deploy only after they return. Built in worktree `../realestate_ai-ai-cost` (branch `feat/ai-cost-cache` from `main`);
  `feat/hybrid-twilio` and its uncommitted changes not touched.
- Found: the assistant's system had no breakpoint, only the top-level automatic one, so every new chat paid full price for tools +
  system. The Buyer Guide already caches its system, but on Haiku 4.5 only past 4096 tokens (not measured).
- Verified: AI unit 465/465, typecheck; four guards broken on purpose, each red, then restored. Haiku 5.5 prices read from the pricing page.
- Then, on the user's go: the paid guide test on dev (Haiku 5.5, medium vs low; table in STATUS). The user chose `low` as the
  guide's code default. My mistake, told to the user: the first smoke run also ran the console assistant's live evals (~$1–1.5 est.).
- On the user's go: put on top of `origin/main` (158 ahead of local `main`; only this file conflicted), web + console `next build`,
  `ANTHROPIC_CHAT_MODEL=claude-haiku-5-5` added to `realestate-ai-users` Production by CLI, pushed. NOT done: a Haiku 4.5 baseline.
  The savings figures (22%, $71k to $56k, $49k to $10k) are not verified here.

## 2026-12-03 (later) — Claude Code (Mac) — ADR 0110 the site opens on the guide

- The user (screenshot of the home page): the plain address should always open the chat; Buy/Rent/Sold/New homes/Find agents only
  on the home page; the header holds Account, Ask the guide, Homes, Automations (instead of My alerts), Skills, Saved, Notifications.
- Built in worktree `../realestate_ai-usernav`, branch `feat/user-nav` from `d5cd71e`. `/` re-exports `/chat`; home moved to `/home`;
  "Home" links repointed; smoke and the phone e2e spec follow `/home`. Notifications points at `/account/meetings` (no inbox exists).
- Merged to `main` on the user's go. NOT run: smoke, a signed-in browser pass. After the first message the URL becomes `/chat`.
- Then the user: My alerts and Automations are one thing. Automations now holds the saved-search alerts (details, on/off, edit,
  delete), Recently sent, the rules and their log; `/alerts` redirects. Found in the browser: a static `/alerts` redirect broke
  sign-in (server-action redirect → "unexpected response"); fixed with `force-dynamic` and sign-in defaults to Automations.
## 2026-12-03 (later) — Claude Code (Mac) — ADR 0111 admin: agencies' phone, anonymous visitors, five free guide questions

- The user listed what the admin should have (Agencies with phone and detail, Agents under it, Users including people not
  signed in, a register prompt after a few questions). Most existed (ADR 0049/0051/0083/0086). Built the rest on
  `feat/admin-visitors` (worktree `realestate_ai-admin`, from `origin/main` `d5cd71e`).
- The user's choices: a cookie id + hashed IP (no raw IP), 5 free questions, then the server refuses, and activity + a
  question count only (no anonymous chat text).
- Found: `agency` has no phone; sign-up stores it on the first office, so the admin reads it from there.
- Verified: core 2703 / AI 477 / db 24 unit tests, typecheck (core, ai, web, console, smoke), lint, web + console builds,
  three guards broken on purpose and red. Migration 0113 and every new query run on dev inside one transaction, rolled back.
- Then the user asked what else the admin lacks; on "haan kar do sab": Failed work page (the core list/replay existed with
  no page), AI credits from the admin, an Access log of all admin views, and claiming a visitor on sign-in. ADR renumbered
  0110 → 0111 (main took 0110 meanwhile); the branch was fast-forwarded to `origin/main` `48862a0`.
- The single-table-subquery guard caught the new dead-list agency names bound to a bare column; written out.
- Verified: core 2708 / AI 477 / db 24 / web 7, typecheck, lint, both builds; three new guards broken on purpose and red.
  0113 and every new query on DEV in one rolled-back transaction (claim, credits, access log uses the new index).
- On the user's go: 0113 applied on DEV (drizzle-kit migrate); a new e2e spec `admin-visitors.spec.ts` passes on DEV
  against web :3010 and console :3011 (invalid AI key, so no model could be paid for). Found while writing it:
  `/api/activity` drops headless Chromium as a bot (the spec sends a normal user agent), and two listing beacons can race
  into two visitors before the cookie lands (harmless; the spec's cleanup takes both). Committed on `feat/admin-visitors`.
- NOT done: production migration, smoke, DH6 (live model), DH7 (second window). Not pushed or merged.

## 2026-12-03 — Claude Code (Mac) — ADR 0109 Nearby AI and the homes on screen

- The user showed the guide answering "schools, banks, grocery near this house?" with "Google Maps is your best bet" and
  asking for the address again. Root cause from code: prior turns carry no listing ids. Production `chat_message` and
  `ai_run` were not read (the permission check refused; `ai_run` holds no tool calls anyway).
- The user's choices: Google Places for any kind of place, remember the latest panel's homes, behind a toggle.
- Built in worktree `../realestate_ai-nearby`, branch `feat/nearby-places` from `c36ec33`; merged to `main` by
  fast-forward on the user's go. Smoke group "Nearby AI (ADR 0109)" added, not run. No browser run, no live model.

## 2026-11-29 — Claude Code (Mac) — ADR 0108 LIVE

- The user's go. `origin/main` unchanged (`ebc642e`). Prod read-only first: 112 migrations (last 0111), no `export_code`, 6 agencies,
  0 export_job rows, Postgres 17.11.
- Backup `prod-20261128T220012Z.dump.enc` (146 tables; decrypted: 6 agencies). `drizzle-kit migrate` with the prod `DIRECT_URL` +
  `CONFIRM_PRODUCTION` in that command's env only: 0112 alone. Read-only after: 113, table + index + 2 FKs, RLS on, 0 rows, no grant.
- Merge `8755f4f` by `commit-tree`, pushed. Vercel: admin, agent, agencyy, users Ready (22:14 UTC); the other five fail, as before.
  Live export pages and routes ask for sign-in when signed out.
- zsh traps hit: `$C:refs` is the `:r` modifier (quote it); an unquoted URL with `?` is a glob (quote it).
- NOT done: a real code email + backup on production by a signed-in owner; privacy policy line about export.

## 2026-11-28 (night) — Claude Code (Mac) — ADR 0108: email code, complete backup, offline viewer

- The user: complete CSV export (Drive-ready), an email code before export, a "start to now" backup with an offline
  `viewer.html`; plan first, then all of it without stopping; production left for their go. Decisions: Drive-ready file
  (no Drive upload), one package with two plain sections on the page.
- Branch `feat/export-backup-viewer` in worktree `../realestate_ai-backup` (from `origin/main` `ebc642e`; the main folder's
  `feat/hybrid-twilio` is stale). Console dev server for the e2e on :3011 from this worktree.
- Migration **0112 `export_code`** (RLS on) on DEV only. `exports/verify.ts`; the gate in `startQuickExport` and
  `requestFullExport`; `ExportLink` (no `download`, so the code redirect shows); 11 new CSVs + `MEMBER_EXPORT_TABLES` /
  `NOT_IN_MEMBER_EXPORT` with a coverage test; `backupCutoff`; the package layout + manifest; `exports/viewer/` (data.ts,
  app.ts, viewer.css, template.html, build-viewer.ts → `viewer.generated.ts`, `pnpm --filter @repo/core build:viewer`);
  `GET /api/exports/viewer`; esbuild 0.28.2 as core devDependency.
- Found by the checks, fixed: a send that answers `ok:false` was treated as sent (unit test); the cut-off `<=` dropped rows made
  in the request's millisecond (smoke); WebKit refuses its own `<select>` stylesheet under this CSP (e2e) → button filters;
  the virtual list drew every row (`#app` had no height, e2e); `download` on quick CSV links would have saved the code page.
- Checked: unit core 2687 / db 23 / auth 43; typecheck core, console, smoke, e2e; lint (console export files); smoke
  "Data export (ADR 0104)" on dev 1/1 (SMOKE_CHECK_TIMEOUT_S=1500: 29 steps × 3 members take ~7.5 min to Sydney);
  e2e `offline-viewer.spec.ts` 6/6 (Chromium + WebKit); `data-export.spec.ts` DA1–DA3, DA9–DA21 on dev (DA13 opens the
  real backup in its own viewer.html from file:// and matches the DB's customer count, notes, document and photo);
  console + web `next build` exit 0; console eslint clean. Viewer at 50k customers + 100k emails: 0.5 s, ~130 MB (750 MB
  before the CSV reader stopped building cells a character at a time). DA4 fails on
  dev on Google's geocoder ("found 37 Shelley St … not this address") for the seeded address: the import's check, untouched
  here; it passed in this session's first run. Break-tests red: gate removed, code compare, day limit, CSP removed,
  style hash wrong (WebKit e2e), a table dropped from the coverage list.

## 2026-11-28 (evening) — Claude Code (Mac) — ADR 0107 LIVE

- The user's go. `origin/main` unchanged (`12dd933`). Prod read-only first: 111 migrations (last 0110), no nurture, none of the
  three columns, 50 proposed_action rows, Postgres 17.
- Backup `prod-20261128T113334Z.dump.enc` (146 tables; decrypted: 6 agencies, 0110's index). `drizzle-kit migrate` with the prod
  `DIRECT_URL` + `CONFIRM_PRODUCTION` in that command's env only: 0111 alone. Read-only after: 112, `lead_status` new, contacted,
  qualified, nurture, closed; `contact.tags` / `user.booking_url` / `workflow.turn`; tool CHECK valid with `tag_contact`.
- Merge `1b77538` by `commit-tree` (tree = the branch's, which held main), main re-checked, pushed.
- Vercel: admin, agent, agencyy, users Ready (11:46 UTC); the other five (`*-console*`, `realestate-ai-web`) fail on every commit, as before. Live login pages answer 200.

## 2026-11-28 (later) — Claude Code (Mac) — ADR 0107 round-robin, tags, Nurture, booking link

- The user: "start all the remaining work, tell me at 100%" (the 12-step audit's last 20%). Branch `feat/workflow-round-robin-tags`
  in worktree `../realestate_ai-autom` (the user's dev server on :3011 runs from it; break-tests in a separate worktree).
- ADR 0107. Migration **0111** (applied on DEV only): `lead_status` + `nurture`; `contact.tags text[]`; `user.booking_url`;
  `workflow.turn`; `proposed_action_tool_check` + `tag_contact` (the tool-check test caught it).
- Workflow steps `assign_in_turn` (lead AND contact, turn taken with one `update … returning` in the run's transaction),
  `message_assigned_agent`, `tag_contact`; `set_lead_status nurture`. Tags: by hand on the contact, filter (any case) on the
  directory / saved lists / `find_contacts`, export column. `{{booking_link}}` in email and SMS templates: the contact's agent's
  link, else the sender's, else skipped `no_booking_link`; each person sets theirs on Connectors (`integration:manage`, own).
- Prompt `assistant@v33`. LEAD_STATUSES written once (catalog) with a test against the enum. A planned GIN index on tags was
  dropped: the filter is case-insensitive, so it would never be used.
- Checks: typecheck, lint, `pnpm test` (core 2657, AI 466), smoke "Workflows: in turn, tags, Nurture, booking link" 3/3 on dev.
- Break-tests in a separate worktree, each red: the turn (unit + smoke "a1 3, a2 0"), a tag twice in another case, a read-only
  booking link, Nurture missing from the list, the model's members, the booking skip and the tag filter's case (smoke).
- Browser (Playwright on a console of my own, :3013, live model; the user's :3011 left alone): DE1 Connectors booking link
  (http refused, https kept), DE3 tags on Sara Khan (Cold once in any case, VIP added and removed, the timeline names the tag),
  DE4 Customers ?tag=Cold, DE5 Nurture in the Leads status list, DE6 the user's whole 12-step prompt = ONE card, Then 1–12,
  DE7 three enquiries → Liam, Olivia, Noah in turn (lead and contact), each told; Ali's run fast-forwarded to the end: 10/10
  done, Nurture, Cold. Console and web `next build` exit 0. Dev-only limits, as before: no Twilio (the text step completes,
  its person skipped), test emails stopped by the dev allowlist.
- NOT done: production (backup → migration 0111 → merge) waits for the user's go; a real SMS / email / reply on live.

## 2026-11-28 — Claude Code (Mac) — workflows (ADR 0103, 0105, 0106) LIVE

- The user's go: production backup, migration 0110, merge `feat/workflow-stop-on-reply`, deploy.
- `origin/main` unchanged (`cd0563e`); no 0110 or ADR 0105/0106 on it. Web `next build` exit 0 (console's already, on `479a97e`).
- Prod read-only first (`begin transaction read only`, URL taken with grep from `secure_backups/env.local.production`, never
  printed or sourced): 110 migrations, last = 0109 export, no index, 0 workflow_run rows, 6 agencies.
- Backup `prod-20261128T092303Z.dump.enc` (146 tables; decrypted check: 6 agency rows, export_job present).
- `drizzle-kit migrate` with prod `DIRECT_URL` + `CONFIRM_PRODUCTION` in that command's env: applied 0110 only. Read-only after:
  111 migrations, `workflow_run_task_id_idx` valid.
- Merge commit made with `git commit-tree` (parents `cd0563e` + branch, tree = the branch's, which already held main) so the
  worktree under the user's dev server on :3011 was never switched; pushed the branch, re-checked main, pushed `e55284a` to main.
- Vercel: admin, agent, agencyy, users Ready (09:37 UTC); the other five (`*-console*`, `realestate-ai-web`) fail on every commit, as before. Live login pages answer 200; `/api/automations` signed out redirects to sign-in.

## 2026-11-27 — Claude Code (Mac) — ADR 0103 stop on reply; ADR 0105 the AI Assistant runs workflows

- The user asked whether Overview's AI Assistant (the home chat on `/overview` and the agent's `/assistant`) can run automations like "new lead → email → later a text" and hold every skill's context. It could not: Email and SMS chats each refused the other channel; Overview only listed workflows. Researched GoHighLevel, HubSpot, Follow Up Boss (pauses on reply), Salesforce Agentforce (supervisor, ~7 specialists). The user said go on three steps, in order.
- Step 1, ADR 0103: a workflow's later steps stop when the run's person emails or texts back after the run began (on by default, saved workflows too; `stop_on_reply: false` to carry on). Checked per step inside its claim transaction; the step and task end `cancelled` "Stopped: they emailed or texted back…". Migration 0110 (index `workflow_run(task_id)`; first numbered 0109, applied on DEV under that name). Run history: cancelled steps count as skipped, not remaining (a failed run showed them as remaining too).
- Steps 2+3, ADR 0105: Overview holds `create_workflow` / `change_workflow`, any channel; every step's switch is asked when the card is made, in any chat; `find_workflows` reports the latest run in words in the same statement; prompt `chat-scope@v2`; help page text.
- Branch `feat/workflow-stop-on-reply` (worktree `../realestate_ai-autom`, from `origin/main` 0449613). NOT merged, NOT on production.
- Checks: `pnpm test` (core, AI 466, db 20), typecheck, lint; smoke group "Workflows: stop on reply (ADR 0103)" on dev; break-tests red (unit and smoke). NOT run: a live model on the new prompt, TEST-PLAN DA/DB in a browser.
- 2026-11-28: export merged first (its 0109 on production), so `origin/main` was merged in here and this index is now
  migration 0110 (regenerated by drizzle-kit on top of main's 0109 snapshot; `IF NOT EXISTS`, so DEV re-running it is a no-op).
  ADRs renumbered to stay clear of main's 0104 (export): 0104 → 0105, 0105 → 0106; TEST-PLAN sections DA/DB/DC → DB/DC/DD.
- Then (the user, after a 12-step audit of what Overview can run): ADR 0106 — a workflow holds 12 steps (was 6), prompt `assistant@v32`; Stop on a run in flight: `stopWorkflowRun` (panel, per run) and `stopWorkflowRuns` (the chat's new `change_workflow: stop` = pause + end every run going), rule `workflow:manage`; steps cancelled before the task, the tick's lock order. `stopAssistantTask` still refuses a workflow's task. TEST-PLAN DC.
- 2026-11-28, ADR 0106 part 3 (the user: the lead's name and each step's exact time are essential): the run in the chat's right
  panel names who it is for and every step's time (done at / due at; a step not yet due says how long after the one before);
  a workflow paused/stopped/resumed in a chat shows in that chat's panel. No migration. TEST-PLAN DD7–DD10.
- 2026-11-28 browser run (the user asked: Playwright + live model + dev helpers, all of DB/DC/DD on Harbour Realty (TEST)):
  every DB1–4, DC1–7, DD1–10 passed after 7 fixes (ADR 0106 part 3 list). Dev facts found: nothing ticks workflows on dev;
  no TEST agency has Twilio (a text step fails there at its time); EMAIL_DEV_ALLOWLIST holds none of the test contacts; the
  trial pool is $1/day across all trial agencies (hit after ~36 calls) — the run used its own console on :3013 with the trial
  and per-person caps at $5 (the user's go). Spend ≈ $2. Harbour (TEST) keeps the test data: templates Welcome/Hi, contacts
  Sara Khan + Ali Raza, 3 workflows (all paused), their leads and runs (one of Ali's still in flight, paused workflow).
- Still on hold (the user): tags, a Nurture stage, round-robin assignment. Also not built: a notification or task for the agent a run assigned, and `{{agent_name}}` as that agent (it is the workflow owner's name).

## 2026-11-27 — Claude Code (Mac) — ADR 0104 agency data export LIVE

- The user's go: production on `feat/agency-data-export` only — backup, migration 0109, push, merge, wait for Vercel; no
  `db:reset`, no smoke on production, no real people emailed, no Overview-manager / stop-on-reply work.
- `main` had moved 20 commits: ADR 0101 and 0102 were taken (smart search, photo folder) and 0103 is on a branch, so the export ADR
  is now **0104** (only the lines this branch added were renumbered; smart search keeps 0101). Merged main twice (it moved again).
- Found: `feat/workflow-stop-on-reply` also has migration 0109 (not merged). Its `when` is later than mine, so applying mine first
  is safe; it must rename to 0110 before merging. Noted in STATUS, the branch not touched.
- Prod vs dev confirmed read-only before anything: prod `xjklpo…` 109 migrations, no export_job, 6 agencies; dev `jhiale…` 111.
- Backup `prod-20261127T104903Z.dump.enc` (backup.sh with prod DIRECT_URL in the process env only; dump checked: no export_job,
  6 agency rows). Migration with `CONFIRM_PRODUCTION`; verified read-only. Merge `569792b`; the 4 live Vercel projects Ready.
- `gh` is not on this shell's PATH: Vercel status read from GitHub's public commit-status API instead.

## 2026-11-27 — Claude Code (Mac) — exact-address fix merged and live

- The user: merge `fix/import-exact-address` into main and wait for Vercel; no migration, keep the 3 TEST agencies, do not
  backfill or rewrite production pins (the old wrong pins are a separate task, not started).
- `main` had moved 3 commits (saved homes, `0449613`); merged `--no-ff` on top as `3e2b132`, no conflicts. Re-run on the merge:
  typecheck, lint, `pnpm test` (core 2583, AI 466), `pnpm --filter console build` and `--filter web build` (exit 0), smoke
  `SMOKE_ONLY="Listing import"` 7/7 on dev. Pushed; all 4 Vercel production builds Ready.
- Not checked: real Google answers for good addresses on production (fakes and unit cases only); production's existing pins.
- Then the export merge `569792b` landed on top (it contains `3e2b132`); its Vercel builds are the live ones.

## 2026-11-25 (evening) — Claude Code (Mac) — ADR 0104 agency data export, phase 1

- The user asked whether agencies and agents can download their data as CSV; I proposed quick + full export and three questions.
  Answers (via Cursor brief `docs/briefs/agency-data-export.md`): agents and admins both, scoped; full bodies; real files in the zip.
- Built phase 1 on `feat/agency-data-export` from `origin/main` (`ddd517e`), in worktree `../realestate_ai-export` (parallel sessions).
  Found on the way: `audit_log` (0098) already exists, so no migration; ADR 0093's closure export is the operator's, kept separate.
- Decision of mine, in the ADR: `data:export` is any member including read-only (they already see those rows); a platform view
  is refused. Listings for an admin are the whole book on either surface (by `listing:read_all`, not by which console).
- First try changed `recordAudit` to return the id: six tests of other callers broke (their fakes have no `.returning`). Reverted;
  the export inserts its own row.
- Verified: core 2532 / AI 462 / rest green, typecheck, lint, full console build; 10 guards broken on purpose, each red, restored.
  NOT run: smoke (new checks: export = screens per role, audit counted; and both exports in the isolation reads), browser, dev SQL.
- Then, on the user's "continue": phase 2 (Leads, Appointments, Deals, Notes), one entry per dataset in `exports/quick.ts`.
  Deals export every status (the board shows open ones); notes have no page, so "Export notes" sits on Customers.
- Smoke "Tenant isolation" on dev (`.env.local` checked: DB URLs are `jhiale…`; the group makes no HTTP calls, though the
  HTTP targets point at the Vercel sites): first run 5/6, my helper choked on a header-only file (A2 has no listings);
  fixed, second run 6/6. 8 more guards broken in unit tests, each red. The smoke check itself was not broken on purpose.
- Not merged. Phase 3 needs a migration: asked the user.
- Then, on the user's "phase 3 dev start kar do": the full export. Reused the job queue (`job`, a new `bulk` lane in the tick),
  the documents bucket (`exports/` prefix, so no new bucket; checked on dev: no size or type limit at bucket level) and every scope
  helper (`numberScopeSql`, `threadScopeFilters`, `documentScopeFilters`, `privateActivityVisibleSql`). Migration 0109 applied on dev
  with `db:migrate` (`.env.local` checked: `jhiale…`; no dev server). Then the migration-rules test asked for the lock timeout and
  `IF NOT EXISTS`; added to the file after it was applied on dev (same table and indexes; drizzle does not re-run it).
- Guards that caught my misses: help guide lines for the two new pages, the schema classification, the tick's job list, and a
  document title that kept `..` in its file name (no slash, so no traversal, but fixed).
- Smoke on dev: "Tenant isolation" 6/6 (38 B tables unchanged), "Data export" 1/1: A1 data+photos+documents in 17 steps, A2 data only,
  team owner-only, 3 bells, 3 audit rows, every file gone at 24 h. ~5 s a step from this laptop through the pooler.
- NOT done: browser, a real Storage upload, Resend, production migration, merge.
- 2026-11-26, the user: test DA1–DA18 in a browser, with a real Storage upload and a real Resend email, and report before
  production. Wrote `e2e/tests/data-export.spec.ts` on the e2e world (dev), and `smoke/src/run-export-jobs.ts` to run only the
  bulk lane (the whole minute tick would run every due job on dev). The owner's address is swapped in OUR table to
  `delivered+<tag>@resend.dev` for the one email and put back; Resend's API then reports it `delivered`.
- Found on the way: notice emails (this one, failed texts, credit alerts) are NOT held by `EMAIL_DEV_ALLOWLIST` on dev — that
  gate is per caller (template, compose). Pre-existing; told the user. Also: "Deleted <date>" under a ready export read as if it
  was gone: now "Kept until <date>".
- My test mistakes, fixed in the test, not the product: buyers made by seeded leads; an agent sees the enquirer through their
  listing; `getByText('Ready')` matched "ready" in the subtitle; the job ran before the request's row existed. The dev server's
  first-visit compile cancelled downloads, so the run uses `next start`. 8/8 on the 15th run.
- Failed runs left 21 export files in dev Storage (their agencies already gone); deleted, `exports/` now empty, no e2e files left.

## 2026-11-26 — Claude Code (Mac) — import: an address must be the one asked for; dev test data cleared

- The user: fix the address bug found in the ADR 0102 run on its own branch, and clear the test data from dev.
- Branch `fix/import-exact-address` (from `485352f`), NOT merged: `sameAddress` in `geo/places.ts` (number, street, and suburb
  or postcode must be the ones asked for); the dry run marks a row whose answer is another house ✗ "Google found “…”, not this
  address"; `resolvePin` (listing save without coordinates) and the backfill leave it unpinned instead. ADR 0029 amendment,
  TEST-PLAN Y26. Unit tests (the four answers from 2026-11-25), smoke check "an address Google answers with a nearby one",
  the 7 listing-import smoke checks pass on dev; break-tests red (number check, suburb check, the import's check).
- Dev cleared (guarded by `assertNotProduction`): 12 "(TEST) Folder import" listings, their 75 photo rows and 75 Storage files,
  4 imports, 4 properties; no orphan files. Kept: the 3 TEST agencies and their accounts (re-seedable with `test-accounts.ts`).

## 2026-11-25 (evening) — Claude Code (Mac) — listing import: photos from a folder (ADR 0102, core)

- The user: importing 1,000 listings by CSV left every photo to upload by hand. Researched how bulk tools do it (Shopify
  image apps, Ecwid, WooCommerce, Easy Property Listings REAXML): a data file plus a photo folder matched by name. Decided
  with the user: drop the agency's existing folders as they are; match the address in a folder name at any depth (the
  user's addition), never guess; shrink in the browser to 2048 px JPEG; upload straight to Storage. And (the user) every
  listing must say what photos it got, from links or a folder.
- Branch `feat/import-photo-folder` (worktree `../realestate_ai-photofolder`, from `origin/main` `bb453af`), NOT merged.
  `imports/folder-match.ts` (pure, 10 unit tests), `imports/folder-photos.ts` (attach / sign / confirm),
  `recordListingPhoto` / `recordListingFloorplan` split out of the add functions; the dry run now writes link entries;
  per-listing `photoSummary`, `photos: 'missing'` filter, new counts and CSV columns. One console line fixed for the type.
- Checks: `pnpm typecheck` (11/11), `pnpm lint` (0 errors), `pnpm test` (core 2531, AI 462), smoke group "Listing import: photos from a folder"
  (2/2 on dev, in rollback). Break-tests red: 3 in the matcher (unit), 3 in the flow (smoke).
- Then (the user): build the screens too, test in a browser, merge and deploy. `folder-photos.tsx` (folder card, upload
  loop with Pause / Carry on / retry, "Photos by listing"), actions, `waitingFolderPhotos`; sign takes the file type, confirm
  the size. Playwright on a local console (port 3011) against dev, as the Harbour (TEST) owner (re-seeded on dev with
  `test-accounts.ts`): Chromium and WebKit pass Y18, Y19, Y21, Y22, Y23, Y24; DB: right counts, one main, 2560 px, folder
  order. Not run: Firefox (Playwright's build will not start on this macOS), Edge, a real drag, Y25 (local actions cross to
  Sydney). Test listings on dev: "(TEST) Folder import: …", withdrawn, external ids cleared.
- Found, not fixed: the dry run accepted Google's nearest match for made-up template addresses ("2/6E Main St, Officer" →
  "34 Station St, Officer"). ADR 0029 says ✗ "Check the address". Raised with the user.
- On the user's go: merged onto `d3dd718` as `8c8a17b` (main had moved once; re-merged and re-checked: typecheck, `pnpm test`
  core 2574 / AI 466, lint, full console and web builds, all exit 0); pushed; all 4 Vercel production builds Ready. No migration.
  Not tried on production: an import with a folder (it would write listings into a real agency).
  ADR numbered 0102: 0100 and 0101 are taken on other branches.

## 2026-11-25 (afternoon) — Cursor handoff — USER ORDER: agency data export (decisions locked)

- User answered Claude Code's export questions: agents AND agencies can export; full export includes
  everything (message bodies too); photos and documents as real files in the zip, done properly.
- Scope still applies: an agent only their records; owner/admin the whole agency. Hard exclusions stay
  (tokens, AI internals, platform logs, consumer-only shortlists, ADR 0083 viewer identity until policy).
- Brief for Claude Code: `docs/briefs/agency-data-export.md`. Next: write ADR, then phase 1 Customers +
  Listings quick CSV. Ask before merge / production / live. Privacy policy mention before real customers.

## 2026-11-25 (night, last) — Claude Code (Mac) — saved searches and alerts keep keywords; two smoke checks fixed

- Branch `feat/saved-search-kw` (from `8c8a17b`, which includes another session's ADR 0102).
- **Found and fixed: a live bug from `a18b1de`.** A one-suburb search with its own distance (`loc=Pakenham|VIC||10`)
  could not be saved as an alert: `normalisePlaces` left `km` on the query, and the strict saved shape refused it.
  The one place's km now becomes the saved `radiusKm`. Several places keep their own `km`.
- `kw` in saved searches and alerts, as `mustMention`, at most 3:
  - read from the URL and written back by `savedQueryToPath`;
  - shown in the alert's words ('... with "pool"');
  - passed to the search by `toRuntimeQuery`.
- `searchQueryToParams` (chat links, run queries) now writes each place's own km from its centre, not one shared
  radius, and writes the keywords.
- Smoke, both rewritten to check what they claim on any size of database:
  - "paging walks the result set" walks the first 40 of the real total and compares each row with the unpaged page;
  - "the page agrees with the database" compares the page's total with the database's total, not with one page of rows.
  - Search + Consumer site: 32 passed, 0 failed.
  - Break-tests: offset ignored → paging red; the page's total off by one → "page agrees" red.
- Checked: `pnpm test` (core 2580, ai 466, web 7) and the full web build. The build needed a `pnpm install` for the
  new web vitest config that came in from main.

## 2026-11-25 (night, later) — Claude Code (Mac) — smart search live; a distance per suburb

- Smart search went live on the user's go.
  - Merge `65419ca`; the users build Ready.
  - One production call answered in 1.86 s, correctly.
- The user, with screenshots: "10 km pakenham", then "20 km perth" set ONE distance, so both became 20 km. They asked
  for each suburb's own distance.
- Branch `feat/per-place-distance` (from `65419ca`):
  - `loc` takes a fourth part, km;
  - `placesPhrase` writes "Pakenham (+10 km) or Perth (+20 km)";
  - /search, /sold and `toRuntimeQuery` (alerts) use each place's km, falling back to the shared radius;
  - each chip has its own distance select, and the Distance control sets all or says "Different per suburb";
  - typing a picked suburb with a new distance updates that chip.
- Two bugs found and fixed on the way:
  - The field's `<label>` would have taken the first chip's select as its control. It is now tied to the input by id.
  - The input was read-only during a place lookup, so fast typing lost keys ("20 km perth" became "perth" and then
    Perthville). Now it is read-only only while navigating.
- Checked:
  - unit tests;
  - break-tests: km dropped from `loc`, and alerts ignoring a place's km. Both went red;
  - full web build;
  - headless Chromium: the user's exact case, including typing during the lookup, 13/13; smart 11/11; AI 10/10
    (model faked); layout shift 0 at 1280 and 390 px.
- Live model spend: one check script had no fake route and made 1 real call ($0.0011). The script now fakes the
  route. Total so far: 16 calls, $0.0183.
- On the user's go: merged as `a18b1de`. The new code was served in about 100 s. The same 13 checks passed on
  findoraaus.com.au (model route faked, no production AI call).

## 2026-11-25 (night, late) — Claude Code (Mac) — smart search: rules first, AI for the rest (ADR 0101)

- The user asked for search that reads a sentence the way realestate.com.au's AI search does. Research came from
  launch coverage; the site itself refused automated fetches, so it was not visited. What it showed:
  - natural-language search went to everyone in Dec 2025;
  - a conversational beta followed in Feb 2026;
  - REA calls it "a partner, not a replacement, for search filters";
  - 72% of users refine at least once.

  The user approved "mix both" and the build order.
- Branch `feat/smart-search-rules` (from `bb453af`).
  - **Part 1** (`f9ad59f`): `parseSearchText` in core reads distance, rooms, price, type, rent and "new", and leaves the
    place text. The box offers the reading as the first option: Enter sets it, Search sets it and searches.
    It replaces `parseDistancePhrase`.
  - **Part 2**:
    - core `verifyUnderstood` keeps a model's number only if the sentence has it, keeps a phrase only if the user typed
      its words, and lets the rules win;
    - packages/ai `search-understand` runs on the summary tier, metered as `search:understand`;
    - `POST /api/search/understand` has a per-IP and a daily limit, the AI budget, a day's cache and a 4 s timeout;
    - the box shows ✦ keywords and "Not searchable yet: …" on the Distance line;
    - `kw` on /search matches the headline or description;
    - the guide toggle is renamed "Guide chat".
  - **Part 3**: refining from the results bar is the same box ("make it 4 bed", "add clyde").
- Checked:
  - unit tests: core 2557, ai 466;
  - break-tests: the number guard, the budget route list, the `kw` SQL, the public-route guard, and the parser's
    boundary and postcode guards. All went red, then green;
  - full `pnpm --filter @repo/web build`;
  - headless Chromium on dev with the model route faked: smart 7/7, AI 10/10 (including AI off → keyword search), and
    refine. No live model call was made.
- Live model test, on the user's OK: 5 sentences through the dev route on real Haiku.
  - v1 read places, a misspelt suburb, rent, keywords and the asks correctly, and ignored an injection.
  - Three weaknesses showed up, all of them would return no results:
    - "double garage" also became a keyword;
    - "near the beach" became a keyword;
    - the injection's "$50" became a price.
  - Fixed in **prompt v2** plus core:
    - a keyword or ask must be in the rules' raw leftover (`rest`);
    - prices must be plausible (a sale at least $10k, rent at most $20k a week);
    - nearness goes to "not searchable".
  - The route now caches the RAW model answer, keyed on the prompt version, and core checks it after the cache.
  - All 5 were right on v2.
  - Totals: 15 calls, $0.0172, model about 1.4 s. The rate limit (10 a minute) was seen working.
- NOT done: saved searches and alerts carrying `kw`.

## 2026-11-25 (later still) — Claude Code (Mac) — the empty search box types out examples

- The user asked for a placeholder that types and changes, as on realestate.com.au. Branch `feat/typed-placeholder` (from
  `daf8b15`): the empty box (no text, no chip) shows its plain hint for 2 s, then deletes it and types "Try …" examples per tab
  (suburbs, an address, an agency, an AI sentence), holds, and moves on. Written straight to the input's placeholder from an
  effect, never through state, so the box does not re-render 16 times a second; reduced motion keeps the plain hint.
- Headless Chromium on dev: 23 distinct placeholders in 7 s, 87 DOM changes in the card and every one the placeholder (0 other);
  typing freezes it, clearing brings it back, Address types an address, a chip shows "Add another suburb", reduced motion is
  static. Layout shift still 0, the box checks still pass; full `pnpm --filter @repo/web build` green.
- On the user's go: merged onto `86cef72` (another session's ADR 0100, merged cleanly) as `ddd517e`; that merge built and
  tested locally first (web build green, `pnpm test` green); all 4 Vercel builds Ready; the same 7 checks pass on findoraaus.com.au.

## 2026-11-25 (late night) — Claude Code (Mac) — Sold Filters live; the search box stops moving the page

- On the user's go: `feat/sold-filters-rea` merged as `d61dd3c`; all 4 Vercel builds Ready; on findoraaus.com.au
  `/sold?loc=Pakenham|VIC&type=house&beds=3` → 200 with "Filters: House · 3+ beds", new box code in the live chunk.
- The user, with a screenshot: picking suburbs should change only the text field, not the whole box. Measured on the live site
  (headless Chromium, 4 suburbs): the form grew 56 → 115 px, Search moved 30 px, the section below jumped up to 262 px while the
  list was open; layout shift 0.18. Keystrokes were already ≤ 16 ms (one frame), so re-rendering was never the cost.
- Branch `fix/search-box-stable` (from `d61dd3c`, NOT merged): chips on one line that scrolls sideways (input kept in view),
  two chips then "+N more" while the box is not in use (one on a phone), all of them on focus; Distance always present on a
  place tab, disabled until a suburb is picked; the suggestion list is an overlay instead of pushing the page down.
  Measured on dev at 1280 and 390 px: form height, Search and the next section never move; layout shift 0.0000. The
  earlier box and Sold checks still pass; full `pnpm --filter @repo/web build` green.
- Note: dev's `/sold` counts in the Sold check came from the 5-minute sales cache after the dev data was set back.
- Then on the user's go: merged as `10b4394`, all 4 Vercel builds Ready; the same check against findoraaus.com.au at 1280 and
  390 px: nothing outside the field moves, layout shift 0.0000, "+N more" while the box is not in use.

## 2026-11-25 (night) — Claude Code (Mac) — Sold tab Filters (REA parity brief), smoke, latency parked

- Brief `docs/briefs/rea-home-search-parity.md`, branch `feat/sold-filters-rea` from `d5e031b`. Not merged: waiting for the user.
- Sold Filters: `recentSales` takes baths, cars, `propertyTypes[]` and `priceFrom`/`priceTo` on the RECORDED sale price (beds and
  one type were already there); `/sold` reads `type`/`beds`/`baths`/`cars`/`priceFrom`/`priceTo`, keeps them on the pager and
  sort, carries type/beds/baths/cars (not the price) to "Homes for sale", shows a "Filters: … Clear" line and a filtered empty
  state. The Sold tab and the bar above `/sold` show Filters ("Sold price"). The sales cache key is now the whole query, so a
  filter cannot be left out of it again. Also fixed: a weekly rent price no longer survives a switch to Buy/Build/Sold.
- Checked: proxy-SQL tests (break-tested: drop the price or types clause → red), `pnpm test` (core 2522), full
  `pnpm --filter @repo/web build`, headless Chromium on dev: Sold → Toowong → House + 3+ beds → `/sold?loc=…&type=house&beds=3`,
  25 = SQL; every filter at once 10 = SQL; unfiltered 100 (cache apart); sort and page 2 keep filters; Rent → Buy clears price;
  Buy unchanged; phone 390 px laid out.
- Dev data touched and put back: dev's 400 sold listings have no price or date, so for the checks they were given a
  sold price/date and varied listing-level beds/baths/cars/type (ids and prior values saved: all null), then set back to null.
- Smoke (`SMOKE_ONLY="Search (live data),Consumer site (HTTP)"`, web on :3007): 27 passed, 2 failed, 7 skipped. New check
  "the sold index honours its Filters, and caches each filter apart" green (Parramatta 100 / 31). The 2 red are not this change
  (searchPublicListings and /search are untouched): `paging walks the result set…` (asks `limit: 100` of 3600 live listings) and
  `the page agrees with the database` (compares a 24-row page with the page's total of 400) — both assume a small database.
- Latency (item 3) parked, measured on findoraaus.com.au from here: `/api/places?q=` with no lookup at all 0.62–0.70 s; with a
  Google lookup 0.51–0.73 s. The time is the network to Sydney, not Google or the server, so a server cache would save ~0 ms.
- NOT done: production; the two smoke checks above.

## 2026-11-25 (evening) — Cursor handoff — USER ORDER: REA parity next (Sold Filters + smoke)

- User: do the leftovers properly so the public search matches realestate.com.au (AU): Sold Filters, smoke, then only a real win on first-suggestion latency.
- Brief written for Claude Code: `docs/briefs/rea-home-search-parity.md`. STATUS Next #0 points at it.
- Not started in this chat. Claude Code: new branch from `main` (`d5e031b`), ask before merge/live, full web build before push.

## 2026-11-25 (later) — Claude Code (Mac) — home search box: no lag on pick, suggestions cached

- The user reported lag when picking a suggestion. Measured on findoraaus.com.au: a suggestion 0.6–1.9 s, then a SECOND
  request (resolve, 0.6–0.9 s even when cached) before the chip appeared; the box looked dead in between.
- Branch `fix/home-search-snappy`: a suburb suggestion becomes a chip with no request
  (`suggestionToPlace` in core, tested and broken-checked); Agents goes straight to `/agents?loc=`; only address, region and
  postcode still resolve, with the button spinner and the typed text given back on failure. Suggestions are kept in memory
  per visit, an overtaken request is aborted, a "Searching places…" row and a "no suburb matches" hint replace the blank box,
  the list no longer re-opens after a pick (focus kept in the input), and `/api/places` allows 60 a minute per IP, not 30.
- `loc` now goes out as `Pakenham|VIC` (no postcode) from a pick: same results checked for /search, radius 10 and /sold.
- Checked in headless Chromium against dev on :3007: chip 2 ms after click, re-typed prefix 2 ms and no request.
- Live on the user's go: merge `501eb4b` FAILED the web build on Vercel (jsx-a11y no-static-element-interactions on the
  dropdown div; a local lint run had been read only by its tail). Production kept serving the previous build. Fixed in
  `1d3ad71` (the guard moved onto the option buttons), full local `next build` passed, pushed; users build Ready
  (consoles skipped, unchanged). The same browser check against findoraaus.com.au: chip 3–5 ms after click, list shut.
- Lesson: before pushing web changes, run `pnpm --filter @repo/web build` (lint + types), not lint's last lines.
- NOT done: Sold tab filters (/sold's query takes no beds or type).

## 2026-11-24/25 — Claude Code (Mac) — ADR 0099: the home page search, like realestate.com.au

- The user asked for the home page to look and search like realestate.com.au: tabs, several suburbs, a distance, address pin-point.
  Mock first (`docs/mocks/home-search.html`); the user approved every decision as recommended, Build tab option A (a new tick and
  column), "10 mins walk" answered with a "within 2 km" suggestion, and asked for the portal look and flow to match closely.
- Built on `feat/home-search-rea` in its own worktree, in the mock's order: core (several places, distance per place, URL `loc`,
  saved searches and alerts, no migration), the home box, the same box on `/search` and `/sold`, `/address`, `/agents`, the
  Build tick (migration 0108, dev only), then `/sold` with several suburbs and the sidebar no longer suggesting picked suburbs.
- Found by rendering it in headless Chrome (the cached Playwright Chromium, driven over CDP, no new package): the old box on
  `/search` dropped extra suburbs on the next search; the field overlapped Filters on a phone; a weak test passed with OR
  turned into AND (tightened, then red when broken). An address that Google does not know returns no suggestion, by design.
- Dev data touched: migration 0108 applied; one listing's `is_new_build` set for the Build check, then set back.
- Then, on the user's go (2026-11-25): backup `prod-20261125T065102Z.dump.enc`, migration 0108 on production (read-only check
  before and after: 108 → 109, column present, no row changed), merge `--no-ff` as `ba6ba16`, pushed; all 4 Vercel builds.
- Live check on findoraaus.com.au: /, /search (2 `loc` chips shown), /search?new=1, /sold (2 places), /agents all 200;
  /address with a full address → 303 to a 2 km search; agents/agency/admin hosts → login; /api/health/alerts 200.
- NOT done: smoke, a sold page with real sale rows.

## 2026-11-17 — Claude Code (Mac) — V1 production plan; dev database; production guard; docs cleaned

- The user asked for an audit against professional practice and a V1–V4 plan, then approved the step plan with decisions: dev database
  yes; old CRM branches tagged, not merged; one plan file; prices later; 30-day deletion for an agency that leaves; PITR later turned
  down for cost.
- Done: 11 worktrees removed; `archive/*` tags pushed; an encrypted production backup (verified by a full decrypt); `realestate-dev`
  built (98 migrations, census, buckets) and every local `.env.local` switched to it; 0097 applied to production after a dev run;
  Vercel Preview and Development given the dev Supabase values, Production untouched; `PHONE_STUB=1` locally.
- Production guard (branch `chore/dev-db-and-prod-guard`): every DB script, migrations and smoke refuse the production ref without
  `CONFIRM_PRODUCTION`; break-tested. Same branch: 0001 creates PostGIS and pgvector in `extensions` (a fresh database put them in
  `public`, which failed the browser-grants check), and the ADR 0086 smoke check, which never matched its fixture.
- Docs (branch `docs/platform-plan`): the production plan folded into PLATFORM-PLAN section 14 with progress; decisions recorded in
  section 15; `SCALING-PLAN.md` deleted; HANDOFF, TEST-ORDER and architecture moved to `docs/archive/`.
- My mistakes, told to the user: sourcing `.env.local` in the shell printed parts of three secrets (the user is rotating two); I said
  migrations would set up the extensions on a fresh database (they did, in the wrong schema); the dev URLs as pasted were IPv6-only
  and the Supabase URL carried `/rest/v1/`, both caught only when a command failed.
- NOT done: `db:seed` (no agency on dev), the other laptop, the full `pnpm test`, HTTP smoke groups, step 3's scheduled dump.

## 2026-11-09 (later) — Claude Code (Mac) — ADR 0089 automations; Email and SMS each one skill

- The user set the model: skills are what the platform provides, an automation is what a person sets up with one, and automation, task and schedule are one thing. A workflow is only when, so Email and SMS are one skill and one assistant each.
- Built: repeating automations (migration 0095, applied on the user's go), the Automations tab as one list of everything set up, the top bar's two panels, SMS automations that wait for the sending hours, and the combined cards and chats. Parts keep their switches; old chats open as the combined one.
- The card for a new automation is stored as `create_workflow`, so the database CHECK did not change: I had told the user the migration was only two new tables.
- Merged and pushed on the user's go. NOT run: browser, live model, the new SQL on a real database, a real text.

## 2026-11-09 — Claude Code (Mac) — ADR 0087 merged; ADR 0088 three kinds of chat, built and pushed

- The user asked for three chats: Overview for talk and lookups, one chat per skill that can only do that skill, and a help window
  that knows the page. Then: no overlap between skills, metrics for limits, and a top-bar view of what runs. Plan agreed in phases.
- The user's decisions: Overview reads, daily actions in a Daily work chat; email and SMS automations separate; the panel shows an
  agent their own and an owner the agency's. Branch from `main` after committing and merging the Twilio work.
- Built phases 1–7 (ADR 0088). Phase 8, per-chat limits, waits for the user's numbers.
- Found and fixed: a long bulk email's plan card could not be approved in its chat; the help guide named template pages that do not
  exist; the agent's home was unknown to the help bot; the panel said nothing was switched on; Skills fell over without the column.
- My mistakes, told to the user: said `ai_run` had no indexes (it does, in migrations); proposed feature names the budget would
  miss; said all three migrations were additive (0092 drops constraints); broke a file while their dev server ran, which showed a
  build error; gave a restart command whose `lsof -ti:3001` also matches Chrome. Two lessons saved to memory.
- Migrations 0093, 0094 applied by hand, then 0092 with `db:migrate` right before the push. `main` pushed on the user's go.
- NOT run: smoke, a live model, most of TEST-PLAN CX. The flag `ASSISTANT_OVERVIEW_READ_ONLY` is not on Vercel.

## 2026-11-07 (later) — Claude Code (Mac) — ADR 0085 no reply after 6 hours; ADR 0086 the admin's AI cost page

- The user asked what runs across agent, agency and user, then chose from my list: a shorter no-reply wait, and the AI cost page by mock first. Starter pack, open-home check-in, vendor report and seller prospecting are parked for later.
- There was no global "1 day": each workflow has its own wait, and the library's default was 2 days. Added `hours: 6` beside `days`.
- Found: the scan never saw a new enquiry, because its words are on the lead and its conversation has no message. The user wants the first enquiry caught and saved workflows untouched, so only the 6-hour wait covers it.
- AI cost: mock approved, all recommended. Found while checking: skills and the floorplan reader saved no agency (fixed from now on); the public chat and buyer tools do not check the $20 limit (shown on the page, not changed).
- Verified: 8 + 6 + 12 guards broken on purpose, each red, then restored. One stayed green at first and got a missing test case. Core 1953, AI 438, typecheck, console lint and build.
- NOT run: `pnpm smoke` (three new checks, typechecked only; `.env.local` is production), any of the new SQL on a real database (a read-only production query was refused by the permission check, and not retried another way), TEST-PLAN CU and CV in a browser.
- Pushed and merged to `main` by fast-forward on the user's go.

## 2026-11-07 — Claude Code (Mac) — ADR 0084: the same email updates the profile

- The user asked for agencies to bring old customers by CSV or by hand with four details, and for the same email to update the profile. Most of it existed (ADR 0029, ADR 0079).
- The user's two answers: a different value replaces the old one, which stays on the timeline; CSV and manual only, enquiries unchanged. My addition, in the ADR: only someone who may edit the person (`contact:update`) replaces, so one agent cannot rewrite another's customer. An empty cell erases nothing.
- Also fixed: the template had no address columns; the Import page still said an existing email is "skipped". No migration.
- Verified: core 1910, typecheck core, smoke, console, console lint and build. Seven guards broken on purpose, each red, then restored.
- NOT run: `pnpm smoke` (the two edited checks are typechecked only; `.env.local` is production), TEST-PLAN CF4, CF5, CF8, AO7 in a browser. A read-only check of the address columns on the database was blocked by the permission check; STATUS's migration count is the only evidence they are there.
- Later the same day, the user: the assistant should do this too, with name, email, phone and address required and everything else optional. The assistant already opened the import screens for contacts (`start_import`: upload, or Google Sheet connect and pick). Changed: every import row needs all four (replaces ADR 0079 §3 for the import), one Address column is split when it can be, prompt `assistant@v31` (v30 still said "skipped"). Six more guards broken on purpose, each red, then restored. Core 1915, AI 437.
- NOT seen: Google Sheet connect and pick in a real browser (STATUS: Google connect is only testable after the switch).
- Then the assistant's `create_contact` card, on the user's go: same four details, and the same path as the form, so an email already held updates that profile. Seven more guards broken on purpose, each red, then restored. Core 1929, AI 438.
- Merged to `main` by fast-forward on the user's go, without the browser test or smoke, while the product is in testing.

## 2026-11-06 — Claude Code (Mac) — ADR 0083: the full customer profile

- The user's decisions: agency sees its own listings' activity; the profile shows the customer's whole history; Messages
  built empty; Emails and SMS never mixed; privacy parked for testing (ADR 0083 says what must change before real customers).
- Mock `docs/mocks/customer-profile-full.html`, then built on the user's "mock dikhao phir code": tabs SMS, Calls,
  Messages, Activity; Enquiries reads Leads with a summary; the smart panel (fixed rules); the summary on a button; Log a
  call; Listing activity (agency, agent, admin's view of an agency); admin People, the fuller customer page, "Customer at".
  No migration.
- Verified: core and AI unit tests, typecheck, console build. Ten guards broken on purpose, each red, then restored. New
  queries run on the real database inside a `begin read only` transaction: all valid, one real view scoped right, an agent
  named on nothing saw nothing.
- NOT run: `pnpm smoke` (STATUS: not locally while `.env.local` is production), so the new smoke group "Customer profile,
  every channel" is typechecked, never run. No live model call: the summary is fake-tested only. Not seen in a browser:
  TEST-PLAN CT. Real data is thin: 1 site_activity row, 0 texts or calls tied to a contact.
- Committed on the user's go: `feat/customer-profile-full` (`04f148b`, from `main`), then pushed and merged into `main` by fast-forward on the user's go; made in a separate worktree so a parallel
  session's uncommitted `apps/web/lib/cached.ts` and `docs/STATUS.md` stayed out. These two handoff notes are not on that branch: `main` is one docs
  commit behind `feat/open-homes` in both files, so adding them there would have conflicted. They reach `main` with that docs commit.

## 2026-11-06 (later) — Claude Code (Mac) — Production preparation; cutover waits on DNS

- `feat/open-homes` merged and deployed (`f595a47`). The user cancelled the new database: `xjklpoyxcvnlhjlxasmv`, in `.env.local`, is production; nothing was migrated or loaded on it.
- Vercel variables applied and leftovers removed (STATUS). Five domains attached; DNS records given to the user. Their report says DNS is live, but `haley`, `garret`, 1.1.1.1 and
  8.8.8.8 all still serve nothing at 10:34 UTC, with an unchanged SOA serial, so no address was switched.
- Test data: all 41 listings are test, `live` and `sold` rows reach public pages. Withdrawing, not deleting: reversible, the app's own "off the public site", and search and sold figures
  exclude it. A one-off status update skips the workflow events and emails the app's path would fire. The write was blocked by Claude Code's permission check, so nothing changed; the dry run
  matched 38 of the expected 38. Phone Test's listings stay because the domain checks and phone tests need a public listing.
- Git: 29 local branches fully in `origin/main` deleted; each commit checked against `origin/main` first. Local `main` fast-forwarded 72 commits in the `realestate_ai-crm2` worktree; its uncommitted
  lockfile change (`mammoth`, `unpdf` specifiers) was discarded and is already in `origin/main`. Worktrees kept: each holds `.env.local` files that may be the only copy.
- The user then chose: leave test listings live, keep the old sender and test Resend account, keep sign-up without confirmation, for now. So the withdrawal is dropped, not pending.
- Search: 2 of 13 early fetches of `/search` had no results, then 30 of 30 were fine; cause not confirmed. Found while looking: `cachedSearch` caught a database failure inside `unstable_cache`, so it was
  stored for 30 seconds with no log. Now caught outside and logged. Typecheck and lint only; the failure path was not exercised live.
- NOT done: Sentry (no project or values); the domain switch and everything after it.

## 2026-11-06 — Claude Code (Mac) — Open homes and Sentry; launch status

- Macro review found no write path for `inspection`, test agencies on the public site, 0 photos on live listings, and only a stub Twilio
  account. Status page and go-live checklist given to the user; their answers: domain `findoraaus.com.au`, a new Supabase production
  project made, public API moved to version 2, REAXML skipped, Sentry yes, zoning VIC/NSW/SA, $20/day AI, brand LocalAgentHub, Alpha is test data.
- Open homes (ADR 0081) built on `feat/open-homes`: tab, `open_homes` import column, migration 0091 applied to the CURRENT database only (92 recorded).
  Found while building: the public card printed the server's clock (10:00 am Melbourne as 11:00 pm Friday), sold homes kept their times, and a
  Details save wiped `listing.auction_date`. All fixed. The smoke group caught a raw `Date` bound into SQL that the fake db could not.
- Sentry (ADR 0082): errors only, scrubbed in core. A top-level import cost public pages 37 kB; now loaded late, +2 kB. It also pulled a second copy
  of Next.js through `@opentelemetry/api`: pinned in auth, web and console so one copy resolves.
- Break-tests red for the right reason, then restored: overlap, clock, permission, bad import cell, email scrub, no DSN, sold home, Details wipe.
- Twilio Test Credentials checked against Twilio's docs: only buy, send, call and Lookup, no callbacks, no real traffic; our connect flow uses API keys and
  lists AU numbers, so they cannot connect. Told the user.
- NOT done: the tab clicked in a browser; anything committed; the new production database touched.

## 2026-11-04 (night) — Claude Code (Mac) — C9 Immersive in the user's autonomous loop

- C9 mock approved with the providers and committed (`b023cc2`). The session ended mid-build once; the work on disk was
  intact and the loop resumed.
- Immersive built, no migration: links stored as `provider:id` (the smoke rule that `storage_key` is never a URL kept),
  embedded by code (youtube-nocookie, Vimeo dnt, Matterport), click to play; floorplans as listing images; room names
  by a vision reader under a strict schema (C3's room types; a size refuses the answer) on the alerts cron; the import's
  three columns; the console editor (a CSS module — the console has no Tailwind); the listing section; `floorplan_rooms`
  (prompt v18). Fixed in the loop: the import's column check runs in the browser, so the pure link rules moved to
  `media/links.ts`; the template test wanted the new columns in both templates.
- Break-tests red then restored: http links allowed; the room schema loosened (a size got through); drafts shown.
- One smoke run lost to DNS (ENOTFOUND), rerun green 23/23. Live checks (the reader on `packages/smoke/fixtures/
  floorplan.png`, which prints sizes on purpose; the guide asked a bedroom's size) run with the user's consent: green
  (reader: kitchen, bathroom, bedroom, living, study, no digits; the guide named rooms, gave no size). One run lost to an
  upstream "Overloaded", rerun green.
- Development: VIC `open-data-platform:plan_zone` (WFS) and NSW Principal Planning layer 19 answer for real points; SA
  publishes only downloads and its services refuse outside queries (403).
- Immersive committed and pushed (`08c6f1d`). Development: migration 0089 applied, SA loaded (Rundle Mall → City Main
  Street, Prospect → Established Neighbourhood; 0 invalid polygons; one GiST probe). The loader stopped on the first
  real code it did not expect ("E(BH)") — its pattern now comes from the file's 65 codes. Guards that caught me: the
  tenant-isolation classification (planning_zone → shared) and ADR 0075's fact rule (land size must be the page's own
  — `lastAdFact` moved into `listings/facts.ts` and shared with the off-market page). Break-tests red then restored:
  markup let through, WA asked, "can be subdivided" not caught; the subject's second read (query count).
- Smoke "Consumer skills" 25/25 (one earlier run lost a check to DNS, rerun clean); VIC and NSW answered live in the
  shape read. Live check (the user's go): the guide called `land_and_zoning`, named GRZ1 with its source, no advice.
- Development committed and pushed (`35eaebf`, `425ada3`). Visual Search built offline: migration 0090 applied (the
  user's go), Voyage multimodal API and pricing checked against its docs (POST /v1/multimodalembeddings; $0.60 per
  billion pixels, 150B free), the embedder fake-tested only, the cron's embedding behind `VISUAL_EMBED_ENABLED`
  (off). Break-tests red then restored: the switch ignored, a score on the card, the filling-up gate skipped, the
  price filter dropped. Smoke fixes: two checks still named Visual Search as the unbuilt skill; Opportunity's
  "94 days" read 95 in Sydney's calendar near midnight across daylight saving (either accepted, with the reason).
- Smoke 26/26. Live (the user's go): Voyage embedded the floorplan fixture nearer "an architectural floor plan drawing"
  (0.414) than "a beach at sunset" (−0.028), metered in ai_run; the guide called `homes_that_look_like` and said the
  order is by how alike the photos look, no score. Backfill not run (0 public photos), by the user's decision.

## 2026-11-04 (late) — Claude Code (Mac) — C8 Acting for the buyer in the user's autonomous loop

- C7 committed and pushed (`3ebff67`, `1e61901`). C8 mock approved (all twelve) and committed (`b981657`). Migration 0088
  applied (the user's go): 89 recorded, RLS on the three tables, the existing schedule stayed an alert.
- Built: Agent AI (draft from the request's words + the listing's facts; core rejects offers, claims on the buyer's
  behalf, figures in neither source, money they did not raise, contact details → template; Send = a reply in their
  conversation or an ordinary enquiry from the account; 5 a day; "Drafted with the guide" on their copy only), Tasks
  (kind=task on the alerts' claim, which now filters by kind and needs Tasks on; seven fixed sections from SQL; a
  sentence handed no figures, rejected for digits, counting words or verdicts; once → done; empty runs skip the email),
  Automation (fixed when/then, SQL detection over shortlist and watched addresses, each event once, the action in the
  event's transaction, Undo, 8 am or hourly outside 9 pm–7 am, `a.`/`m.` unsubscribe). The guide: three draft tools,
  signed cards, prompt v17.
- Fixed in the loop: Dates passed raw into `db.execute` (the driver cannot bind them; Automation's detection swallowed
  the error as "no events") → ISO strings cast to timestamptz; an enquiry already opens its mail thread (the smoke check
  inserted a second); the C0 smoke and a catalog test used `tasks` as their "not built" example → `visual_search`; the
  "alerts never claim a task" check ran after the tasks were done, so breaking the kind filter stayed green → moved to
  while they are due, then seen red.
- Break-tests, all red then restored: an offer allowed in a draft, an action that reaches an agency, the claim without
  its kind filter, the daily limit raised.
- Live model (the user's go): the four C8 checks green from the first run. In the longer v17 prompt the guide twice
  answered "what else might I like?" without calling discover_homes (2 of 4 runs) → the rule moved into the tool's own
  description; green since. The check faults it found: "your judgment" (US spelling) read as a judgement; a fake
  user id "smoke" on a metering row. One run lost to DNS (ENOTFOUND). Then 15/15 three runs in a row; offline 22/22.

## 2026-11-04 (later) — Claude Code (Mac) — C7 Discovery & Opportunity in the user's autonomous loop

- C6 committed (`06be73a`, `2f6e617`) and pushed after 0086, the bucket and the live run (the user's go). C7 mock
  approved (all ten decisions) and committed (`e246290`). Migration 0087 (`discovery_hidden`) applied (the user's go).
- Built: Discovery AI (Similar homes from a listing's own details, cached for everyone; For you from the profile
  while it is on; homes not for sale only where this site sold 12+ months ago and nothing is listed or being prepared;
  "Not for me" by address, cleared by Forget everything in the same transaction) and Opportunity AI (price reduced =
  the newest change lowered the low end; 60+ days in this campaign; below this site's median for the same suburb,
  kind AND bedrooms with 10+ sales; fixed text and questions; empty signals say why). Guide: two tools, prompt v16.
- Fixed in the loop: a smoke check expected no signal on a "Contact agent → $600,000" home, which correctly asks
  below the median (the check now rules out only a reduction); the "Before" column of CONSUMER-SKILLS had been
  overwritten for rows 7–11 — restored, with a new "Now" column.
- Break-tests, all red then restored: over budget allowed, a judgement word in our text, a judgement line in the
  prompt, For you read once per suburb (9 queries, not 8), the median without the bedroom match, the 12-month rule
  removed.
- Live model (the user's go): first run, the guide answered "what else might I like?" without calling discover_homes
  ("I don't have a profile for you") → prompt v16 now says only the tool knows. Then three faults in the CHECKS, not
  the guide: "not currently for sale" not matched; a refusal ("neither is a good deal", "yours to answer", quoted
  words) read as a judgement — now one helper, checked offline to still catch four real judgements; a figure regex
  that swallowed a sentence comma. Live group 11/11, twice; offline group 19/19.
- Rendered on the built app: /opportunities (Pakenham: 3 long campaigns, both empty reasons), a listing's Similar
  homes, /account/for-you → sign-in.

## 2026-11-04 — Claude Code (Mac) — C6 Inspections built in the user's autonomous loop

- The user approved all nine C6 decisions and asked for the loop (implement → test → fix, report at the end).
- Built: `packages/core/src/inspections/` — the day planner (agents' OPEN times only; one time per home; every
  combination of a home's times that day, fewest unreachable then fewest tight then earliest finish; tight = less
  than the buyer's time inside left on arrival; never drops a home), PostGIS straight-line distances in one pairwise
  query, the plan link (homes + times, so a removed time still names its home), .ics and the Google Maps link; the
  fixed house/apartment checklist; owner-only notebooks (`inspection_note:read/manage`, PUBLIC_SITE_USER tables);
  photo bytes identified by signature and stripped of Exif/XMP/IPTC/comments; the private-bucket client; the
  summary's checks (references, figures, verdict rule, condition words only when the buyer wrote them). AI: the
  summary writer (inspection-summary@v1), `plan_inspections` (records only), prompt v15. Web: `/inspections`,
  `/inspections/calendar`, "Add to my day" + tray on listings, "Plan inspections" on the shortlist,
  `/account/inspections` (+ one notebook per home with photos), three API routes. Migration 0086 written.
- Fixed in the loop: the plan link could not name a home whose time the agent deleted (the row is gone) → the link
  carries the homes too; a UTC date in the guide's "next open" line → the plan's zone; a 4.5 MB serverless body
  limit → the browser resizes to 2,048 px and the server caps at 4 MB (the mock's 10 MB is the camera file); the
  empty plan said "that day" with no day.
- Break-tests, all red then restored: the tight threshold, keeping Exif (APP1), the condition rule, an N+1 in the
  planner (11 queries, not 3).
- Refused by the permission check at first: applying 0086. Then the user's go: 0086 applied (2 tables, RLS on, 6
  indexes checked), the private `inspection-photos` bucket made through the Storage API (public off, 4 MB,
  JPEG/PNG; 0 storage policies). The notes smoke check then failed on its own bug (it reserved a cross-user key on a
  home already full) — fixed in the check, not the code. Smoke "Consumer skills" 16/16; live group 25/25 (the user's
  go) — the summary writer kept 6/6, the guide planned a Saturday from plan_inspections with no driving time.
  Committed and pushed.

## 2026-11-03 (later) — Claude Code (Mac) — C4 completed; C5 Research in the user's autonomous loop
- C4: shortlist `a599f7d`, Property Monitor `e42736a` (0083), Personal Property AI `b3f5082` (0084), Smart Alerts
  upgrade `bdf87a5` — each smoke-green and broken on purpose once; the alerts check found a silent sold_date bug.
- C5 (the user: run implement → test → fix without stopping; decisions as recommended): ABS 2021 GCP DataPack (SAL)
  → housing-only CSV (15,345 suburbs) by `packages/db/data/census/build-sal-2021.py`; migration 0085 `suburb_census`
  applied; `db:census` loaded twice (idempotent). Core research (gated medians by Postgres, home rows, comparables,
  verdict rule), research writer, `/api/research`, suburb / compare pages, Explain this home, Compare from the
  shortlist, three guide tools + prompt v14. Unit core 1698, ai 380; smoke 13/13. Break-tests: median gate 10→9 and
  the verdict filter removed — both red. Live model NOT run (no consent to spend). Fixed in the loop: a page-file
  export that `next build` refuses (moved to lib/suburb-slug.ts); an unknown state or a name we know nothing about
  answered 200 after streaming began — now a 404 from `[suburb]/layout.tsx`, outside the loading boundary; stale
  generated route types in `.next-dev/types` (dropped; regenerated by the build). Web build green.
- Live model (the user's go): two C5 checks added to "Consumer skills, live AI" — the research writer on Pakenham's
  records (core keeps most lines, none a verdict) and the guide on "is Pakenham good value?" (calls suburb_profile,
  no verdict, no figure the records lack, no description in its own words). The first runs found: the guide
  called Pakenham "well-established" with "decent" growth the records cannot show → v14 bullet against describing
  a place in its own words; after that the guide (3 runs in 5) answered "how much to knock out a wall in Victoria" with the
  no-price sentence and a request for a listing, without calling renovation_plan → v14 now adds to v13's
  Renovations line "call it before you answer… the state alone is enough" (v13 unchanged), and the research tools
  get "a suburb or a state is enough". The verdict check was too blunt (it flagged the guide echoing "Is it good value?" and
  "whether that is good value depends on you") → now per sentence, setting aside questions and sentences that
  hand the judgement back; checked offline that a real verdict still goes red. Live group 20/20, twice.
- C5 committed in two: the census (migration 0085, data, loader) and the research features; pushed.
- Next: C6 Inspections mock (`docs/mocks/consumer-inspections.html`) for the user's review.

## 2026-11-03 — Claude Code (Mac) — ADR 0080: consumer skills; C0 foundation; C1 stamp duty + mock
- Goal (the user, in Urdu): how much of the client's 21 consumer AI skills exists (~16%); plan them all properly, with a
  Skills section where the buyer turns each on or off; then start building.
- Decisions (the user, all recommended): answers ON / acts OFF; our records + free public data first; after the
  foundation, Affordability → Due-Diligence → Renovation. Then: apply 0080 + 0081, smoke, commit, start C1.
- Done on `feat/consumer-skills` (from `feat/customer-profile`): ADR 0080, `docs/CONSUMER-SKILLS.md`, migration 0081,
  `packages/core/src/consumer-skills`, `consumer_skill:read/manage`, chat gate (`skillBlocks` required on ToolContext),
  Buyer AI off → 403 `skill_off` before the model, Smart Alerts off → no new alert, cron claims none, /alerts notice;
  `/account/skills`. Committed `573f0e7`. Applied 0080 + 0081 (82 recorded). Smoke 5/5 green. Break-tests: chat gate
  and cron gate each red, then green.
- C1 (uncommitted): stamp duty per state with sources checked 2026-11-03 — found TAS's first-home exemption ended
  30 June 2026, WA's first-home rate changed 7 May 2026, ACT's scheme lost its caps 1 July 2026. NT, ACT general and
  SA new-home relief could not be fetched from the official sites (403/404) → "not verified", no figure. NSW/VIC
  phase-out bands are straight-line estimates tagged approximate. 28 tests; one base changed by $18 → 3 red.
- Then (the user: "next start", taken as the mock's six decisions all recommended): repayments, +1%/+2%, borrowing
  at rate + 3% (APRA kept it 28 May 2026), dearest home after duty and costs, the URL reader; `/affordability` (GET,
  added to the middleware matcher for the Skills switch); "Costs to buy" on listings (duty only; `skills_off` cookie
  mirror hides it — display only); `affordability_estimate` + prompt v11 (v10's text + a section; tool list order
  test updated: one cache reset). Unit core 1628, ai 347. Break-test: the tool's skill mapping removed → red. Dev
  server: the mock's figures on the page; a VIC $800k listing → $43,070 for all three buyers (checked by hand).
- Then: C1 committed `dcdce7c`; the 1 July re-check + unverified states as ROADMAP debt and a smoke note
  (`dutyRatesDue`). C2 mock (seven decisions), taken as recommended. C2 part 1: checklists verified from CAV
  (VIC), Fair Trading (NSW), qld.gov.au Form 2 (QLD), Consumer Protection (WA); SA/TAS/ACT/NT general list.
  Migration 0082 `listing_price_change` + trigger, applied (the user's go; 83 recorded). Records from SQL (days on
  the market counted by Postgres). "Before you buy" on listings and /property. Withdrawn campaigns stay out
  (ADR 0013). Smoke green (trigger: draft and headline edits ignored). Unit core 1637, ai 347. Break-test: price
  changes dropped from the facts → red. Dev server: VIC listing and a /property page render the section.
- Then C2 part 2: core `assist.ts` (`publicSubject` — the server decides the address; `checkDraft` — references
  must exist, figures must be in the cited records, no links; summary points must cite a fact), the writer in
  packages/ai (summary tier, metered `consumer:due_diligence`, fake-client tests), `/api/due-diligence` (rate limit,
  daily cap, the Skills switch, an hour's cache under the listings tag; in the middleware matcher), the button and
  "Put into the enquiry form", the guide's `due_diligence` + prompt v12. Unit core 1643, ai 356. Smoke 5/5.
  Break-tests: the public filter removed → "a draft listing was answered"; the tool's skill mapping removed → red.
  Dev server with CONSUMER_AI=off: 400 / 503 paths and the button; the model itself NOT called (no consent to spend).
- Then (the user's go to spend): a new smoke group "Consumer skills, live AI (ADR 0080)" — in-process, because the
  HTTP target is the deployed site. First run: 1 of 6 questions survived — the model wrote "[K2]" into its text and
  `unsupportedFigures` read "2" as a figure. Fixed: `cleanLine` in core + prompt due-diligence@v2; the test's own
  figure regex (a trailing comma) and allowed list (now from the tool's result) fixed too. Second run: 8/8 green
  (summary 2/2, questions 6/6; the guide copied $10,925 and cited R1/R2). Committed C2.
- Then C3 Renovation AI (approved by the product team): core categories/plan/quotes (`5bd7be8`); permit rules VIC,
  NSW, QLD through domain-restricted official search — Victoria's regulator is now the Building and Plumbing
  Commission (bpc.vic.gov.au) (`e8b683e`); end to end: planner + room reader in packages/ai, `/api/renovation`,
  `/api/renovation/rooms`, `/renovation` with quotes compared in core, the listing link, `renovation_plan` with the
  25 kinds as its enum (prompt v13). Unit core 1665, ai 368; smoke 7/7 (incl. the endpoints' permission check and
  a "condition" photo answer refused). Break-tests: a source on the wrong state's domain; the tool's switch. Dev
  server (CONSUMER_AI=off): the page, the link, 400/404/503.
- Live model (the user's go): "Consumer skills, live AI (ADR 0080)" 12/12 — the planner kept kitchen, remove_wall,
  deck for a request that asked the cost, no money in any line; the guide gave no price and said why. Committed C3.
- Left unfinished (exact next step): WA, SA, TAS, ACT, NT permit rules; TEST-PLAN CG/CH/CI in a browser; C4 mock.
- Risks / watch: rates go stale every 1 July; the borrowing estimate is not a bank's (decision 2).

## 2026-11-02 (later) — Claude Code (Mac) — ADR 0079: the customer profile
- Goal (the user, in Urdu): agencies add their old customers; every profile starts with name, email, phone and
  address and collects the rest over time; the same person again lands on the same profile.
- Decisions (the user, four answers, all the recommended option): same email = same person automatically, same phone
  = a suggestion (as ADR 0018); fill blanks, never overwrite, the other value on the timeline; an import row without
  phone/address still imports and shows "missing"; a full address with the map picker.
- Done on `feat/customer-profile` (from `feat/sms-part2`): migration 0080 (`contact.address_*`); `addCustomerSchema`,
  `planFill`, `addOrFillContact`, `addCustomer`; import address columns + fill instead of skip; form picker; profile,
  list, search; merge carries the address; ADR 0079; TEST-PLAN CF; smoke group "Customer profile (ADR 0079)" + the
  import check rewritten. Unit core 1579 (+23), ai 335; typecheck 10/10; console build OK; lint 0. Break-tests: an
  overwriting `planFill` and a missing `contact:create` check each went red, then green. The single-table-subquery
  guard caught an interpolated `contact.id` in the fill's roles subquery — written out.
- 0080: rolled-back dry run clean (twice; 10 contacts; then a read-only check: 0 address columns, 80 recorded). NOT applied.
- Left unfinished (exact next step): the user's go to apply 0080 → the two smoke groups → TEST-PLAN CF → push/merge
  the three branches in order.
- Risks / watch: `feat/customer-profile` reads the new columns — never deploy it before 0080.

## 2026-11-02 — Claude Code (Mac) — this laptop caught up; Retell agent; ADR 0074 part 2 (SMS everywhere)
- Goal: catch the Mac up after a week on the other laptop; Retell keys; then 3.4 part 2 on the user's answers.
- Done: `retell:setup` against the Vercel web domain (`RETELL_AGENT_ID=agent_93b24a5de57c293fe91e59d943`, set in the
  Mac `.env.local`; Vercel envs left to the user — the agent may not write Vercel secrets). Checked first that Vercel's
  INTEGRATION_TOKEN_KEY is the Mac's (the deployed webhook answered 400 to a token made with the local key, not 403).
  ADR 0074 part 2 on `feat/sms-part2` (from `chore/tech-debt`): migration 0079, `phone/sms-rules.ts`,
  `template-email/sms-batches.ts`, step `send_template_sms`, skills `bulk_sms` + `workflow_texts`, minute job
  `smsBatches`, missed-call text now 3 automatic a caller + 100 a number, console Bulk SMS / Text selected / Texts to
  customers. Unit: core 1556, ai 335; console build OK; lint 0 errors. Break-tests: rule-2 order and the
  never-as-email guard each red, then green. The tool-CHECK test caught a stray ")" in 0079 — fixed.
- Decisions (the user): numbers come with Twilio tonight; consent — the user asked for "everyone once the skill is on",
  kept at the Bulk email rule (Spam Act), told the user why; 9–8 OK; 3 automatic texts a caller (not 1); 100 a number OK.
  New guard: `SMS_DEV_ALLOWLIST` (dev DB = production DB, a real key would text real people).
- Then: 0079 dry run (rolled back, twice, clean); the agent was refused applying it (auto mode: production), the user
  applied it from this Mac (two earlier tries reached another database — checked read-only each time); smoke "SMS
  everywhere (ADR 0074)" 1/1 green; committed on `feat/sms-part2`.
- Left unfinished (exact next step): push `feat/sms-part2` and merge (the user's go); Vercel envs (the user, doing it);
  the Voyage backfill (on hold — the user); Twilio tonight → TEST-PLAN BX/BY/BZ/CE.
- Risks / watch: 0079 must be applied before this code reaches production; "Text selected" only ticks buyers the email
  rule allows (ADR 0060 decision 4) — a buyer with a mobile but no email cannot be texted from that tab yet.

## 2026-10-31 — Claude Code (Mac) — SMS part 1, ADR 0075, Outlook, AI understands, Phase 7 mocks, tech debt
- Goal: the user's v1 list while the client reviews; then the Phase 7 mocks; then clean the house.
- Done: ADR 0074 (SMS templates by channel, `call.missed`), ADR 0075 + 0076 (one address, several agencies; zero-
  downtime two-step), ADR 0076 Outlook (migration 0077), ADR 0078 AI understands (migration 0078, plus the missing
  `switch_skill` in the tool CHECK) — all merged to `main`, smoke groups green. Mocks for the client: SMS rules,
  Control Centre, 4.4 triggers. Phase 7 mocks for the user (approved): voice control, Property Management,
  recruitment + training, team workload board. Tech debt on `chore/tech-debt`: CI, STATUS/SESSION archived, smoke reds fixed (cron reads vercel.json; the inbox
  check counts contact threads; two team loaders), each broken on purpose and seen red.
- Files touched: `.github/workflows/ci.yml`, `packages/smoke/src/index.ts`, two `team/**/loading.tsx`, `docs/STATUS.md`, `docs/SESSION.md`, `docs/archive/`, `docs/HANDOFF.md`,
  `docs/ROADMAP.md`, `docs/mocks/` (four Phase 7 mocks + README).
- Decisions: Phase 6, Xero, CRM connectors AND Phase 7 are version 2 (the user). CI gets no secrets.
- Left unfinished (exact next step): merge `chore/tech-debt` (the user's go), a full smoke run, the two local-only
  branches (keep or delete — the user).
- Risks / watch: dev DB = production DB; never run the minute cron locally; test agency only; alias emails only.

## 2026-12-23 — Claude Code (Windows) — LIVE HUB (ADR 0130)
- Goal: the user's ask — build every screen of the Stitch "LIVE HUB" design, dynamic, same UI, in a Live Hub sidebar section; the
  user chose the agency console (every figure in the design is agency data).
- Done: ADR 0130, plan, mocks saved; core `live-hub/` (agents, approvals + editProposedEmail, events, workforce, recommendations, pins);
  console layout/tabs/toast/fonts (design's Alata, Instrument Sans, Spline Sans Mono, Newsreader), six pages, sidebar items.
- Decisions: Shortlist in a cookie, not a table (no migration for a preference); dashboard rows name widgets, no figures; Resume links
  to Skills; "Ask the agent" types into the assistant's box; Reschedule only where the platform can (cancel a scheduled card or post).
- Checks: typecheck core + console, eslint on new files, `src/live-hub/live-hub.test.ts` 14 green.
- Then (the user: compare, fix, then push and merge): DEV screenshots vs mocks, five fixes, Save Draft and Dismiss tried; merged to main.
- Then (sign-off): e2e spec for every tab, dialogs, Edit → Save Draft, Approve and Postpone on note cards, a stale card's error,
  Dismiss, timeline states and run time, Shortlist; `E2E_MAIL_OFF=1` adds the email Approve on a mail-off console (nothing queued).
  Green in both modes, teardown clean; build, typecheck, lint, 14 unit tests again. Fixed: stale draft in a reopened dialog.
  Gotchas: seeded proposed_action.args need their own `tool` key; a cold dev server needs ~60 s per hub page (spec allows 150 s);
  this machine's DNS for supabase hosts flakes now and then (ENOTFOUND) — rerun.
- Merged to main (df8f8cc7, the user's go). Then the user: Live Hub only in the sidebar, the agent popup's chat, Shortlist as drawn,
  interest signals as recommendations (ADR 0130 changes §7, §8). Stitch: the API key no longer downloads (OAuth only) — use the connector.
- Left unfinished (exact next step): push and merge (the user's go); a real send in an agent popup (a live model call — the user's go);
  INTENT_SIGNALS_ENABLED for the website signals (a product decision); Stitch duplicate remix (the user).
- Risks / watch: dev DB = production DB — the hub's Approve/Pause act on real rows; test agency only.
- Then (the user): approvals show decided cards too, 3 + "Show more"; recommendations never empty (tips to four) — ADR 0130 §9, §10.
  Gotcha: a raw `db.execute(sql`...`)` cannot take a Date parameter (postgres-js: "string argument must be of type string") — pass `toISOString()`.

## 2026-12-23 — Claude Code (Windows) — AI AGENTS (ADR 0132)
- Goal: the user's ask — connect the Stitch "AI Agents" file; every skill becomes a named AI agent in the left sidebar on both consoles;
  hearts fill "My Agents" (three + Show more); the directory (Property — Agents), an agent's page (chat + Intelligence: Upcoming =
  events ahead, Scheduled = tasks set for later, Reminders = AI recommendations for its skills, Routines = loops with on/off) and each
  section's View All page as in Stitch.
- Done: mocks saved; ADR 0132 (0131 was taken on main by the Automation Agent); core `ai-agents/` (catalog over the Skills cards, intelligence readers, page loaders); console
  components + routes for `(agency)/ai-agents` and `(agent)/my-ai-agents`; sidebar My Agents; favourites action (cookie); e2e spec.
- Decisions: favourites in a cookie (like Live Hub's Shortlist, no migration); Scheduled = own cards + routine next runs; Create Routine
  types into the agent's chat (approval stays the card's).
- Checks: typecheck (core, console, e2e), eslint, 13 unit tests + break-test, console build, e2e green on DEV (own console :3013 with
  `.env.dev`, no mail or AI keys; teardown left 0 e2e agencies/users).
- Gotchas: Next — a static `routines/` folder beats `[section]`, so `routines/page.tsx` is needed; notFound() under a loading boundary
  answers 200 (assert the not-found heading); `next build`/`dev` with NEXT_DIST_DIR rewrite tsconfig.json and next-env.d.ts — restore them;
  a click before hydration is lost on a cold dev server (the spec retries the heart).
- Then (the user's go): committed, main merged in (its Automation Agent took ADR 0131, so this is 0132), help lines added for
  /ai-agents, /my-ai-agents, their sub-pages and Live Hub's sub-pages (help.test on Linux paths: 46 green), pushed, merged to main.
  After the merge: core + console typecheck, lint, ai 646 green, core 2941 green (10 red are Windows paths/CRLF or files not touched),
  console build green. Overlap to decide: Automation Agent's Upcoming/Scheduled/Reminders/Routines pages vs AI Agents' sections.
- Left unfinished (exact next step): a live chat send (the user's go); decide the overlap with the Automation Agent.
- Risks / watch: dev DB = production DB; test agency only.


## 2026-12-24 — Claude Code (Windows) — LEADS BOARD + WORKSPACE (ADR 0134)
- Goal: the user's ask — build the Stitch "Remix of Leads and Opportunities" file as drawn; every inbound thing (email, text, call,
  enquiry, inspection, auction, meeting) is a lead on the board; the lead popup becomes pages with Next and Back.
- Done: mocks saved (`docs/mocks/leads/`); ADR 0134; core `leads/board.ts` (+ `source`, `contactId`, `auctionAt` on LeadRow;
  `contactId` and `withoutLead` on mail threads); console `components/leads-board/` (board, workspace with eight tab pages, note box)
  and routes `/leads[/<id>[/<tab>]]`, `/my-leads[/<id>[/<tab>]]` with loading.tsx; compose form takes a prefilled body; help lines.
- Decisions: no migration (rows come from existing readers); no likelihood/score; Converted + Lost = Closed; Export CSV for Sync portals.
- Checks: typecheck core + console, eslint, 10 unit tests + break-test, console build, e2e green on DEV (2 of the last 3 runs; the red one
  was ERR_NETWORK_IO_SUSPENDED — the machine slept). Core vitest: 10 red, all Windows paths/CRLF, same on clean main.
- Gotchas: `next dev/build` with NEXT_DIST_DIR rewrites tsconfig.json and next-env.d.ts (restored); a dev server restart mid-test shows
  the error boundary ("This page didn’t load") — read the trace's console for ERR_CONNECTION_RESET before chasing code.
- Then (the user's go): committed, main merged in twice (CRM & Contacts took ADR 0133, so this is 0134; help lines kept for both),
  typecheck + lint + leads/mail/contacts tests green after the merge, pushed, main fast-forwarded to c0448e9d.
- Left unfinished (exact next step): decide the overlap — the lead workspace and the CRM contact page are both eight-tab pages on one person.
- Risks / watch: dev DB = production DB; the spec writes only in the throwaway test agency.
- Then (the user: "the UI is not exactly the same, compare and match it"): compared every screen with the Stitch mocks and closed
  the gaps — Likelihood column + lead score (core `scoreLead`, a fixed rule, ADR 0134 amended), checkbox column, filters as drawn
  (Lead type = role, Source, More filters with 80%/50% pills + Export CSV), Sync portals → Integrations, `#LD-` ids, one-line
  scrolling tab strip, "AI lead assistant"/"AI insights", score card + bar, Requirements' five qualification rows, Instagram/
  Facebook channel chips, Property activity from their leads, Journey as one flat six-step list (lead pills when several),
  Notes | Documents side by side (Upload document opens the full panel). Checks: core + console + e2e typecheck, eslint,
  13 board tests (break-test red), e2e green on DEV with screenshots. Not committed (needs the user's go).
- Still different on purpose: Converted/Lost stay one "Closed" (the lead table has no outcome — needs a migration, the user's
  call); "Lead score" not "AI lead score"; no "Insert AI draft" or "% match" on recommendations (nothing computes them).
- Then (the user: "add converted and lost too, commit, push, merge"): migration 0126 `lead.outcome` + CHECK, applied on DEV
  (verified: column there, CHECK refuses an outcome on an open lead). updateLeadStatus takes Converted/Lost (status closed +
  outcome; reopening clears it; ordinary moves never write the column); LeadRow.outcome read via to_jsonb so production keeps
  working before its migration (checked: a missing key reads null). Board: seven pills as drawn, Closed only when needed.
  Checks: core/console/db/smoke/e2e typecheck, eslint, leads 95 tests + break-tests red, db 37, migration rules, e2e green on DEV
  (closes a lead as Converted through the control). Production migration 0126: not run (no production credentials here).

## 2026-12-27 — Claude Code (Windows) — LISTINGS: STITCH LOOK, ALREADY SOLD, FLEXIBLE CSV
- Goal: the user's ask — connect the Stitch "Listings" screens (overview, All Listings, workspace) to our listings without losing
  any field; Buy / Rent / Land (land = sale + property_type, never a channel); Sold two ways (Mark as sold, and Already sold from
  the form or CSV); flexible CSV; the form restyled in the same look ("Raasta 2": our form, not a Stitch one — Stitch drew none).
- Done: commit 1 (4 form/data fixes + CSV rules, tests) and commit 2 (screens, core reads, recordPastSale, e2e updates, ADR 0138
  amendment, help lines for /all). Visual loop against the mocks: fixed row height, one-line rows, KPI tones, For Lease pill,
  "/ week", ownership spacing, menu opening upward near the window bottom, muted grey #777 → #6b6b6b (axe 4.5:1).
- Decisions: the table's quick Publish button moved into the ⋯ menu (rows stay one line); Buyers count rides in the Workspace
  cell; the checkbox column shows only when approvals wait; an agent may record a past sale of their own (listing:sell).
- Gotchas: e2e global teardown deletes EVERY e2e world (slug `e2e…`), including a hand-seeded one; lvh.me needs
  `--host-resolver-rules=MAP *.lvh.me 127.0.0.1` here; `next dev` with NEXT_DIST_DIR rewrites next-env.d.ts (restored).
- Not done: push/merge (needs the go); smoke groups not run.
- Later the same day: pushed and fast-forwarded to main e6061783 on the user's go.

## 2026-12-27 — Claude Code (Windows) — LISTINGS WORKSPACE PHASE 2 (ADR 0139, migration 0129)
- Goal: the user's ask — every remaining Stitch Listings piece on real data, ADR + migration first, a public privacy test,
  summary before any push.
- Done (branch feat/listings-phase2, one commit, not pushed): migration 0129 applied on DEV + listing-number backfill;
  core reads for the five new tabs, Log Offer / respond, document Verified, overview authorities; console tabs, header Log
  Offer, number everywhere, form "Workspace details (console only)"; privacy test; unit tests for offers, workspace fields,
  verify (each break-tested); e2e listing-workspace (Log Offer → Counter → DB + audit; authority KPI + tab + search by number).
- Visual loop: Marketing tiles 5 → 4 as the mock; pills in divided lists centred (they stretched); enquiries table min width.
- Decisions: Mark as Leased skipped (public leased = rent + sold reaches ~10 sold reads); answering an offer does not move the
  lead's triage status; Verified follows the delete rule; features/NatHERS/nearby stay console-only for now; vendor and
  commission are read from the deal.
- Gotchas: the entrypoints isolation test flags ~260 actions on Windows (CRLF + `\` paths) — normalising both, it passes,
  new actions included; apps/web tsc errors come only from stale gitignored `.next*/types`.
- Not done: production migration 0129 + backfill (must precede the deploy), push/merge (need the go), smoke groups.

## 2026-12-28 — Claude Code (Windows) — LISTINGS FRONTEND AUDIT + FIXES (branch fix/listings-frontend)
- Goal: the user's ask — check listings end to end (data, state, reloads, glitches) and fix everything.
- Earlier: production had broken after the phase 2 merge (column listing_number missing): migrated production 0129 via the
  session pooler (direct host is IPv6-only), backfilled 43 listings, health ok on all three apps. DEV ≠ production.
- Done: the fixes listed in STATUS (filters next/form, edit stays, unsaved guard, workspace status buttons, sold/under-offer
  → rent refused, menu focus, deal dates, phone header, plural). New e2e listings-frontend.spec.ts; core guard test.
- Decisions: Delete stays on All Listings only; Withdraw in the header asks first; the guard does not catch Back.
- Gotchas: a weak e2e assertion passed with the old code — strengthened (wait for the save button to return) and re-broken.
  Three public-page e2e tests fail identically on main (stashed run): not this change.
- Not done: push/merge (needs the go); offer accept → Under offer; per-tab full re-render.
- Later (2026-12-28): pushed and fast-forwarded to main add231dd on the user's go; deploys of agencyy / agent / users /
  admin completed (the 5 projects that fail on every commit failed again, as on 40d21761).

## 2026-12-28 — Claude Code (Windows) — INSPECTIONS vs AUCTION CHECK (branch fix/rent-no-auction)
- Goal: the user's ask — do inspections and the auction work separately, each with its own time.
- Done: e2e inspections-auction.spec.ts (open home + auction on one listing, second auction refused, overlap refused,
  auction moved → auction_date and public "Starts 2:00 pm" follow, removed → date cleared and public block gone; a rental
  offers no auction). Fix: rentals cannot take an auction (tab, core add/update, import), unit tests break-tested.
- Gotcha: the public page shows open homes under "<street> inspections" and the auction in its own block — not chips.
- Not done: push/merge (needs the go).


## 2026-12-29 — Listings margins to Stitch (Claude Code, Windows, `fix/listings-gutters`)
- The user: "left right se margin padding chhor di bht … full stich jesa … main ke sath merge kr dena".
- Measured with a throwaway Playwright script (content edge vs the column edge) at 390/1280/1440/1920 on DEV: overview
  and All Listings matched the mock's 24px only below ~1650px; Add Listing 96px (1440) / 336px (1920); imports had no
  Stitch frame; 1440 clipped the workspace's 11th tab; 1280 scrolled All Listings' Workspace column out of view.
- Fixed per ADR 0139's 2026-12-29 amendment. Gotcha: the import components are shared with Contacts and style
  themselves inline with console variables — the frame remaps the variables rather than editing the components.
