# 0131: The Automation Agent — one chat that schedules with every skill

**Status:** accepted 2026-12-23 (the user). Amends ADR 0088 (one job per chat) and ADR 0089. The console's version of the buyer's Scheduled tasks (ADR 0122).

- **A new chat, `automation`, named Automation Agent,** on the agent and agency consoles, opened like any skill chat (`?chat=automation`) and from the sidebar.
  It knows every skill but only schedules: a task of up to 12 steps in the person's order, a reminder, a send that repeats on a clock, a workflow, a
  scheduled AI skill, a social post at a time (`SCHEDULING_TOOLS`). It holds no other action; a one-off job now stays with that skill's own chat.
- **ADR 0088's "every action belongs to one chat" still holds for the skills' chats.** The Automation Agent is the one named exception, and a test pins it
  to exactly `SCHEDULING_TOOLS`. It has no switch of its own: each action asks its own skill's switch, at the tool and at Approve (a repeating send by its
  channel, a workflow by each step, a social post by Social media).
- **A task holds up to 12 steps** (was 10), the same as a workflow. `create_automation` takes `channel` only where the chat has none.
- **Its right-hand panel and four pages** (Stitch "Grok Email Agent" set): Upcoming = appointments; Scheduled = tasks with progress (steps done of all);
  Reminders = tasks' `remind` steps; Routines = what repeats (repeating sends, workflows, AI skills), each switched on and off where it is; a routine's own
  page is the existing automation detail with its run history. One read in core (`automationBoard`), a fixed number of statements, no migration.
- **Twelve on at a time per person (the user, 2026-12-23, as the buyer's ADR 0122):** tasks, repeating sends, workflows and scheduled AI skills
  together (`MAX_ACTIVE_AUTOMATIONS`). Off and finished ones, a workflow's own run tasks and a task of reminders only do not count. It is the owner's
  allowance, checked wherever one turns on (approve a task, make or resume a send, save or resume a workflow, switch on a skill), the count and the
  write in one transaction behind a lock per person. Replaces the old 5 active tasks per person; the 10 workflows per agent kept are unchanged.
- **Not built (the user, 2026-12-23):** the design's AI-research routine (web research written into an email) and anything that reads the person's inbox.
  Its "Automatic sending" option is not offered: a model-written email to a third party needs a human (non-negotiable 7).
