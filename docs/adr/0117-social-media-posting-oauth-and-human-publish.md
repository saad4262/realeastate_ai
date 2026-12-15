# ADR 0117 — Posting to Facebook, Instagram, LinkedIn and TikTok: OAuth connections, a human presses Publish

**Status:** ACCEPTED, 2026-12-15 (ROADMAP #26, organic posts only; the user). Built on ADR 0115's Meta connection.
**Amended by ADR 0118** (same day): Facebook Pages and Instagram are separate connections (Instagram on its own
login), each a person's or the agency's; agents choose their own Pages; LinkedIn Company Pages are built.
Docs read 2026-12-15: Meta Graph v27.0 (Pages posts, Page videos, Instagram content publishing, IG media,
content_publishing_limit, data-deletion callback); LinkedIn (Sign In with OpenID Connect, Posts, Images, Videos,
authorization code flow, Community Management overview); TikTok (Login Kit web, token/refresh/revoke, Content Posting
direct post, creator_info, post status, media transfer guide, content sharing guidelines). Migration 0119.

## Context
Agents and agencies want to post a listing's photos or video to their own social accounts from the console, with the
AI drafting the caption. Each platform gates posting behind its own app review, and nothing may go out in an agency's
name without a person approving it (CLAUDE.md #7).

## Decision
1. **Connections are integrations (ADR 0020).** Facebook Pages and Instagram reuse ADR 0115's `meta_pages` (agency only)
   and its `social_page` rows (encrypted Page token), with two more scopes: `pages_manage_posts`,
   `instagram_content_publish`. New providers: `linkedin` (a person's own profile: `openid profile w_member_social`,
   user only) and `tiktok` (`user.info.basic,video.publish`, user or agency). No separate `facebook`/`instagram`
   providers: one Facebook Login gives both, and a second one would be a second token for the same Pages.
2. **A post and its targets.** `social_post` (caption, media keys, owner `agency`|`user`, status `draft` → `scheduled` →
   `publishing` → `published`|`failed`, who approved and when) and `social_post_target` (one per account: platform,
   the `social_page` or `integration_account`, per-target status, progress state, the platform's post id and link,
   attempts, last error). **A CHECK makes every non-draft post carry `approved_at`**; only the Publish/Schedule
   actions set it, as the person, after `social_post:manage` and a fresh check of every target. The AI only ever
   writes drafts: the composer's "Draft with AI" fills the caption, the assistant's `draft_social_post` card saves a
   draft. Nothing the model writes reaches a platform until a person presses Publish now or Schedule.
3. **Who.** `social_post:create` any member who may write; `social_post:read`/`social_post:manage` the author, and
   owners/admins for every post. An agency Page or the agency's TikTok as a target needs `social:manage` (owners and
   admins, ADR 0020's amendment); a person's own LinkedIn/TikTok needs `integration:use` on it — re-asked as the
   approver when the worker publishes.
4. **Media.** A PRIVATE bucket `social-media`, uploaded by the browser to a signed URL (the documents pattern), HEADed
   and sniffed before it is recorded. JPEG photos only (Instagram accepts nothing else), up to 8 MB and 10 per post; or
   one MP4/MOV video up to 200 MB. Meta fetches a 24-hour signed link; LinkedIn and TikTok get the bytes from us.
5. **Publishing is a worker** (`socialPublish` on the minute tick, web cron). It claims due approved posts, then steps
   their targets one at a time (stopping after 15 s; a step stops starting upload parts after 15 s), keeping progress
   in `social_post_target.state`. "Publish now" runs the first step in the button's request for photos and text only;
   a video always waits for the tick, never the request's time limit:
   - Facebook: `/feed` (text or link), `/photos` (`url`, one photo), unpublished photos + `attached_media` (several),
     `/videos` (`file_url`). Published on the call.
   - Instagram: a container (`image_url`, `REELS` + `video_url`, or `CAROUSEL` of image children), then
     `status_code` polled until `FINISHED`, then `media_publish`. `ERROR`/`EXPIRED` fail. 50 posts a day per account.
   - LinkedIn: Images API (`initializeUpload`, PUT) or Videos API (`initializeUpload`, parts by `firstByte`/
     `lastByte`, `finalizeUpload` with the ETags, polled until `AVAILABLE`), then `POST /rest/posts`, author
     `urn:li:person:{sub}`. One photo or one video a post.
   - TikTok: video only, `FILE_UPLOAD` (PULL_FROM_URL needs a domain verified with TikTok; Storage is not ours), up to
     10 MB chunks (as many as fit a step's 15 s), then `status/fetch` until `PUBLISH_COMPLETE`/`FAILED`. `creator_info` is asked before
     init; the privacy level must be one it offers. **Until `TIKTOK_AUDITED=1`, the privacy is forced to `SELF_ONLY`**
     (TikTok refuses anything else from an unaudited app) and the composer says so.
   A transient failure retries with backoff (5 tries); a refused token marks the target failed with "reconnect".
   An agency whose sends are paused (PLATFORM-PLAN 3.7) is held, not failed.
6. **Dev without the platforms.** `INTEGRATIONS_STUB=1` (refused in production) already fakes every OAuth consent;
   a stub token now also lists two pretend Pages (one with Instagram) and publishes through a mock that answers like
   the platform, including a processing delay (~20 s, so the next tick finishes it) and a failure for a caption with
   `#mockfail`. One switch for every connector, not a second `SOCIAL_MOCK_MODE`.
7. **Meta data deletion.** `/api/social/meta/data-deletion` verifies the `signed_request` (HMAC-SHA256, app secret),
   deletes that Facebook user's `meta_pages` connection and clears the Page tokens it gave, and answers `{url,
   confirmation_code}`; the web's `/data-deletion` page explains deletion for every platform.

## Not built (named)
LinkedIn Company Pages: same Posts API with `urn:li:organization:` (the publisher takes either author), but the
Community Management API must be the ONLY product on its LinkedIn app and needs Standard-tier approval with a
screencast — a separate app, provider and Page picker, after the domain. TikTok photo posts (PULL_FROM_URL only). Paid
ads. Reading comments or insights back. Editing a published post.

## Alternatives
Posting from the browser with the person's token (tokens would leave the server). Publishing inside the button's
request (Instagram and TikTok take minutes to process; a 60 s function cannot wait). A scheduler per platform
(Facebook can schedule, the others cannot: one worker is simpler and the same for all).

## Consequences
Reconnecting Facebook is needed once for the two new scopes. A process killed between a platform accepting a post and
our row recording it can post twice on retry (rare; the lease is 5 minutes). Meta, LinkedIn and TikTok each need app
review before anyone outside their test users can connect: `docs/SOCIAL_REVIEW_CHECKLIST.md`.
