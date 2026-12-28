# 0144: Agency & Team Management, the client's Stitch workspace

**Status:** accepted 2026-12-28 (the user: "pura stitch wala design … hr cheez", after ADR 0140–0143 built only the invite
popup, Edit and My profile). Client design: Stitch project 394350011575160205, all 24 screens (plan:
docs/TEAM-STITCH-PLAN.md maps every section to its data).

## Context
`/team` is one directory page. The design is a workspace: a tab bar (Dashboard, Agents, Staff, Roles & Permissions,
Teams & Office, Team Chat, Agency Settings), a 10-tab Agent workspace and an 8-tab Staff workspace per person.

## Decision
- **Routes** (agency surface, one app: CLAUDE.md rule 9): `/team` Dashboard, `/team/agents`, `/team/staff`, `/team/roles`,
  `/team/teams`, `/team/chat`, `/team/settings`, and `/team/agents/[userId]/[tab]`, `/team/staff/[userId]/[tab]`. The old
  directory's dossier is replaced by the workspaces; `/team/remove` and `/team/removed` stay.
- **Real data only.** Every figure is SQL. Counts come from listing_agent, lead, contact, inspection, review, audit_log,
  team_member, user.last_seen_at ("online" = seen in 5 min, ADR 0052). Nothing in the design is drawn with invented data.
- **"AI insights" cards** are sentences built from SQL rows, not a model call (no spend, rule 4 holds), and are not
  labelled as AI.
- **Roles & Permissions** (the user, Q: fixed roles): the 6 roles stay the only roles. The matrix is computed from
  `can()` itself, so it cannot disagree with the server. Roles are assigned per person; "Create Custom Role" is shown as
  not yet available.
- **Additive data** (migration 0133): a per-agency member number (AG-/ST-, like listing numbers), and on `membership`
  the job facts both kinds share: position title, department, employment type, reports to, office extension, working
  hours, preferred channel, mandate, approval authority. On `agent_profile`: REIV membership, CPD points and year.
  `agent_target` holds quarterly targets the agency sets. Personal and payroll data is ADR 0145, not here.
- **Team Chat** is the existing team messages (ADR 0035, `team_thread`), drawn as channels; a task from chat uses
  the existing tasks module.

## Consequences
Every new read is agency-scoped through `can()`, has a known query count, and gets a permission test. New tables are
classified for the export and AI isolation checks. The /team page grows into several routes, each with its own
budget row in ARCHITECTURE.md § 11.
