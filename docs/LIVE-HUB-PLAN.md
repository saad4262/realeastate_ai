# LIVE HUB — plan (ADR 0130)

The user's ask (2026-12-23): build Stitch "LIVE HUB" (remixed into this account as project 4914566480815743957, 8 screens)
as a LIVE HUB section in the sidebar, every screen, every figure real, the UI the same as the design. The user chose the
**agency console** (agency.*): every figure in the design is agency data (GCI, leads from portals, listing copy, open homes).

Mocks: `docs/mocks/live-hub/*.html` (downloaded once; `custom-dashboard-*` and `ai-workforce-1` came back inline and are
described here instead of saved — they differ from the saved ones only by which dialog is open).

## Where it lives

- Sidebar (agency): `LIVE HUB` (icon `sensors`) first, above Overview; `Scheduled timeline` drawn under it (`sub`).
- Routes: `/live-hub` Home · `/live-hub/approvals` AI Approval · `/live-hub/recommendations` AI Recommendation ·
  `/live-hub/dashboards` Custom Dashboard · `/live-hub/workforce` Your AI Workforce · `/live-hub/schedule` Scheduled timeline.
- The tab bar (Home · AI Approval · AI Recommendation · Custom Dashboard · Your AI Workforce, "Live Sync") is the hub's own
  header inside the console's page area; the console's own sidebar and top bar stay (surface-boundaries: one shell per surface).
- Look: the design's tokens (colours, radii, spacing, Alata / Instrument Sans / Spline Sans Mono, Newsreader) in one CSS
  Module, `components/live-hub/live-hub.module.css` (console = CSS Modules, ARCHITECTURE.md §2). Fonts self-hosted.

## What each part reads (every number from SQL, non-negotiable 4)

| Design | Source |
|---|---|
| Tile "Awaiting Approval" | my `proposed_action` rows still `proposed`, not expired |
| Tile "AI Recommendations" | my open `opportunity` rows (`listOpportunities`) |
| Tile "Active Agents x / 6" | the six agents below that are not paused |
| Tile "Completed Today" | Control Centre rows since local midnight with result `ok` |
| 1. Completed by AI · Awaiting approval | `proposed_action` `proposed` (assistant cards and workflow drafts). Approve / Edit (email drafts: subject and body) / Postpone (approve with a run time, only when `ASSISTANT_SCHEDULING=1`) / Reject — the existing core functions, plus one new `editProposedEmail` |
| 2. AI Recommendations | `opportunity` open, priority by kind (unanswered email, appraisal follow-up: High; repeat interest: Medium; cold contact, sale anniversary: Low). Open the contact / Done / Dismiss (`resolveOpportunity`) |
| 3. Custom Dashboard | `listDashboards`; each row names its widgets (figures stay on the dashboard, see ADR 0130); "Shortlist" = which dashboards show on Home, kept in a cookie (`hub_pins`), cut to what the person may open |
| 4. Your AI Workforce | six agents = groups of platform skills (Email: Communication · Lead: CRM & matching · Listing: Listings · Property Monitor: Opportunities · Scheduling: workflows and automations · Marketing: social media and bulk SMS). Status from SQL: Paused (every member switch off) · Awaiting Approval (cards waiting) · Working (a run running or activity in the last 15 min) · Sleeping. Completed / remaining today counted from the Control Centre sources; Pause / Resume flips the members' agency switches through the existing `can()`-checked switch code |
| Scheduled timeline | past: Control Centre rows of the day; to come: approved cards with a `run_at`, automations' next runs, scheduled social posts and bulk sends. Day / week / month, filters by agent, kind and status. Cancel uses the existing cancel of each kind; anything else links to its own page |

Nothing is invented: a figure the platform does not hold (Meta ad spend, SMS confirmation rate) is not drawn; its row says
what is missing instead.

## Steps

1. Shell: nav item, routes, tab header, tokens, fonts; Home with the four tiles and four sections (read-only), empty states.
2. AI Approval: list + the design's dialog (Approve / Edit / Postpone / Reject); `editProposedEmail` + permission test.
3. AI Recommendations: list + dialog; Done / Dismiss.
4. Your AI Workforce: core `hubWorkforce` (one statement), list, filter, drawer, Pause / Resume; permission test.
5. Custom Dashboard: list and Shortlist (cookie, no migration).
6. Scheduled timeline: core `hubEvents` over a 1/7/42-day window, day / week / month, filters, cancel.
7. Checks: unit, typecheck, lint, `next build`, query-count, e2e on DEV; screenshots against the mocks.
