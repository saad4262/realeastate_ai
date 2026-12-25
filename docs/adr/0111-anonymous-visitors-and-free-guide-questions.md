# ADR 0111 — Anonymous visitors: a cookie id, a hashed IP, and five free guide questions

**Status:** ACCEPTED, 2026-12-03; amended by ADR 0112 (chats kept, filters kept, sign-out forgets the browser) (the user, Roman Urdu: an Agencies tab with phone, an Agents sub-tab under it,
and a Users tab that also keeps a record of people who are not signed in, "IP address or some identifier", with a
prompt to register after a few prompts). Chosen with the user: a cookie id plus a hashed IP; 5 free questions;
then the server refuses until they sign in; the admin sees activity and a question count, never chat text.

## Context
ADR 0051 counted anonymous visitors only: no id, so the admin could not tell one from another, and the public
guide had no limit for them but the per-IP rate (10 a minute) and the platform's AI budget.

## Decision
1. `site_visitor` (migration 0113): `id` = the `lah_vid` cookie (random uuid, httpOnly, 1 year), `ip_hash`
   (HMAC-SHA256 of the IP under `sessionHeaderSecret()`, prefixed `site-visitor-ip:`; null without a secret),
   `first_seen_at`, `last_seen_at`, `guide_questions`. The raw IP is never stored. RLS on, no grant (ADR 0017).
2. `site_activity.visitor_id`: an anonymous search or listing view names the visitor. Filters stay signed-in only.
3. The guide (`/api/chat`, signed out): one statement takes a question (`guide_questions < 5`, upsert); none left
   → 403 `sign_up_required` before the model is paid for, and the chat shows Sign up / Sign in.
4. Admin → Users has a "Not signed in" list and a visitor page (activity, questions, first/last seen, IP group).
5. Privacy policy says so.
6. Signing in (or signing up with a session) on that browser claims it: `site_visitor.user_id` is set and its
   anonymous `site_activity` rows get the `user_id` too, in one statement. A browser already claimed by someone else
   stays theirs (a shared computer). The cookie stays, so the question count survives a sign-out.
7. Old visitors go with site activity: 13 months after the last visit (retention purge).
8. Added the same day, the user's go on the admin's gaps: a Failed work page (dead jobs and workflow events, with
   replay; PLATFORM-PLAN 3.1), AI credits given by a platform admin (`ai_credit_grant` `source: 'admin'`, a reason,
   recorded as `credits_granted`), and an Access log of every admin page view (`platform_view_log_created_idx`).

## Alternatives
Raw IP (personal information under the APPs, more to protect). Cookie only (no grouping). A soft, dismissible
nudge (no saving on the model). Storing anonymous chat text (not wanted).

## Consequences
Clearing cookies resets the five questions; the per-IP rate and the AI budget still cap a script. A sign-in through
the emailed link (auth/callback) does not claim the browser; the next password sign-in there does. Admin credits are
spent only on a paid plan; a trial runs on the daily limits.

## Amended 2026-12-25 (the user): no free questions; one sign-in popup
- The guide needs an account. `/api/chat` answers a signed-out turn `401 sign_up_required` before any key, cap, read or model,
  and the chat's Send opens the sign-in popup at once (the words stay in the box). `takeGuideQuestion` and
  `GUIDE_FREE_QUESTIONS` are no longer called by the chat; visitor counting, activity and old visitor chats (ADR 0112) are unchanged.
- One popup for every sign-in on the public site (`components/sign-in-dialog.tsx`, mounted in the root layout): any same-site
  link to `/login` or `/signup` opens it instead of the page, and code calls `openSignIn()`. The forms are the pages' own
  (`app/(auth)/forms.tsx`), posting to the same actions; an error lands on the page, which says it.
- Not gated: the Help window, search, listing pages.

## Amended again 2026-12-25 (the user): the popup is the only sign-in; light by default
- Sign in, sign up, forgot password and set a new password all happen in the popup, with their errors and "check your
  email" steps inside it (actions return state; success still redirects with the session). `/login`, `/signup`,
  `/forgot` and `/reset` are no longer pages: each redirects to `/?auth=<mode>` with `next` and `error`, and the popup
  opens there. They stay as addresses because middleware, account actions, the email callback and old links use them.
- The public site's theme is Light unless the person picks Dark or System (System is now stored as `theme=system`).
