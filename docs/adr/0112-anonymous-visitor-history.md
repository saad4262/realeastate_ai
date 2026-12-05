# ADR 0112 — A signed-out visitor's chats and searches are kept, and join their account

**Status:** ACCEPTED, 2026-12-05. The client, through the user: anonymous visitors are remembered by a browser
cookie (not the IP), their chats and searches are kept and shown again on that browser, signing up joins them to
the account, and the admin sees unique visitors, their activity and how many became users. "Do it and we will
check it later with them" (their lawyer). Builds on ADR 0111, which it amends.

## Decision
1. **Chats.** `chat_thread.visitor_id` (migration 0114); `chat_thread.user_id` and `chat_message.user_id` become
   nullable. A signed-out visitor's guide conversation is saved against their `lah_vid` cookie, and `/chat` lists
   and reopens them on that browser. Kept 90 days like every chat (`CHAT_RETENTION_DAYS`).
2. **Who owns a thread.** A user through `can()`, as before. A visitor is not an `Actor` (no account), so core
   matches the row: `visitor_id` = the cookie AND `user_id is null`. The cookie is httpOnly and read only on the
   server; the browser never names the visitor.
3. **Searches.** A signed-out search now keeps its filters (ADR 0111 kept place and channel only).
4. **Joining.** Signing in or up claims the browser (ADR 0111 §6) and now its chats too, in the same statement.
   An emailed link (auth/callback) claims as well, closing ADR 0111's shortcut.
5. **Signing out forgets the browser.** The `lah_vid` cookie is deleted, so the next person on a shared computer
   is a new visitor: they do not see the last person's chats and theirs do not join that account. Replaces ADR
   0111's "the cookie stays" (an account has no question limit, so nothing is gained by signing out).
6. **Admin.** The dashboard counts visitors (total, online now, joined to an account); a visitor's page shows
   their searches with filters, views, and how many chats and guide searches they had. Never chat text, as in
   ADR 0111: once they sign up, it is a user's chat like any other.
7. **Presence.** The once-a-minute ping now also marks a known visitor as seen (written at most once a minute). It
   never creates one: a visitor starts with a search, a listing view or a guide question. On a first visit the ping
   and the page's beacon leave together without a cookie, and each would otherwise mint its own visitor.
8. **Notice.** A dismissible cookie notice on the public site, and the privacy policy says all of this.

## Consequences
Phone and laptop are two visitors until the person signs in on both. Incognito or cleared cookies start a new
visitor. Retention unchanged: chats 90 days, visitors and their activity 13 months after the last visit.
Legal review of the policy text is pending with the client's lawyer.
