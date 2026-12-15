# 0114: A scheduled task is one to four steps, each done by an agent

**Status:** accepted 2026-12-15 (the user). Builds on ADR 0080 (C8, Tasks) and ADR 0113 (agents as chats).

- **An agent and a task are different things.** An agent answers when asked and does only its own work. A task runs by itself, once or on a
  schedule. New search can do both, and can set up a task. A task of one step is a whole task.
- **A step is a report section owned by an agent** (`TASK_SECTION_TEXT[key].agent`): new homes → AI Property Search; sold and suburb figures →
  Suburb AI; reductions and long campaigns → Opportunity AI; open homes → Inspection AI; watched addresses → Property Monitor; compare → Comparison AI.
- **Steps read SQL.** No model runs per step and no figure is model-written. How many homes and in what order come from the buyer's words
  (unsaid: five, newest). Nothing is ever called "best".
- **An agent that is off has its step skipped, and the report says so.** It is never dropped silently. Off for the whole task: Tasks' own switch, as before.
- **The buyer's own sentence is kept** on the task (`search_schedule.prompt`) and shown in its details. The guide quotes it; the server checks the quote
  against what the buyer really typed.
- **Email is how a report arrives, not an agent.** Automations (when something happens, do this) stay in their own tab.
- **No migration:** `sections` is JSON; a plain string stays valid and only `compare` carries settings.
