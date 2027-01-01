# 0151: Website accounts have their own sign-in, apart from the console

**Status:** accepted 2026-12-30 (the user: the agent or agency email may be used on the user side too, but as its own
registration: a console login must not sign anyone in on the website; "alag account, alag password").

**Context.** Website and console share one Supabase project and a cookie on `COOKIE_DOMAIN` (ADR 0003): one email is
one account with one password, a console sign-in is also a website sign-in, and the website sends a member on to the
console (ADR 0148). Supabase allows one account per email per project, and `user.email` is unique.

**Decision.**
- The website signs in against its OWN Supabase project (`NEXT_PUBLIC_WEB_SUPABASE_URL`,
  `NEXT_PUBLIC_WEB_SUPABASE_PUBLISHABLE_KEY`, `WEB_SUPABASE_SERVICE_ROLE_KEY`; DEV and PROD, both Sydney). The web
  app declares its realm in `next.config` (`NEXT_PUBLIC_AUTH_REALM=web`), so the shared `.env.local` serves both apps.
  Its cookie name carries the other project's ref, so a console session is never a website session. Storage, the
  database and every other Supabase use stay on the main project.
- `user.realm` (`console` | `web`) and `unique(email, realm)` replace `unique(email)`. `user.id` is still the auth id
  (#14), each from its own project. The website writes `web` rows only; the console writes `console` rows.
- A person found by email names a realm: members, invites and staff look in `console`; buyers (site history,
  intent, listing activity, inbound mail) in `web`.
- Reviews: "self review" also refuses a website account whose email belongs to a member of that agency, and "email
  verified" comes from the website's own auth, not `auth.users` (which now holds only console accounts).
- The orphaned-email release and account deletion talk to the project of the row's realm.
- Until the web env is set, the website falls back to the main project (today's behaviour). Production goes live only
  with it set, after existing website accounts are moved (same id, password hash kept: nobody resets a password).

**Backfill.** `console` for anyone with a membership, a platform-admin row or an invite, or who signed up on the
console (its sign-up writes `name` into the metadata); `web` for everyone else. The ambiguous rows are listed for the
user before production.

**Consequences.** The same person can hold a console account and a website account with different passwords; buyer
data made with the console login before the split stays with that account. A second Supabase project per environment
(cost, its own auth settings and email templates).
