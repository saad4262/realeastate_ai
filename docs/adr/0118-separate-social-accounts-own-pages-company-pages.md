# ADR 0118 — Facebook and Instagram as separate connections, everyone's own accounts, LinkedIn Company Pages

**Status:** ACCEPTED, 2026-12-15 (the user: "agents sb apna account rkien, agencies apna"; Facebook and Instagram
"alehda"; Instagram "apna login, poora alag"; LinkedIn "Company Page bana do"). Amends ADR 0115 and ADR 0117.
Docs read 2026-12-15: Instagram API with Instagram Login (business login, get started, content publishing, webhooks,
access_token, refresh_access_token); LinkedIn Community Management (organization access control by role, organization
lookup, overview, app review, increasing access, posts API, programmatic refresh tokens). Migration 0120.

## Context
ADR 0115/0117 gave one "Facebook & Instagram (the agency's Pages)" connection, agency-only, with Instagram reached
through the Page it is linked to, and no LinkedIn for the agency. The user wants each side to hold its own accounts,
Facebook and Instagram apart, and the agency on LinkedIn too.

## Decision
1. **Facebook Pages** (`meta_pages`, Facebook Login) — a person's OR the agency's. No Instagram scopes any more. Pages
   are chosen after connecting (Social posts, or Social inbox for the agency): `social_page.owner_user_id` null = the
   agency's (subscribed to webhooks, feeds the inbox), else that person's own (posting only — never subscribed, never
   in the inbox, never offered to anyone else). One agency per Page for the inbox (partial unique index); a person may
   also post to the same Page as theirs.
2. **Instagram** (`instagram`, Instagram API with Instagram Login) — a person's OR the agency's professional account,
   no Facebook Page needed. Its own "Instagram App ID"/secret (`INSTAGRAM_APP_ID/SECRET`) in the same Meta app.
   The 60-day token renews itself (`ig_refresh_token`), so it is stored as its own refresh token. Posting goes to
   `graph.instagram.com` with the account's token as `user_id` (the IG_ID, also the webhook `entry.id`). The agency's
   account is chosen on Social inbox to receive its messages and comments (`/me/subscribed_apps`); posting to it
   needs no choice.
3. **LinkedIn Company Page** (`linkedin_org`) — the agency's. A SECOND LinkedIn app (`LINKEDIN_ORG_CLIENT_ID/SECRET`):
   the Community Management API must be alone on its app, so no OpenID there. Scopes `rw_organization_admin`,
   `w_organization_social`. Company Pages are listed from `organizationAcls` (approved ADMINISTRATOR, CONTENT_ADMINISTRATOR,
   DIRECT_SPONSORED_CONTENT_POSTER), named one at a time (the Development tier allows no batch reads), and chosen like
   a Page; posts go out as `urn:li:organization:{id}` with the connection's token (renewed by `withAccessToken`).
4. **LinkedIn (your profile)** and **TikTok** are unchanged (a person's; TikTok also the agency's).
5. The worker asks again, as the approver: a person's own Page only for that person; the agency's Pages and Company
   Pages `social:manage` (+ `integration:use` for the Company Page connection).
6. Webhooks and data deletion accept either secret (Meta app or Instagram app). Instagram's own login puts a change
   straight on the entry (`field`, `value`), not in `changes[]`; both are read. A person's own Pages go with their
   connection when Meta asks for deletion; the agency's keep only their messages.

## Not built
Replying from the inbox; an agent's own Page or Instagram in the inbox; Instagram's resumable upload (Facebook Login
only); LinkedIn Company Page analytics or comments.

## Consequences
Anyone who connected "Facebook & Instagram" reconnects Facebook Pages and connects Instagram on its own card (nobody
had on production: no Meta keys were set). Meta's review now covers the `instagram_business_*` permissions too;
LinkedIn Company Pages need Community Management Development, then Standard tier, before anyone outside the app's
own admins can use them. Shortcuts named in code: the Instagram subscribe call and webhook secret (Meta's setup page
answered 404), and the `CONTENT_ADMIN`/`CONTENT_ADMINISTRATOR` spelling.
