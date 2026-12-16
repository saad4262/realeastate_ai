# 0120: The buyer's site is a workspace: one sidebar, the guide first, agents as chats

**Status:** accepted 2026-12-14 (the user, from a reference design; layout only, our name and colours). Amends ADR 0110's header and ADR 0080's Skills page.

- **One sidebar** (New search, Scheduled tasks, Agents, Home, Favourites, My agents, Searches, account, bell) for `/`, `/chat`, `/home` and `/account/*`.
  It lives in the route group's layout `app/(workspace)/`, so a tab change swaps only the page. URLs are unchanged. Search, sold, suburb, listing, property and compare joined it on 2026-12-15 (the user's answer); their content, caching and links did not change.
- **`/home` stays static:** the layout never reads a session. A page that read one hands the sidebar its rows; otherwise the browser asks `/api/sidebar` once.
- **An agent is a consumer skill** (same catalog, same switches). `/chat?agent=<key>` opens the guide with that agent named; the guide itself still does everything.
  Favourite agents: `consumer_skill_favourite` (migration 0122), under the same `consumer_skill:read/manage` permissions.
- **Notifications:** the bell reads the same meetings and emails as `/account/meetings`. "Read" is kept in the browser for now.
- **Fonts:** Instrument Sans, Newsreader, Alata, self-hosted. `FONT_SET = 'portal'` in `app/site-fonts.ts` brings the old ones back.
- **Known limits (next):** which agent a chat belongs to is read off its title until `chat_thread.agent_key` exists; an agent is not yet held to its own tools.
