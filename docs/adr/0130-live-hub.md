# 0130: LIVE HUB in the agency console

**Status:** accepted 2026-12-23 (the user: Stitch "LIVE HUB", every screen, real data, same UI; chose the agency console over the
buyer app because every figure in the design is agency data). Plan and mapping: `docs/LIVE-HUB-PLAN.md`.

- **One more page group, no new engine.** LIVE HUB reads what the platform already writes: `proposed_action` (what AI made and
  waits for a person), `opportunity` (recommendations), the Control Centre's five sources (what ran), platform skill switches
  (the workforce), `dashboard` (custom dashboards). Every figure is counted in SQL in `packages/core/src/live-hub/`.
- **Six "AI agents" are views over skill groups**, not new actors: Email, Lead, Listing, Property Monitor, Scheduling, Marketing.
  Pausing one flips its member switches with the existing `can()`-checked switch code; the switches stay the truth.
- **Approve, reject, postpone and edit are the assistant's own functions.** Postpone = approve with a run time and is offered only
  where delayed runs are on (`ASSISTANT_SCHEDULING=1`). Edit changes an email draft's subject and body before it is approved,
  `can(actor, 'proposed_action:decide')`, the author only, while it waits.
- **Shortlist** (which dashboards show on Home) is a display choice, kept in an httpOnly cookie `hub_pins` (path /live-hub, at most six ids). No migration: it is never a permission — the ids are always cut down to what `listDashboards` returns for this person — and a per-browser choice costs nothing if lost (changed 2026-12-23 from a planned table, to avoid a schema change for a preference).
- **Dashboard rows draw no figures.** A dashboard costs about three queries a widget; the hub names its widgets and View opens it, where the figures are computed.
- **Resume is not one click.** Pause switches every one of the agent's skills off at once; Resume links to Skills, because switching them all back on could start texts or calls nobody chose.
- ~~**"Ask the agent"** types the question into the assistant's box~~ — replaced 2026-12-23, see "Changes, 2026-12-23" §8.
- **The design's words, our numbers.** A figure we do not hold (ad spend, SMS confirmation rate) is never drawn as a number.
- Look: the design's own tokens in a CSS Module, inside the console's shell (one shell per surface).

## Changes, 2026-12-23 (the user, after seeing it)

- **Sidebar: Live Hub only.** "Scheduled timeline" left the sidebar; the timeline opens from inside the hub (Completed Today, an agent's View All and Full History).
- **A whole row opens its popup.** Each row's View control stretches over the row (one focusable control, no click handler on the row).
- **Shortlist for Homepage** drawn as the design: checkbox first, the dashboard's widgets under its name, its audience on the right; the Shortlist button is the page's dark action.
- **§7 Interest signals in AI Recommendations.** This week's ADR 0114 signals (wrote to the agency's Page about buying or selling, looked up the home they own or its market, opened one home twice or more, two minutes or more on one) are read live at each visit by `gatherIntentFacts` — its rules unchanged: first-party only, contacts this person may read, the website part only with `INTENT_SIGNALS_ENABLED=1`. One per contact, their strongest; fixed words; seller signals and what they wrote are High, browsing Medium. Done / Dismiss keeps a closed `opportunity` row of kind `site_interest` for that person and that week (`resolveHubSignal`: `opportunity:update` on their own, and the contact checked readable again). No migration (`kind` is free text); the Control Centre feed and the hub timeline leave `site_interest` rows out — they are decisions, not findings. The assistant question asks for a message that does not reveal the tracking.
- **§8 The agent popup talks.** Its left pane is the assistant itself (`useAssistant`, `/api/assistant`): the same server, rules, limits and approval cards (drawn with the assistant's own `FrameView`). Email, Listing and Marketing talk in their ADR 0088 chats (`email`, `listing_copy`, `social`); Lead, Monitor and Scheduling in the everyday chat (`team_meetings` only books colleagues' meetings). The browser remembers each agent's conversation (`localStorage hub-chat:<agent>`); a scoped agent otherwise reopens this person's newest chat in its scope; the server checks the conversation is theirs before it opens. Above the chat: the agent's intro and its accounts (`hubConnections` over `listIntegrationSlots`: connected as whom, or what to reconnect).
- **§9 Approvals: waiting, then decided.** Home lists the waiting cards first, then the ones this person decided last (approved, scheduled, running, rejected, done, failed; `listHubApprovals({ recent })`, their own cards only, newest decision first). Three show; "Show N more" opens the rest in place. A decided card's dialog is read-only: what became of it (its run time, or why it failed) and Close. The AI Approval tab adds a "Recently decided" list under the waiting ones.
- **§10 Recommendations are never empty.** Found work (opportunities, signals) first; when there are fewer than four, tips top it up (`HUB_MIN_RECOMMENDATIONS`): a due next step on one of their own contacts, their quietest client (nothing for 14+ days, the days counted by SQL), what their setup lacks (no mailbox connected, no contacts), then four fixed everyday ideas (social posts, leads waiting, a listing description, a past client). Fixed words, no model; Done / Dismiss keeps the same closed `site_interest` row for that week (`tip:` keys), so another tip takes its place. No migration.

## Changes, 2026-12-25 (the user: "agent ke liye bhi live hub bana do")

- **The agent console has its own Live Hub** at `/my-live-hub` (sidebar: first, above Communication Centre), the same six pages.
  One body for both consoles (`components/live-hub/pages.tsx`); the route files only pass their surface, like AI Agents (ADR 0132).
  No new reads: every core function was already per person — an agent sees their own cards, recommendations, dashboards and
  automatic work (`automation_status:read`, without `read_all`).
- **Links follow the console.** The hub's links are written as the agency's paths and turned into the agent desk's by
  `hubHref` (`/customers` → `/my-contacts`, `/overview` → `/assistant`, `/skills` → `/my-skills`, …). This also fixes AI Agents'
  Reminders "Open", which sent an agent to the agency's `/customers` and `/settings/integrations`.
- **Pause works for an agent.** `mayPause` asked for the agency's switch, so it was always false for an agent although
  `pauseHubAgent` switches their own off. It now asks `can()` with the same resource as the switches (`ownSwitchResource`).
- **Shortlist per console:** the `hub_pins` cookie lives under `/my-live-hub` on the agent desk. No migration.
