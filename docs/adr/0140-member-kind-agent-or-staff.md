# 0140: A member is an agent or staff

**Status:** accepted 2026-12-27 (the user: replace the Add Agent wizard with a quick invite after the client's Stitch
design "Agency and Team Management", with a proper Agent vs Staff kind). Q1 decided the same day.

**Context.** Every invite builds an agent: licence and territory are required (`invite-schema.ts`) and every claim writes
an `agent_profile` (`materialiseAgent`). A receptionist or a finance officer can only join as a "Cadet" (`assistant`) or
a "Principal" (`admin`), and then appears wherever agents are picked.

- **Column:** `membership.member_kind`, enum `agent | staff`, not null, default `agent` (migration, additive). Every
  existing row is an agent, so nothing changes until someone is invited or edited as staff.
- **Kind is not a permission.** `can()` still reads `membership.role` only. Kind decides who is OFFERED as an agent:
  - staff get no `agent_profile`, so no public page (public pages already need a public listing);
  - staff are never an assignment target: lead assign and triage, contact assign (`assignableMember`), workflow
    `assign_in_turn`, the assistant's `find_agents`, listing and deal agent pickers, and agent-email matching on imports;
  - staff are still colleagues: team messages, meetings, notices, the Team page (its own "Staff" list).
- **Changing kind** (owner/admin, `team:manage`): agent → staff is refused while they are named on a listing, assigned a
  lead or contact, or named in a saved workflow. The screen says what to hand over first. Staff → agent asks for the
  profile fields (ADR 0141, "Complete your profile").
- **Owners:** unchanged. They are `agent` by default, have no profile, and the roster already leaves admins out.

**Q1, decided (the user, 2026-12-27): a staff member holds `admin`, `assistant` or `read_only`.** An operations manager
is `admin`, desk staff are `assistant`, and someone who only looks is `read_only`. The invite and Edit refuse `owner`,
`agent` and `property_manager` for staff. A staff `assistant` can still create listings and leads, because the role
allows it; restricting staff further would need `can()` to read the kind, which is a separate ADR.
