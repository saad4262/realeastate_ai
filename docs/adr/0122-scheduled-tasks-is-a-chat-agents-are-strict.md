# 0122: Scheduled tasks is a chat, one list of at most 12; an agent does only its own work

**Status:** accepted 2026-12-16 (the user). Amends ADR 0080 (§2 defaults, C8), ADR 0120 and ADR 0121.

- **New search is the head:** every skill. **Scheduled tasks** is a chat that sets up anything that runs by itself, with one or more agents'
  steps. **An agent** does its own skill only, and may put only its own work on a schedule.
- **The server decides whose work a message is, before the agent answers** (`agent:scope`, the small model, one word back). Another's work gets a
  fixed refusal and a button to the right chat; the agent's model never runs. Words alone did not hold: asked twice, an agent gave in (2026-12-16).
  If the check fails, the turn goes on: the tools are still refused in code.
- **Tasks, saved-search alerts and automations are one thing to the buyer:** one list, one limit of **12 active** (paused ones do not count; 50 kept
  in all). Three tables stay as they are. The count and the write share one transaction and a lock per person.
- **Tasks and Automation are on until switched off.** They act only after the buyer accepts a card. Other "acts" skills stay off until chosen.
- **The form and the Automations page are gone**; their addresses lead to the chat. A task's own page stays: it is the full report emails link to.
- **Panel:** Activity is what ran, newest first, by day; Library is what is set up (on/off, its chat) and past chats; Details is the open task, or
  what the page does.
- **Not schedulable:** agents whose answer does not change by itself (Affordability, Renovation and others with no report step). They say so.
- **Migration 0122:** `search_schedule` and `buyer_automation` keep the agent and chat that made them; `chat_message.page_links` keeps the button.
