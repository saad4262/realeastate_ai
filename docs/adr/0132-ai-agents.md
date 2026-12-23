# 0132: AI Agents in both consoles

**Status:** accepted 2026-12-23 (the user: Stitch "AI Agents", remixed as 3394776648606265637; mocks `docs/mocks/ai-agents/`).
"Skills already exist; here every skill is its own AI agent, with an agent's name, in the left sidebar, on the agent side and
the agency side. Favourites show under My Agents, three and Show more."

- **An AI agent is a Skills card with a name**, not a new actor: Email AI is the Email card (bulk email, AI drafts, workflow
  emails), SMS AI the SMS card, and each other platform skill one agent (`packages/core/src/ai-agents/catalog.ts`). Its switch is
  the skill's switch, flipped by the existing `can()`-checked code; Skills stays the truth and keeps its other two tabs.
- **Pages:** `/ai-agents` (agency) and `/my-ai-agents` (agent): the directory (My Agents, All, the skill groups as tabs; heart,
  switch, chips); `/<base>/<agent>` the agent itself: its chat in the middle, "Intelligence" on the right, each section with
  View All → its own page (`upcoming`, `scheduled`, `reminders`, `routines`, `routines/<id>`). The design's left rail is ignored:
  the console's own shell is the sidebar.
- **The chat is the assistant** (`useAssistant`, `/api/assistant`, the same rules, limits and approval cards), in the agent's
  ADR 0088 chat where it has one (email, sms, listing_copy, dashboards, team_meetings, team_management, social); every other
  agent talks in the everyday chat. The browser remembers each agent's conversation (`localStorage ai-agent-chat:<key>`).
- **Intelligence, the user's definitions, from SQL only:**
  - *Upcoming* — main events ahead: this person's calendar (`listAppointments`, upcoming; the agency's for owners and admins).
  - *Scheduled* — work of this agent set for later or waiting: its assistant cards (`proposed_action`, by the agent's tools:
    awaiting approval, scheduled, done, cancelled, failed; the last 30 days plus anything still ahead) and its repeating
    automations' next runs. Cards: this person's own only (`proposed_action:decide` on their own cards — the person who can click
    Approve); routines: as `listEveryAutomation` shows them. A waiting card shows the send time it carries ("Sends"), else when it
    was made. Scheduled social posts stay on the Social page (not here, for now).
  - *Reminders* — AI recommendations for this agent's skills: opportunities whose detector is one of its skills
    (`SKILL_OF_OPPORTUNITY`), then Live Hub's tips of the same hub agent. Done / Dismiss are the existing actions.
  - *Routines* — what repeats: automations and workflows whose skill is this agent's (`listEveryAutomation`), with the existing
    on/off. "Create Routine" sends the instruction to the agent's chat, which proposes it as a card (ADR 0089): nothing repeats
    until a person approves it.
- **Favourites are a cookie** (`ai_agent_favs`, httpOnly, agent keys only, at most 22), one per browser, like Live Hub's
  Shortlist: a display choice, never a permission — the sidebar shows only agents this person may see. No migration.
- Look: the design's tokens (the Live Hub module and its fonts), inside each console's shell.

## Built (2026-12-23)
- Core `packages/core/src/ai-agents/` (catalog, intelligence, pages; 13 tests). Console `components/ai-agents/`, routes
  `(agency)/ai-agents/…` and `(agent)/my-ai-agents/…`: directory, `[slug]` (chat + Intelligence), `[slug]/[section]` (View All:
  upcoming, scheduled, reminders, routines), `[slug]/routines` (own page: the folder beats `[section]`), `[slug]/routines/[id]`
  (a routine of this agent only; another agent's URL is the not-found page). Sidebar: AI Agents plus My Agents (three, "Show more").
- View All search, filters and sort run in the browser on the server's list (at most 100 rows); a reload starts them fresh.
- e2e `packages/e2e/tests/ai-agents.spec.ts` (both consoles; nothing sent, the card is left waiting).
