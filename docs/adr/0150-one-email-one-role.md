# 0150: One email, one role: the agency's people stay out of the agent desk

**Status:** accepted 2026-12-30 (the user: "jo email agency pa registered hui wo agency pa rhe … agent ka … mgr ka bhi
alehda, 3no separate"; chose "one email = one role", manager = `admin`).

**Context.** One email is one Supabase account, and a person holds one active membership (ADR 0030: the claim refuses
someone active in another agency; the unique index is the backstop; `registerAgency` refuses an account that already
belongs to one). The gap: `console:agent` let ANY member in, so the email that registered the agency (owner), and a
manager (admin), also opened agents.* as if they were an agent.

**Decision.**
- `console:agent` refuses `owner` and `admin`. They work only in the agency console; agents, staff `assistant`,
  `read_only` and `property_manager` work only on the agent desk (as before, `console:agency` refuses them).
- An owner/admin who lands on an agent-desk page is sent to the agency console's /overview (`agencyConsoleUrl`),
  never shown a "forbidden" page. Same path on an agency's own host (ADR 0113).
- Nothing else changes: data permissions (`can()` per resource) are untouched, emails already link by role.

**Consequences.** Someone who is both a principal and a selling agent needs two emails: one owner/admin, one agent.
An admin loses /my-profile and the other `my-*` pages; the owner edits their details from Team. Changing a member's
role to/from admin moves them between consoles at their next page load.
