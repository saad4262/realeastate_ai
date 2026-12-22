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
- **"Ask the agent"** in the workforce dialog types the question into the assistant's box (`/overview?ask=`); the person sends it there. Nothing is sent from the hub.
- **The design's words, our numbers.** A figure we do not hold (ad spend, SMS confirmation rate) is never drawn as a number.
- Look: the design's own tokens in a CSS Module, inside the console's shell (one shell per surface).
