# 0147: The three ad slots on /search and /sold are set by the platform admin

**Status:** accepted 2026-12-30 (the user: "user side pa 3 adds hain wo admin lga skke, admin jo add lgaie wohi user side
pa show ho").

## Decision
- One table, `site_ad` (slot 1–3 primary key): image key, click-through link, alt text, live. Server-only (RLS on, no
  grants, ADR 0017). The same three ads show beside /search and /sold results.
- Written only by `platform:manage` (a platform admin, never a view; an admin write like ADR 0050/0128) through core's
  `saveSiteAd`, with a `platform_action` row (`site_ad_saved`) in the same transaction.
- The image goes to the public media bucket under `ads/<adminUserId>/<uuid>.<ext>` by the existing signed-upload flow;
  a replaced image's file is deleted after the save. The link must be http(s).
- A slot with no live ad shows its "AD n" placeholder, as before. The web caches the ads under the listings tag, so a
  save clears them through the existing `/api/revalidate`.

## Consequences
Migration 0135. Not built: scheduling, per-page targeting, click counting.
