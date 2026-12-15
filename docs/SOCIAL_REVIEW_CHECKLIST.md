# Social posting — app review checklist (ADR 0117)

For whoever submits the Meta, LinkedIn and TikTok apps for review. **Start only after `findoraaus.com.au` and the
console hosts answer over HTTPS**: every platform checks the privacy policy, terms and redirect URLs on the real domain.
Until then, everything is tested with `INTEGRATIONS_STUB=1` on DEV (pretend accounts, mock publishing).

Pages every review asks for (already built, check they load on the real domain):

| What | URL |
|---|---|
| Privacy policy (has a "Connected social media accounts" section) | `https://findoraaus.com.au/privacy-policy` (also `/privacy`) |
| Terms of service | `https://findoraaus.com.au/terms-of-service` (also `/terms`) |
| Data deletion instructions | `https://findoraaus.com.au/data-deletion` |
| Meta data-deletion callback | `https://agency.findoraaus.com.au/api/social/meta/data-deletion` |
| OAuth redirect (every platform) | `https://agency.findoraaus.com.au/api/integrations/oauth/return` |

Before submitting anything: replace the `[placeholders]` in `apps/web/app/(legal)/legal.ts` (company, ABN, address,
privacy email) — every reviewer reads them — and have the client's lawyer read the privacy policy's new section.

---

## 1. Meta (Facebook Pages + Instagram) — one app, already used by the Social inbox (ADR 0115)

**Scopes** (`packages/core/src/integrations/providers.ts`, `meta_pages`): `pages_show_list`, `pages_manage_metadata`,
`pages_read_engagement`, `pages_messaging`, `instagram_basic`, `instagram_manage_comments`,
`instagram_manage_messages`, and for posting `pages_manage_posts`, `instagram_content_publish`.

Steps (App Dashboard, developers.facebook.com):
1. App type Business. Add products **Facebook Login for Business** and **Instagram** (API setup with Facebook Login),
   **Webhooks** (ADR 0115).
2. Settings → Basic: App domains `findoraaus.com.au`; Privacy Policy URL; Terms URL; **User data deletion → Data
   deletion callback URL** = the callback above; category; icon (1024×1024); contact email.
3. Facebook Login → Settings: Valid OAuth Redirect URIs = the redirect above (exactly). Client and Web OAuth login on.
4. **Business Verification** (Business Settings → Security Centre) — needed for Advanced Access.
5. App Review → Permissions and features: request **Advanced Access** for each scope above. For each, write how it is
   used (copy the "why" text from `providers.ts`) and attach the screencast below.
6. Vercel (Agent + Agency projects): `META_APP_ID`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN` (ADR 0115).
7. After approval: switch the app to **Live**. Every agency that connected before reconnects once (new scopes).

**Screencast script (Meta, ~3 minutes, one take, English captions on):**
1. Sign in as an agency owner at `agency.findoraaus.com.au`. Open Connectors → "Facebook & Instagram (the agency's
   Pages)" → Connect. Show Facebook's consent screen with every permission, approve.
2. Social inbox → "choose its Pages" → Connect a Page that has an Instagram professional account linked
   (`pages_show_list`, `pages_manage_metadata`, `instagram_basic`).
3. Send a message and a comment to the Page from another account; show them arriving in Social inbox
   (`pages_messaging`, `pages_read_engagement`, `instagram_manage_messages`, `instagram_manage_comments`).
4. Social posts → New post → pick a listing → "Draft with AI" → edit the caption → add a photo → tick the Facebook
   Page and the Instagram account → show the preview → **Publish now** (say: "nothing is posted until a person
   presses Publish"). Wait for both to show "posted"; open each link and show the post on Facebook and Instagram
   (`pages_manage_posts`, `instagram_content_publish`).
5. Disconnect the Page; then show the data deletion page.

## 2. LinkedIn (a member's own profile)

**Scopes** (`linkedin`): `openid`, `profile` (product "Sign In with LinkedIn using OpenID Connect") and
`w_member_social` (product "Share on LinkedIn"). Both products are self-serve — no review for posting as the member.

Steps (linkedin.com/developers):
1. Create an app tied to the client's **LinkedIn Company Page** (it must exist, and an admin of it verifies the app).
2. Products: add "Sign In with LinkedIn using OpenID Connect" and "Share on LinkedIn".
3. Auth: Authorized redirect URL = the redirect above. Copy Client ID / Client Secret.
4. Vercel (Agent + Agency): `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`.
5. Test with a real profile: connect in Connectors (agent side), publish a text post, a photo post and a video post.
   Check: the post shows under the right person (`urn:li:person:{sub}`, TEST-PLAN SP3); `( ) # @ _` in a caption are
   shown, not cut (little-text escaping, `shortcut:` in `publishers.ts`).
6. Before 2027-11: bump `LINKEDIN_VERSION` in `packages/core/src/social/publishers.ts` (LinkedIn retires versions
   after about a year).

**Company Pages (phase 2, not built):** the **Community Management API** must be the ONLY product on its app — so a
SECOND LinkedIn app. Apply for Development tier (limited calls), then Standard tier with a screencast of each use
case. Then: a `linkedin_org` provider with `w_organization_social` on that app, a Page picker, and targets whose
account id is `urn:li:organization:{id}` (the publisher already takes it — see its test).

## 3. TikTok (Content Posting API, direct post)

**Scopes** (`tiktok`): `user.info.basic`, `video.publish`.

Steps (developers.tiktok.com):
1. Create an app (organisation = the client). Platforms: Web; website URL = `https://findoraaus.com.au`; Terms and
   Privacy URLs above.
2. Add products **Login Kit** (redirect URI = the redirect above; https only, no query string) and **Content Posting
   API** with **Direct Post** on.
3. Vercel (Agent + Agency): `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`. Leave `TIKTOK_AUDITED` unset.
4. Before the audit, every post is private: TikTok allows up to 5 users a day and `SELF_ONLY` only, and the code
   forces `SELF_ONLY` until `TIKTOK_AUDITED=1` (the composer says so). Test with the client's own account set to
   private.
5. Submit the **Content Posting API audit**: TikTok checks the UX rules, all of which the composer follows — the
   creator's nickname shown (creator_info on every render), privacy chosen from creator_info's list with no default,
   comments/Duet/Stitch off until switched on and greyed out where the account disabled them, the commercial content
   disclosure ("Promotes your own business", "Branded content", never private), the Music Usage Confirmation line,
   a preview before posting, no watermark, and "processing can take a few minutes".
6. After TikTok approves: set `TIKTOK_AUDITED=1` on Vercel. Public posts are then possible.
7. Later, optional: verify `findoraaus.com.au` under URL properties and serve media from it, so videos can use
   `PULL_FROM_URL` (and photo posts become possible) instead of our chunked `FILE_UPLOAD`.

**Screencast script (TikTok audit):** connect TikTok in Connectors → consent screen → Social posts → New post → upload
an MP4 → tick TikTok → show the nickname, choose "Only me", show the interaction and disclosure switches → Publish now
→ show "processing", then "posted" → open TikTok and show the private video. Then disconnect.

---

## After any approval
- TEST-PLAN SP1–SP8 on production with a real account each.
- Watch the minute cron's `socialPublish` result for `failed` targets for a day; each failure's reason is on the post.
