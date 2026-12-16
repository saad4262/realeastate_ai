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

## 1. Meta (Facebook Pages, and Instagram on its own login) — one Meta app, two products (ADR 0115, 0118)

**Facebook Pages scopes** (`meta_pages`, Facebook Login): `pages_show_list`, `pages_manage_metadata`,
`pages_read_engagement`, `pages_messaging`, `pages_manage_posts`.
**Instagram scopes** (`instagram`, Instagram API with Instagram Login — no Facebook Page needed):
`instagram_business_basic`, `instagram_business_content_publish`, `instagram_business_manage_messages`,
`instagram_business_manage_comments`.

Steps (App Dashboard, developers.facebook.com):
1. App type Business. Add products **Facebook Login for Business**, **Instagram** (API setup with **Instagram login**)
   and **Webhooks** (Page and Instagram).
2. Settings → Basic: App domains `findoraaus.com.au`; Privacy Policy URL; Terms URL; **User data deletion → Data
   deletion callback URL** = the callback above; category; icon (1024×1024); contact email.
3. Facebook Login → Settings: Valid OAuth Redirect URIs = the redirect above (exactly). Client and Web OAuth login on.
4. Instagram → API setup with Instagram login → Business login settings: **OAuth redirect URI** = the same redirect;
   **Deauthorize callback URL** and **Data deletion request URL** = the callback above. Copy the **Instagram App ID**
   and **Instagram app secret** (not the Meta app's).
5. **Business Verification** (Business Settings → Security Centre) — needed for Advanced Access.
6. App Review → Permissions and features: request **Advanced Access** for every scope above. For each, write how it is
   used (copy the "why" text from `providers.ts`) and attach the screencast below.
7. Vercel (Agent + Agency + web): `META_APP_ID`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `INSTAGRAM_APP_ID`,
   `INSTAGRAM_APP_SECRET`.
8. After approval: switch the app to **Live**. Anyone who connected the old "Facebook & Instagram" card reconnects
   Facebook Pages and connects Instagram on its own card.

**Screencast script (Meta, ~3 minutes, one take, English captions on):**
1. Sign in as an agency owner at `agency.findoraaus.com.au`. Open Connectors → "Facebook Pages" (the agency's) →
   Connect; show Facebook's consent screen with every permission, approve. Then "Instagram" → Connect; show
   Instagram's login and consent screen, approve.
2. Social inbox → Choose → Connect the Page (`pages_show_list`, `pages_manage_metadata`) and the Instagram account
   (`instagram_business_basic`, `instagram_business_manage_messages`, `instagram_business_manage_comments`).
3. Send a message and a comment to the Page from another account; show them arriving in Social inbox
   (`pages_messaging`, `pages_read_engagement`, `instagram_business_manage_messages`, `instagram_business_manage_comments`).
4. Social posts → New post → pick a listing → "Draft with AI" → edit the caption → add a photo → tick the Facebook
   Page and the Instagram account → show the preview → **Publish now** (say: "nothing is posted until a person
   presses Publish"). Wait for both to show "posted"; open each link and show the post on Facebook and Instagram
   (`pages_manage_posts`, `instagram_business_content_publish`).
5. Sign in as an agent at `agents.findoraaus.com.au`: Connectors → "Facebook Pages" (your own) → Connect → Social
   posts → Choose → their Page; a post to it. Show that the agency's Pages are not offered to the agent.
6. Disconnect the Page; then show the data deletion page.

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

## 2b. LinkedIn Company Pages (the agency's, ADR 0118) — a SECOND LinkedIn app

**Scopes** (`linkedin_org`): `rw_organization_admin` (list the Company Pages the member administers),
`w_organization_social` (post as the Page). The **Community Management API** must be the only product on its app —
so this is a separate app from the one above (no OpenID on it).

Steps (linkedin.com/developers):
1. Create a second app tied to the client's Company Page (verified by a Page admin). Products: request **Community
   Management API** only (Development tier: 500 calls a day, no batch reads — enough to test; the code names Pages one
   at a time).
2. Auth: Authorized redirect URL = the redirect above. Copy Client ID / Client Secret.
3. Vercel (Agent + Agency + web): `LINKEDIN_ORG_CLIENT_ID`, `LINKEDIN_ORG_CLIENT_SECRET`.
4. Test as a Page admin: Connectors → "LinkedIn Company Page" → Connect → Social posts → Choose → the Company Page →
   a text post and a photo post; they show on the Company Page as the Page (TEST-PLAN SP11).
5. Apply for **Standard tier** (My Apps → Products → Community Management API → request): company and product overview,
   use case "an agency posts listings it approved to its own Company Page", test credentials, privacy policy URL, and a
   downloadable screencast: connect → choose the Company Page → New post → Publish now → the post on LinkedIn.
6. Refresh tokens come only to approved Marketing partners; until then the card says "Expired — reconnect" after
   60 days.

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
