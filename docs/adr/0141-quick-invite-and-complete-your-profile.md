# 0141: Quick invite (v2), and the agent completes their own profile

**Status:** accepted 2026-12-27 (the user). Replaces the five-step Add Agent wizard (`/team/onboarding`). Builds on ADR
0140 (kind) and needs ADR 0142 (token-required claim) live first.

- **The invite asks for** kind (agent or staff), legal first name, legal last name, display name (defaults to the two),
  email, and role (the presets allowed for that kind). Office is the agency's office, as there is one per agency. No
  teams yet: `team` is unused (no code reads or writes it) and is its own decision.
- **The draft** is stored in `agent_invite.draft` with `v: 2`. v1 drafts (no `v`) stay valid: claim, edit, resend and
  the invite list accept both shapes. `inviteAgentDraftSchema` (v1) is not edited; v2 is a new schema beside it. v1 is
  removed in a later ADR, once no v1 invite can be pending anywhere.
- **The claim** writes user and membership with the kind. For an agent it writes an `agent_profile` with legal and display
  names only; licence, territory and mobile stay empty until the agent fills them in.
- **Complete your profile** (agent desk, new): mobile, licence number, class and expiry, territory suburbs and radius,
  languages, specialties, bio, photo. New action `profile:edit_own`: an active member editing their own profile's
  fields, never commission, role or kind. Until it is done, the desk shows a banner and the Team page marks the member
  "Profile incomplete". Nothing else is blocked in v1.
- **Commission** tier and split are the agency's decision: the admin sets them on Edit Agent, never the agent.
- **After sending**, the screen shows the link with Copy, whether the email went, and when it expires. Errors at invite
  are named: already a member, already invited (with time left), not enough seats. At claim, the joining person is told
  when they are active in another agency (ADR 0030, one active agency per person), as today.
- **Pending invites:** resend (new expiry), edit (an email change rotates the token, as today), withdraw.
- **Expiry: 72 hours**, the code's default (`AGENT_INVITE_TTL_MINUTES` still overrides it). It ships in the same
  release as ADR 0142, never before it. Pending invites keep the expiry they were sent with.
- **Seats:** the invite is also refused when active members plus live pending invites already fill the plan's seats.
  The claim keeps its own check.
- **Removed with this:** the wizard folder, its six help entries (`help/pages.ts`) and the two Team page links to it.
  Its permission toggles are retired in ADR 0143.
