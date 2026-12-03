# ADR 0109 — Nearby places from Google, and the guide remembers the homes on screen

**Status:** accepted, 2026-12-03 (the user: Google Places for every kind of place, behind a toggle; fix the lost house).

**Context.** Asked "how many schools, banks and grocery stores near this house?", the guide had no tool for it and sent
the buyer to Google Maps. It had also lost the house: prior turns are replayed as text plus a `{query, matched, shown}`
citation, with no listing ids, so "this house" on a later turn had nothing to point at.

**Decision.**
1. **`nearby_places`**, a new consumer skill (Nearby AI, `answers`). One listing id and up to five Google place types
   (`school`, `bank`, `supermarket`, `park`, `hospital`, `train_station`, …). Core reads the listing's own coordinates
   (never the model's or the browser's) and asks Places API (New) `searchNearby`, nearest first. Distances are
   straight-line, computed in core; the model only quotes them (#4). The answer credits Google Maps.
2. **Behind a platform flag, off by default:** `NEARBY_PLACES_ENABLED=1`. Off (or paused with `CONSUMER_SKILLS_PAUSED`):
   the tool is not in the list, the prompt does not mention it, and the Skills page does not show it. Two frozen tool
   lists and two prompts, so each deployment still has one cached prefix.
3. **Cost cap:** at most 10 Google requests per chat turn. Nothing is stored (Google's terms forbid caching the content).
4. **Homes on screen:** the browser sends the ids of the homes in its panel (`onScreen`, up to 24 UUIDs, nothing else).
   The server reads their addresses from public listings and hands the model a server-written `<homes_on_screen>` block
   with each id, so "this one", "these" or an address on screen needs no second question. An id that is not a public
   listing is dropped.
5. Prompt `property-chat@v22` (v21 said "never send"; Haiku still named Google Maps): never name, suggest or recommend another site;
   `@v22+nearby` adds the tool's rules.

**Consequences.** Every nearby call costs Google money (Nearby Search Pro); the per-turn cap and the AI daily cap bound it,
and a daily quota on the key in the Google console is the hard stop. Needs "Places API (New)" enabled on the key.
