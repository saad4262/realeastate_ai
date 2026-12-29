# 0146: The platform admin console in the client's Stitch "Admin OS" design

**Status:** accepted 2026-12-29 (the user: "admin side ka same 100 percent ui isi trha bnana … isi flow ka andr hr cheez").
Client design: Stitch project 5211043836574993553 "Remix of Admin OS", 13 screens, saved in docs/mocks/admin-os/.

## Context
The admin console (ADR 0049) has its own lean shell and plain pages. The design is a new shell (grouped sidebar, a top
tab bar, a status chip) and four areas: Platform Intelligence, the Agencies Directory with public-search participation,
the Property Search Users directory, and a 10-tab profile per site user.

## Decision
- **Routes stay** (`/platform`, `/agencies`, `/users`); the profile becomes `/users/[userId]` (Overview) and
  `/users/[userId]/{details,preferences,searches,interactions,enquiries,recommendations,consent,activity,ai}`. `?c=`
  still opens a guide conversation. Every existing admin page stays reachable from the new sidebar.
- **Real data only.** Every figure is SQL over tables the admin already reads (site_activity, site_visitor, lead,
  shortlist, search_schedule, schedule_run, chat_thread, membership, listing, platform_view_log, platform_action).
  What the platform does not record (search impressions, investor intent, SMS/push consent, phone verification, a
  readiness score) is not drawn as a number: the cell says it is not recorded, or the control is shown disabled.
- **Summaries are sentences built from SQL rows**, not a model call (rule 4; no spend), and are not labelled as AI —
  as ADR 0144's insight cards.
- **No new exposure.** The buyer's learnt profile (ADR 0080) stays the buyer's own: Property Preferences shows the
  filters of their own saved searches, which this page already listed. Erasure and consent-receipt buttons are shown
  disabled (not built). The admin stays read-only on site users apart from the existing block/unblock (ADR 0052).
- **Brand:** the design's "ALIVE OS" placeholder is drawn as LocalAgentHub, the product's name everywhere else.

## Consequences
New reads live in `packages/core/src/platform/admin-os.ts`, each refused to anyone but a platform admin, with a fixed
statement count and a permission test. No migration.
