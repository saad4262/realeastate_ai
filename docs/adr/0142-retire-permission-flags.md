# 0142: Retire the onboarding permission toggles

**Status:** accepted 2026-12-27 (the user).

**Context.** The wizard's Permissions step stores five toggles in `agent_profile.permission_flags` ("Listings Management
& AI Studio", "Trust Account & Deposit Ledger", "Territory Restricted CRM Allocation", "Autonomous Marketing Cap",
"Mandatory FIDO2 / Passkey Auth"), all on by default, and the Team page shows them. Nothing reads them: `can()` never
has, and there is no trust ledger or passkey requirement. An owner may believe they restrict an agent.

- **Stop writing them:** v2 invites (ADR 0140) carry no flags. The Team page stops showing them.
- **Never enforce them retroactively:** turning stored flags into rules would force passkeys on every agent invited with
  the defaults and open a module that does not exist.
- **Keep the column and its values** (no migration, no data loss). Dropping it is a later cleanup.
- **What a role can do** is shown read-only, written from `can()`'s rules, never edited. Custom roles, per-person
  overrides and the Stitch permission matrix are out (the user, 2026-12-27).
- `operational_role` stays for old rows. v2 picks `membership.role` directly.
