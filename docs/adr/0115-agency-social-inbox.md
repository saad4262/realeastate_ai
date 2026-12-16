# ADR 0115 — The agency's own Facebook Page and Instagram: a social inbox read for intent

**Status:** ACCEPTED, 2026-12-10 (Phase 2B; the client, through the user: no monitoring of anyone's personal social
media — only what people send the agency's OWN Pages). Meta's docs read 2026-12-10 (Graph API v27.0). Migration 0117.

## Decision
1. **Connect.** `meta_pages` is an integration (ADR 0020), agency-owned only (a CHECK): an owner or admin signs in with
   Facebook (`pages_show_list`, `pages_manage_metadata`, `pages_read_engagement`, `pages_messaging`, `instagram_basic`,
   `instagram_manage_comments`, `instagram_manage_messages`). The short-lived user token is swapped for a long-lived one
   (~60 days, no refresh token: "refresh" swaps it again while valid). Every Graph call carries `appsecret_proof`.
2. **Pages.** `/social` lists the Pages that account manages (`/me/accounts`, with the linked Instagram account);
   Connect subscribes the app to the Page (`POST /{page}/subscribed_apps`, `messages,feed`, network before the write)
   and stores `social_page` rows (Facebook, and Instagram beside it) with the Page token encrypted (slot `page_token`).
   Page tokens from a long-lived user token do not expire, so a lapsed user login does not stop the inbox. One agency
   per Page (unique). Disconnect tells Meta (best effort) and deletes the rows **and their messages**.
3. **Webhook** `/api/social/meta/webhook` on the console (public in middleware): GET echoes `hub.challenge` for our
   `META_WEBHOOK_VERIFY_TOKEN`; POST is read only if `X-Hub-Signature-256` is the HMAC-SHA256 of the exact body under
   `META_APP_SECRET` (constant time). The agency is the connected Page's, never the body's. Stored: Page DMs, new Page
   comments, Instagram DMs and comments — never the Page's own words (echoes, its own comments), edits or text-less
   attachments. A retried delivery is the same row (unique external id). `social_identity` keeps the sender's
   page-scoped id and shown name.
4. **Intent.** The minute tick's `socialIntent` reads new messages (ADR 0078's pattern): one short model call, a word —
   selling, buying, renting, other, not sure — never a number (#4) and never a reply (#7), metered as
   `social:understand` (#3) under the background AI's daily cap. Prompt `social-intent@v1`, the text treated as data.
5. **Who sees it.** `social:read` / `social:manage`: owners and admins (like `lead:read_all`). An owner ties a sender
   to a contact **by that contact's email** — never by a matching name. Once tied, the contact's Messages tab (built
   empty by ADR 0083) shows the messages to anyone who may read the contact.
6. **The morning alert.** A tied contact whose message was read as selling or buying in the last 7 days is an
   interest line in the Morning Brief ("…wrote to <Page> about selling once this week"), first among sellers. It needs
   no website switch (ADR 0114 §6): it is what they chose to send the agency.

## What Meta must approve (outside the code)
App Review for every permission above (the agency's Pages are not the app's own business's), Business Verification
for Advanced Access, a Privacy Policy URL and a data-deletion instructions URL (the privacy policy's section), the
webhook callback and verify token in the App Dashboard, and Instagram webhooks subscribed there (they cannot be set
per Page). Until then only the app's own testers' Pages can connect.

## Not done (named, not built)
Replying from the console (stays in Facebook/Instagram; the 24-hour messaging window would apply). Lead Ads. Names for
DM senders (Meta's message event carries only an id; a profile call per sender is a later step). Instagram payloads
were parsed from Meta's sibling docs — the Instagram fields page answered 404 on 2026-12-10 (`shortcut:` in
`social/webhook.ts`); check against the first live delivery (TEST-PLAN DL8).

## Alternatives
Scraping or watching personal profiles (refused, ADR 0114). Matching senders to contacts by name (strangers). A job
per message (the tick, as ADR 0078, is simpler and already budgeted).
