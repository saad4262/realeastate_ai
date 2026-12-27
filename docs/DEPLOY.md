# Deploying

One repository, one database, and — eventually — three domains across two
Vercel projects. This is the order to do it in and the things that bite.

## What is deployed today

| App            | Vercel project | Status                                      |
| -------------- | -------------- | ------------------------------------------- |
| `apps/web`     | one project    | deploys now, on a `*.vercel.app` URL        |
| `apps/console` | one project    | **blocked on a custom domain** — see below  |

### Why the console cannot go up on `*.vercel.app`

Not a configuration gap; the surface model rules it out.

`resolveSurface()` in `apps/console/middleware.ts` decides agency-vs-agent by
reading the **host**: a hostname starting with `agency.` is the agency, and
everything else falls through to the agent. A Vercel project has one
`*.vercel.app` hostname, and it does not start with `agency.` — so the whole
agency surface is unreachable, and the app silently serves the agent surface
at every URL. Nothing errors. It just quietly is not the product.

Cookie sharing is the same story from the other side. `COOKIE_DOMAIN` exists
so one sign-in covers `agents.*` and `agency.*` (ADR 0003), and `.vercel.app`
is on the Public Suffix List, so no cookie may claim it. `cookieDomainFor()`
already handles this gracefully — a host that does not belong to the
configured domain gets an ordinary host-only cookie instead of a silently
discarded one — but graceful degradation is not the feature.

**So: the console waits for a real domain.** Non-negotiable #9 still holds —
`agents.*` and `agency.*` are the same app and the same Vercel project, with
two domains pointed at it. Never fork them into two projects.

## Go-live checklist (do every line; tick it in the PR that goes live)

Nothing below is optional for production. Each line names what proves it is done.

**Domain and hosting**
- [ ] **Domain** bought and on Vercel: apex/`www` → `apps/web`; `agents.` and `agency.` →
      `apps/console` (one project, two hosts). `NEXT_PUBLIC_AGENT_URL`, `NEXT_PUBLIC_AGENCY_URL`,
      `COOKIE_DOMAIN=.<domain>` set; signing in on one host is signed in on the other.
      Step by step, with Cloudflare DNS and every service that knows the domain: `docs/DNS-CUTOVER.md`.
- [ ] **Admin console** (ADR 0049): `admin.` → the same console project (or, while hosts are
      `*.vercel.app`, one more console project with `CONSOLE_SURFACE_OVERRIDE=admin`);
      `NEXT_PUBLIC_ADMIN_URL` set; migration 0057 applied; the first admin made with
      `PLATFORM_ADMIN_EMAIL=… PLATFORM_ADMIN_PASSWORD=… pnpm --filter @repo/db db:platform-admin` — an address
      the platform owns and a strong password (that account reads every agency). Proven by: signing in on
      admin.* lands on /platform; an agency owner signing in there is refused.
- [ ] **Vercel Pro** on both projects (console needs it; the web cron needs it). Proven by:
      the plan page.
- [ ] **5-minute cron**: `*/5 * * * *` on `/api/cron/alerts` (replaces the Hobby daily floor and
      the GitHub Actions pinger), `CRON_SECRET` set. Proven by: the cron log shows a tick every
      5 minutes with `ok: true`. Only then set `ASSISTANT_SCHEDULING=1` (ADR 0025 decision 8).
- [ ] `INTEGRATION_OAUTH_RETURN_BASE` = the agency console's https URL (no localhost hop in
      production) and `ZOOM_OAUTH_RETURN_BASE` unset (no tunnel).
- [ ] **Microsoft Entra app** (ADR 0076): production redirect URI registered, `MICROSOFT_CLIENT_ID/_SECRET`
      on console and web, the secret's expiry in the calendar, **publisher verification** done. Proven by:
      connecting a Microsoft 365 account and an Outlook.com account, each without an "unverified" warning.

**Database**
- [x] Production and dev are **separate Supabase projects, both Sydney** (`ap-southeast-2`).
      Local `.env.local` points at dev (`realestate-dev`); production values live only in Vercel
      and the password manager. Migrations create PostGIS, pgvector and btree_gist themselves.
      Use the pooler URLs: the direct `db.<ref>` host is IPv6-only.
- [ ] All migrations applied (`pnpm --filter @repo/db db:migrate` against the production
      `DIRECT_URL`); the smoke "Database" group green against it (no grants, RLS on every
      table).
- [ ] Backups: PITR is **off** for now (cost, 2026-11-17); Supabase's daily backups plus a manual
      encrypted `pg_dump` (`pg_dump --format=custom` → `openssl enc -aes-256-cbc -pbkdf2`, key kept
      apart from the file) before every production migration. The restore procedure tried once.

**Email**
- [ ] **Resend domain** verified for the production domain with **SPF, DKIM and DMARC** records
      (DMARC at least `p=quarantine` once reports are clean). Sender identity and postal
      address set (`ALERT_*`/sender variables).
- [ ] **Inbound**: MX for `MAIL_INBOUND_DOMAIN` pointing at Resend Inbound, `MAIL_REPLY_SECRET`
      set; a reply to a console email lands back in its thread.
- [ ] **Documents** (ADR 0053): migration 0061 applied, the private `documents` bucket made as in
      "Documents and the knowledge base" below, `/api/cron/documents` answering 200 to the cron.
- [ ] **Inspection notes** (ADR 0080 C6): migration 0086 applied, the private `inspection-photos` bucket made as in
      "Inspection notes and photos" below.
- [ ] **Discovery AI** (ADR 0080 C7): migration 0087 (`discovery_hidden`) applied before the code that reads it.
- [ ] **Acting for the buyer** (ADR 0080 C8): migration 0088 applied before the code (two enum values, three columns on
      `search_schedule`, `schedule_run.report`, three tables). Tasks and Automation run on `/api/cron/alerts` (no new
      cron); `AI_AGENT_MESSAGE_DAILY_CAP` (default 500) caps "Draft with AI".
- [ ] **Opportunities** (ADR 0054): migration 0062 applied; `/api/cron/opportunities` (hourly, in
      `apps/web/vercel.json`) answering 200 with `failed: []`.
- [ ] `EMAIL_DEV_ALLOWLIST` is **ignored** in production (it is) — and `NODE_ENV=production`
      is really set, which is what makes it ignored.
- [ ] `EMAIL_REPEAT_DAYS` is **7 or more** in production (or unset = 7). `0` is a testing
      switch only; production ignores anything below 7 and uses 7 (ADR 0022) — still, do not
      copy a dev `.env.local` that has it.

**Secrets — all fresh for production**
- [ ] **Every secret is newly generated for production**, never copied from `.env.local`:
      `INTEGRATION_TOKEN_KEY`, `MAIL_REPLY_SECRET`, `ALERT_UNSUBSCRIBE_SECRET`, `CRON_SECRET`,
      the verify-email secret, Supabase service key, Resend key, Anthropic key, Google and Zoom
      client secrets.
- [ ] **Any secret that has ever appeared in a screenshot, a chat, a log, a ticket or a commit
      is rotated** — including in dev — before go-live. (Dev keys have been shown in chats
      during development: rotate them.)
- [ ] `ANTHROPIC_API_KEY` for production has a **spend limit set in the Anthropic console**
      (the hard backstop behind `AI_DAILY_BUDGET_USD` and the assistant caps).
- [ ] Production `INTEGRATION_TOKEN_KEY` stored in the password manager; losing it means every
      agency reconnects every account.

**Integrations**
- [ ] **`INTEGRATIONS_STUB` is NOT set in production.** The console refuses to start if it is
      (instrumentation check) — confirm by reading the production env list, not by assuming.
- [ ] **Google OAuth verification** submitted and approved for the ONE Google app: homepage and
      privacy policy on the real domain, authorised domains, the scopes in use with
      justifications and a demo video (Calendar `calendar.events.owned`; Gmail `gmail.send` —
      sensitive, ADR 0026; Sheets `drive.file`; Business Profile `business.manage`, which also
      needs Google's separate API-access approval, ADR 0028). Until approved the app is in
      Testing: test users only, tokens expire in ~7 days.
- [ ] Google Cloud: production redirect URI (`https://agency.<domain>/api/integrations/oauth/return`)
      registered; the dev `localhost` URI removed from the production client (use a separate
      dev client).
- [ ] **Zoom Marketplace**: the app published (or approved for the accounts that will use it),
      production redirect URL and OAuth allow list on the real domain.
      Deauthorization Notification Endpoint URL `https://<domain>/api/zoom/webhook` (App listing →
      Links & Support) and `ZOOM_WEBHOOK_SECRET_TOKEN` (the production app's Secret Token) on the
      **web** project; Privacy policy `https://<domain>/privacy-policy`, Terms
      `https://<domain>/terms-of-service`, with the placeholders in `apps/web/app/(legal)/legal.ts`
      filled and the text reviewed (ADR 0037). Proven by: "Validate" on the endpoint goes green.
- [ ] `GOOGLE_MAPS_API_KEY` restricted by IP / API; browser key restricted by HTTP referrer to
      the production domains.
- [ ] **Places API (New)** enabled in the Google Cloud project of `GOOGLE_MAPS_API_KEY` (and
      allowed in the key's API restrictions). Google reviews (ADR 0028) uses only it — Text
      Search and Place Details with `reviews`, no fallback — while address suggestions fall
      back to the old "Places API" and Geocoding API, so working suggestions do not prove it is
      on. Place Details with reviews is a higher-priced SKU: set a billing alert.

**Legal and product pages**
- [ ] **Privacy policy** and **terms of use** published on the domain (needed by Google
      verification, Zoom publishing, the Spam Act sender requirements and APP 1), linked from
      every page footer and the sign-up screens.
- [ ] Unsubscribe link and sender postal address on every marketing email (already enforced in
      code — confirm with one real send).

**Error monitoring** (ADR 0082)
- [ ] `NEXT_PUBLIC_SENTRY_DSN` on all four projects, and `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` for readable
      stacks. Proven by: an error thrown on a preview appears in Sentry with no email, cookie or query string in it.

**Last checks**
- [ ] `pnpm smoke` green against production (read-only groups) and TEST-PLAN's go-live
      sections walked once in a browser on the real domain.
- [ ] Tenant isolation smoke group (ADR 0030) green before the second agency is let in.

## apps/web — project settings

| Setting                          | Value                     |
| -------------------------------- | ------------------------- |
| Root Directory                   | `apps/web`                |
| Include files outside root dir   | **on** (needs `packages/`)|
| Framework Preset                 | Next.js                   |
| Install / Build / Output command | leave as detected         |
| Function region                  | `syd1` — from `vercel.json` (both apps) |

Nothing needs a custom build command. The workspace packages export raw
TypeScript (`"." : "./src/index.ts"`, no `dist`) and `next.config.ts` lists
every one of them in `transpilePackages`, so `next build` compiles them
itself. `packageManager: "pnpm@9.15.0"` in the root `package.json` is what
tells Vercel which package manager to use — do not remove it.

**Functions run in Sydney (`syd1`), next to the database (`ap-southeast-2`).** Both
`apps/web/vercel.json` and `apps/console/vercel.json` say so (`"regions"`), so all three
projects get it from the repo and not from a dashboard setting. Vercel's default is `iad1`
(Washington): every query then crosses the Pacific twice, about 200 ms each, and a console
click that makes a few queries in a row waited 0.6–1.2 s for nothing else (found 2026-10-16).
If the database ever moves, this line moves with it.

## Environment variables

Set these **before the first deploy**, not after.

`/` is a prerendered ISR route (`○ /  Revalidate 30s` in the build output),
so it queries the database **at build time**. With no `DATABASE_URL` the build
does not merely produce an empty homepage — it fails. This is the single most
likely reason a first deploy goes red.

### Required — the app is broken without them

    DATABASE_URL                         Supabase TRANSACTION pooler, port 6543.
                                         Not 5432: serverless opens and drops
                                         connections constantly and the direct
                                         port will exhaust. Percent-encode the
                                         password.
    NEXT_PUBLIC_SUPABASE_URL             Auth, and the one host next/image may
                                         fetch from.
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    NEXT_PUBLIC_WEB_URL                  https://<project>.vercel.app — no
                                         trailing slash. Wrong here means wrong
                                         links inside outgoing email.

### Required for alerts — these FAIL LOUDLY, which is deliberate

`buildScheduleDigestEmail` throws rather than sending a message that cannot
comply with the Spam Act 2003. Unset means no alert email is ever sent.

    RESEND_API_KEY
    ALERT_EMAIL_FROM                     A full address, never a bare domain.
                                         `example.com.au` alone reaches Resend as
                                         `Name <example.com.au>` and is refused.
                                         The domain must be verified in Resend
                                         or sends come back 403.
    ALERT_SENDER_NAME
    ALERT_SENDER_ADDRESS                 A postal address. Legally required.
    ALERT_UNSUBSCRIBE_SECRET             HMAC key. No default anywhere in code —
                                         a default is a link anybody could forge
                                         for anybody else's alert.
    CRON_SECRET                          Any long random string. Unset means
                                         /api/cron/alerts refuses everything with
                                         503, which is the correct closed
                                         failure: an open trigger is a bill and a
                                         mailing, not a slow page.

Generate the two secrets with `openssl rand -hex 32`.

### Optional — each degrades to something sensible

    ANTHROPIC_API_KEY                    Unset: /chat answers 503 with a readable
                                         reason. Every other page is unaffected.
    ANTHROPIC_CHAT_MODEL                 Unset: DEFAULT_CHAT_MODEL in
    ANTHROPIC_ALERT_MODEL                packages/ai/src/models.ts (claude-haiku-4-5).
    AI_CHAT_DAILY_TURN_CAP               Default 2000. A cost ceiling, NOT a
                                         security control. Set a hard spend cap
                                         in the Anthropic console as well.
    AI_DAILY_BUDGET_USD                  Default 5. Trailing 24h, from ai_run.
    AI_DAILY_BUDGET_USD_PER_USER         Default 0.25.
    GOOGLE_MAPS_API_KEY                  Server key, restrict by IP. Unset: the
                                         radius is lost; suburb search still
                                         works. Needs Places API (New) for
                                         Google reviews and Geocoding API for
                                         CSV import and pin addresses.
    NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY  A DIFFERENT key, restrict by HTTP
                                         referrer. Never interchangeable with the
                                         one above. Unset: maps show a "not
                                         configured" panel; pins are still stored
                                         and searched.
    NEXT_PUBLIC_SUPABASE_MEDIA_BUCKET    Defaults to `media`.
    REVALIDATE_SECRET                    Unset: /api/revalidate refuses
                                         everything and the site falls back to
                                         its own short revalidate windows.
    ALERTS_DRY_RUN                       `1` builds every digest and sends no
                                         mail. Set this on any preview that
                                         shares the production database.
    MAIL_INBOUND_DOMAIN                  The domain Resend receives on, e.g.
    MAIL_REPLY_SECRET                    reply.example.com.au, plus the key that
                                         signs reply addresses. Both or neither.
                                         Unset: console replies still send, but
                                         buyers' answers go to the agent's own
                                         email instead of back into the inbox.
    RESEND_WEBHOOK_SECRET                `whsec_…` of the inbound webhook.
                                         Unset: /api/mail/inbound refuses all.

### Email conversations — one-time setup (docs/adr/0016)

Quickest (no DNS): Resend gives every account a receiving subdomain.
1. Resend → Emails → **Receiving** → ⋯ → **Receiving address**. It looks like
   `anything@<id>.resend.app`; the part after `@` is the domain.
2. Set `MAIL_INBOUND_DOMAIN=<id>.resend.app` and a long random
   `MAIL_REPLY_SECRET` (`openssl rand -hex 32`). Restart the servers.
3. That is enough, on localhost too: the inbox, the buyer's messages page and
   the cron tick PULL received mail from Resend (`pullReceivedMail`), so no
   webhook or public URL is needed.

Optional, for instant delivery once deployed: Resend → Webhooks → endpoint
`https://<web host>/api/mail/inbound`, event `email.received`, its secret in
`RESEND_WEBHOOK_SECRET`. Own domain instead of resend.app: Resend → Domains →
enable receiving on a SUBDOMAIN (e.g. `reply.example.com.au`) and add its MX —
never the main domain, whose mail lives elsewhere.

4. Run migrations 0016–0018 before deploying the code that reads them.
5. Check: send a reply from `/inbox`, answer it from Gmail, and it appears in the
   thread within seconds. Each agency's own address is shown on its `/inbox`.

#### Production, step by step (own subdomain + webhook)

Sending stays on the verified `alerts@quotemydecking.com.au`; only RECEIVING gets a subdomain.

1. **Resend → Domains → `quotemydecking.com.au` → Receiving → Enable** on a subdomain, e.g.
   `reply.quotemydecking.com.au` (never the bare domain — its own mail lives elsewhere).
   Resend shows one **MX** record (host `reply`, priority 10). Add it at the DNS host exactly as
   shown, wait until Resend says *Verified*.
2. **Resend → Webhooks → Add endpoint**: URL `https://<web host>/api/mail/inbound`,
   event **`email.received`**. Copy its signing secret (`whsec_…`).
3. **The same secret value in both projects** (console signs the Reply-To, web reads it back):

       cd apps/web     && vercel link      # once, pick the web project
       openssl rand -hex 32                # → the reply secret; keep it in the password manager
       printf '%s' 'reply.quotemydecking.com.au' | vercel env add MAIL_INBOUND_DOMAIN production
       printf '%s' '<the hex>'                   | vercel env add MAIL_REPLY_SECRET production
       printf '%s' 'whsec_…'                     | vercel env add RESEND_WEBHOOK_SECRET production
       cd ../console   && vercel link      # once, pick the console project
       printf '%s' 'reply.quotemydecking.com.au' | vercel env add MAIL_INBOUND_DOMAIN production
       printf '%s' '<the same hex>'              | vercel env add MAIL_REPLY_SECRET production

   Then redeploy both (`vercel --prod`, or Redeploy in the dashboard): env changes reach only new
   deployments.
4. **Check**: send a reply from `/inbox`; the email's Reply-To must be
   `t+<thread>.<sig>@reply.quotemydecking.com.au`. Answer it from Gmail — it lands in the same
   thread within seconds (webhook), or within 5 minutes (the cron pull) if the webhook is not set.
   Resend → Webhooks shows each delivery and its HTTP status; a 401 there is a wrong
   `RESEND_WEBHOOK_SECRET`.
5. **Attachments** on those replies become documents on the thread's contact (ADR 0053 §7) once
   the documents section below is set up — nothing more to configure here.

### Inspection notes and photos (web; docs/adr/0080, C6)

1. **Migration 0086** before deploying the code that reads it (`pnpm db:migrate`).
2. **A PRIVATE bucket** — Supabase → Storage → New bucket: name `inspection-photos`, **Public: off**, file size
   limit **4 MB**, allowed MIME types `image/jpeg, image/png`. Add **no** policies: the service key is the only way
   in, and every read is a five-minute signed link handed out after the owner check. The smoke check "Inspection
   photos (C6)" says whether it exists and is private.
3. **Environment** (web): `SUPABASE_INSPECTION_PHOTOS_BUCKET` (default `inspection-photos`);
   `AI_INSPECTION_SUMMARY_DAILY_CAP` (default 300) and `INSPECTION_PHOTOS_DAILY_CAP` (default 5000).
   Without the service key the notebook works and hides the photos.

### Documents and the knowledge base (console + web cron; docs/adr/0053)

1. **Migration 0061** before deploying the code that reads it (`pnpm db:migrate`).
2. **A PRIVATE bucket** — Supabase → Storage → New bucket: name `documents`, **Public: off**,
   file size limit **25 MB**, allowed MIME types:
   `application/pdf, image/jpeg, image/png, image/webp,
   application/vnd.openxmlformats-officedocument.wordprocessingml.document, text/plain,
   text/markdown, text/csv`. Add **no** policies: the service key is the only way in, and every
   read is a 60-second signed link handed out after the visibility rule.
3. **Environment** (both projects unless said):

       SUPABASE_SERVICE_ROLE_KEY            Already set for photos. Required.
       SUPABASE_DOCUMENTS_BUCKET            Default `documents`.
       ANTHROPIC_API_KEY  (web)             Reads scans and photos. Unset: text PDFs, Word and
                                            text files are still read; scans are marked
                                            "reading is not switched on".
       ANTHROPIC_DOCUMENT_MODEL (web)       Default claude-opus-5-5. Must be a model priced in
                                            packages/ai/src/models.ts. Not claude-haiku-5-5: a
                                            long scan can pass its 100K-token price tier, which
                                            the price table does not model (under-counted).
       DOCUMENTS_VISION (web)               `off` switches scan reading off.
       DOCUMENTS_VISION_DAILY_BUDGET_USD_PER_AGENCY (web)   Default 1. Trailing 24 h.
       EMBEDDINGS_PROVIDER / VOYAGE_API_KEY (web)            As for search (ADR 0031); unset
                                            = documents are found by words only.
       RESEND_API_KEY (web)                 Already set. Fetches inbound attachments.

4. **The cron** `/api/cron/documents` is in `apps/web/vercel.json` (every 5 minutes, same
   `CRON_SECRET`). It declares `maxDuration = 300`, which needs **fluid compute** (on by default
   for new projects: Project → Settings → Functions). Manual run:
   `curl -H "Authorization: Bearer $CRON_SECRET" https://<web host>/api/cron/documents`.
5. **Check** (TEST-PLAN **BG**): drop a PDF on a contact's Documents tab → "Reading…" → "Ready"
   within 5 minutes; ask the assistant about something on page 2 → it names the document and
   the page.

### Integrations — the token key (console project; docs/adr/0020)

Google Calendar, Zoom, Sheets and Reviews tokens are stored **encrypted** with a key
that lives only in the environment — never in the database, never in git, never in a log.

    INTEGRATION_TOKEN_KEY          REQUIRED on the console in production.
                                   32 random bytes, base64:  openssl rand -base64 32
    INTEGRATION_TOKEN_KEY_PREVIOUS Only during a rotation (below).
    INTEGRATION_OAUTH_RETURN_BASE  Leave UNSET in production — the return address is
                                   then NEXT_PUBLIC_AGENCY_URL (which must be https).
                                   Dev only: http://localhost:3001.
    INTEGRATIONS_STUB              NEVER in production.

**The console refuses to start in production** if `INTEGRATIONS_STUB=1` is set or
`INTEGRATION_TOKEN_KEY` is missing or malformed (`apps/console/instrumentation.ts`;
checked by starting a production build both ways). The log line says which variable.

**Production gets its OWN key.** Never copy the dev key from `.env.local`: anyone
holding a key plus a database dump can read every stored token. Generate a fresh
one for production, keep it only in Vercel → Settings → Environment Variables
(Production scope), and in your password manager.

**Losing the key means everyone reconnects.** Without it no stored token can be
decrypted. Nothing else is lost — appointments, contacts and the rest are
untouched — but every Google/Zoom connection must be disconnected and connected
again by its owner (agents their own, an admin the agency's). There is no recovery
path by design.

**Managed Twilio Auth Tokens** (yearly, or at once if one may have leaked): run
`pnpm --filter @repo/core phone:rotate-auth-tokens` with the env of the database. Twilio emails the platform
account's owners about each change. No signature is refused during the switch. A failed run is safe to repeat.

**Rotating the key** (yearly, or at once if it may have leaked):

1. Generate a new key: `openssl rand -base64 32`.
2. On Vercel set `INTEGRATION_TOKEN_KEY_PREVIOUS` = the current key and
   `INTEGRATION_TOKEN_KEY` = the new one. Redeploy.
   From now on new tokens are written with the new key; old ones still decrypt
   with the previous key (each stored value names the key that wrote it).
3. Let every connection be re-saved under the new key — a reconnect does it.
   (Until a re-encrypt script exists, ask owners to reconnect. A token renewal
   re-saves only the access token — and Zoom's rotated refresh token — so a
   Google refresh token stays on the old key until its owner reconnects.)
   Phone numbers (PLATFORM-PLAN 3.10, ADR 0096):
   - Run `pnpm --filter @repo/core phone:repoint`. Every number gets webhook URLs under the new key. Until then,
     URLs under the previous key keep working.
   - Then run `pnpm --filter @repo/core phone:rotate-auth-tokens`. Each managed subaccount gets a new Auth Token,
     stored under the new key.
4. When no row is left on the old key, remove `INTEGRATION_TOKEN_KEY_PREVIOUS` and
   redeploy. If the old key leaked, do not wait: remove it at once and have
   everyone reconnect — a leaked key must not keep working.

The same key also signs the OAuth `state` (through a derived key), so a rotation
also expires any Connect that is half-way through — the person simply presses
Connect again.

### Google Calendar and Zoom (console + web cron; docs/adr/0020 "Phase 3b")

    GOOGLE_OAUTH_CLIENT_ID / _SECRET   Google Cloud → Credentials → OAuth client
                                       (Web application). Console AND web (the
                                       cron renews tokens when it reads back).
    ZOOM_OAUTH_CLIENT_ID / _SECRET     Zoom Marketplace → General app. Same two projects.
    ZOOM_OAUTH_RETURN_BASE             Leave UNSET in production (the console's https
                                       host is accepted by Zoom). Dev only: a tunnel.

Redirect URI to register at both providers in production:
`https://agency.<domain>/api/integrations/oauth/return` (the agency console URL —
the same single route; agent-side connections hop there and back by the signed
state). Keep the dev URIs registered beside it while testing.

Before real customers: Google app verification (needs the domain, a homepage and a
privacy policy; until then Testing mode = test users only, tokens die after ~7 days)
and, for Zoom accounts outside your own, publishing the app on the Zoom Marketplace.
The read-back runs inside the existing 5-minute cron tick — nothing extra to schedule —
which lives in the WEB project, so the web project needs `INTEGRATION_TOKEN_KEY` (the
same value as the console) as well as the four client variables. Without them the tick
skips the read-back and the console still syncs on every change.

### Outlook mail and calendar (console + web cron; docs/adr/0076)

    MICROSOFT_CLIENT_ID / _SECRET      Microsoft Entra admin center → App registrations → New:
                                       "Accounts in any organizational directory (any Microsoft
                                       Entra ID tenant) and personal Microsoft accounts". Platform:
                                       Web, redirect URI the same single route as Google's
                                       (`https://agency.<domain>/api/integrations/oauth/return`).
                                       API permissions (Microsoft Graph, Delegated): Mail.Send,
                                       Calendars.ReadWrite, User.Read, offline_access, openid, email.
                                       Certificates & secrets → New client secret. Console AND web.

The client secret EXPIRES (at most 24 months): put the date in the calendar and rotate it before.
Before real customers: **publisher verification** (a Microsoft Partner Network ID tied to the domain) —
without it the consent screen says "unverified" and many organisations need an IT admin to approve the app.
Microsoft has no per-app revoke: a disconnect deletes our tokens and tells the person to remove the app under
their Microsoft account. Each person chooses which of Gmail / Outlook (and Google / Outlook Calendar) is in use.

### Meeting reminders (web cron; docs/adr/0032)

The same 5-minute tick sends meeting reminders: a bell notification and an email to the
agent and whoever booked it, and an email to an invited contact. Nothing extra to schedule.
The WEB project needs the mail variables (as for alerts) and `NEXT_PUBLIC_AGENT_URL` /
`NEXT_PUBLIC_AGENCY_URL`, so the reminder email's "Open your calendar" link points at the
console. Without mail, the bell still works. Migration 0039 (btree_gist, the no-overlap
constraint, `notification`) must be applied before this code goes up: the console reads
`notification` on every page through the bell.

### Template email to contacts (console + web; docs/adr/0022)

    ALERT_UNSUBSCRIBE_SECRET   REQUIRED for it — every template email carries a
                               contact unsubscribe link signed with it; without it
                               nothing is sent (Approve says why).
    EMAIL_LIMIT_PER_BATCH      20   recipients per batch
    EMAIL_LIMIT_PER_AGENT_DAY  50   per agent per rolling 24 h (all platform-composed mail)
    EMAIL_LIMIT_PER_AGENCY_DAY 200  per agency per rolling 24 h
    EMAIL_REPEAT_DAYS          7    the same person not again within N days. 0 = rule off,
                               DEVELOPMENT ONLY; production uses at least 7.
    EMAIL_SEND_DELAY_MS        500  pause between two messages of a batch
    EMAIL_DEV_ALLOWLIST        DEVELOPMENT ONLY. Outside production, template emails
                               go only to these addresses / @domains; unset means
                               NOBODY (everyone shows "dev allowlist"). Production
                               ignores it entirely — set nothing there.

Nothing is ever sent on a schedule: a person prepares a batch, checks the frozen
list, and presses Approve & Send. The cron tick only expires batches after 48 h,
settles a send that was interrupted, and resumes an approved batch left queued.

### Deliberately NOT set

    COOKIE_DOMAIN     Leave unset on a *.vercel.app deployment. The schema
                      defaults it to `.lvh.me`, but `cookieDomainFor()` reads
                      process.env directly, so unset yields a host-only cookie —
                      which is the right answer here. Set it to `.yourdomain.com`
                      only once the real domain exists.

    NEXT_PUBLIC_AGENT_URL / NEXT_PUBLIC_AGENCY_URL
                      Not read by apps/web anywhere — checked, not assumed:
                      the only `process.env` reads of either are in
                      packages/smoke, and `web-shell.tsx` draws no console links
                      at all. They matter to the console (invite claim links are
                      built from NEXT_PUBLIC_AGENT_URL so an agent never lands on
                      the agency host), so they belong on THAT project when it
                      is deployed, not this one.

    SUPABASE_SERVICE_ROLE_KEY
                      Also not needed by apps/web. The only reader is
                      `packages/core/src/media/storage-client.ts`, which the
                      media barrel deliberately does NOT re-export, and apps/web
                      imports only `@repo/core/media/url` and the DB-reading
                      helpers. Uploads are a console concern. Leaving it off the
                      web project means the key that bypasses RLS is not sitting
                      in an environment that has no use for it.

    DIRECT_URL        Tooling only. The three readers are drizzle.config.ts,
                      geo/backfill.ts and clear-listings.ts — all CLI, none of
                      them runtime. It is what you migrate WITH, not something
                      the deployment needs.

    R2_*, NEXT_PUBLIC_R2_PUBLIC_URL
                      Declared in the env schema and read by NO code anywhere —
                      grep finds zero `process.env.R2_` outside the schema.
                      Media went to Supabase Storage (ADR 0009). They stay
                      declared so a move back is a resolver change rather than a
                      schema change; they are not a deployment prerequisite.

    EMBEDDINGS_PROVIDER                  Optional (ADR 0031). `voyage` turns on the
                                         assistant's search by meaning; unset =
                                         search by words only.
    VOYAGE_API_KEY                       With the above. Note/email text goes to
                                         Voyage (US): privacy policy + DPA first.
    EMBEDDINGS_DAILY_BUDGET_USD_PER_AGENCY  Indexing cap per agency a day (default
                                         0.25), inside AI_DAILY_BUDGET_USD.

    NEXT_PUBLIC_UI_PREVIEW, AGENT_INVITE_TTL_MINUTES
                      Console-only. No effect on apps/web.

## Agency hosts — {slug}.findoraaus.com.au (ADR 0113)

Off until `AGENCY_HOST_BASE` is set. Order (each step is safe alone; nobody is redirected before a host answers):
1. Migration 0115 (additive column + a CHECK added NOT VALID then validated). Before it, on production, read-only:
   `select slug from agency where slug !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' or slug in ('www','agents','agency','admin','api','app');`
   must return no rows (rename any first).
2. Cloudflare DNS: `CNAME *` → the value Vercel shows for the console project's domains (DNS only, not proxied).
   Explicit records (`www`, `agents`, `agency`, `admin`) still win over the wildcard.
3. Pick ONE console project to serve agency hosts (middleware ignores `CONSOLE_SURFACE_OVERRIDE` on them). Either:
   - **D2 (chosen):** `AGENCY_HOST_PROVISIONER=vercel`, `VERCEL_TOKEN`, `VERCEL_CONSOLE_PROJECT_ID` (+ `VERCEL_TEAM_ID`)
     on the **web** project (its minute cron runs the `agency.host` jobs); or
   - a wildcard domain `*.findoraaus.com.au` on that console project with Vercel's ACME delegation
     (`_acme-challenge` NS records at Cloudflare), and `AGENCY_HOST_PROVISIONER=none`.
4. `AGENCY_HOST_BASE=https://findoraaus.com.au` on the web project and on every console project; redeploy.
5. Supabase → Auth → URL configuration → Redirect URLs: add `https://*.findoraaus.com.au/**`.
6. Watch Admin → an agency → Logs: "up since …". A dead setup job shows its error there and on Failed work (Replay).

## The agency's Facebook Pages and Instagram (ADR 0115)

1. Migration 0117 (three new tables, an enum value, the owner-type CHECK).
2. Meta App Dashboard (a Business app): add Facebook Login for Business and Webhooks. Valid OAuth redirect URI:
   `https://agency.findoraaus.com.au/api/integrations/oauth/return` (the one return URI, ADR 0020).
3. Webhooks → Page: callback `https://agency.findoraaus.com.au/api/social/meta/webhook`, verify token =
   `META_WEBHOOK_VERIFY_TOKEN`, fields `messages`, `feed`. Instagram: same callback, fields `messages`, `comments`.
4. `META_APP_ID`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN` on the console projects; redeploy.
5. App Review for the seven permissions in `PROVIDERS.meta_pages`, Business Verification, Privacy Policy URL
   (`/privacy-policy`) and data-deletion instructions (`/privacy-policy#social`). Until approved, only the app's
   testers' Pages connect.
6. Check: an owner connects the agency under Connectors → Facebook & Instagram, then `/social` → Add a Page; a test
   message to the Page appears in `/social` within seconds, read as selling/buying a minute later.

## Social posts: Facebook, Instagram, LinkedIn, TikTok (ADR 0117)

1. Migration 0119 (two new tables with RLS, two enum values, the owner-type CHECK, the assistant card CHECK — NOT
   VALID then validated). Additive.
2. **A PRIVATE bucket** — Supabase → Storage → New bucket: name `social-media`, **Public: off**, file size limit
   **200 MB**, allowed MIME types `image/jpeg, video/mp4, video/quicktime`. No policies (the service key is the only
   way in). The project's global upload limit (Storage settings) must be at least 200 MB — on the Free plan it is
   50 MB (DEV's bucket was made at 50 MB for that reason, 2026-12-15); bigger videos are then refused by storage with
   its own message.
3. Environment, console projects AND web (the minute cron publishes): `LINKEDIN_CLIENT_ID/SECRET`,
   `TIKTOK_CLIENT_KEY/SECRET` when those apps exist (half a pair refuses to start); `TIKTOK_AUDITED=1` only after
   TikTok's audit; `META_APP_ID`/`META_APP_SECRET` and `INTEGRATION_TOKEN_KEY` also on **web** (the cron decrypts the
   Page and account tokens). Optional: `SUPABASE_SOCIAL_BUCKET`, `SOCIAL_AI_DAILY_BUDGET_USD_PER_AGENCY`.
4. Meta: the agency reconnects Facebook once for the two new scopes; set the Data deletion callback URL
   (`https://agency.findoraaus.com.au/api/social/meta/data-deletion`). Every platform's review: `docs/SOCIAL_REVIEW_CHECKLIST.md`.
5. Check: Social posts → New post → a text post to a connected Page → Publish now → "Posted" with an Open link.

## Separate Facebook / Instagram, own Pages, LinkedIn Company Pages (ADR 0118)

1. Migration 0120 (two enum values, `social_page.owner_user_id` with its two partial unique indexes, the platform and
   owner CHECKs, the integration owner-type CHECK). Additive: every existing Page is the agency's.
2. Environment, console projects AND web: `INSTAGRAM_APP_ID`/`INSTAGRAM_APP_SECRET` (the Instagram product's own, in
   the same Meta app) and `LINKEDIN_ORG_CLIENT_ID`/`LINKEDIN_ORG_CLIENT_SECRET` (the second LinkedIn app) when they
   exist; half a pair refuses to start.
3. Meta: Instagram → API setup with Instagram login → Business login settings: OAuth redirect URI (the same return
   URL), **Deauthorize callback URL** and **Data deletion request URL** = `https://agency.findoraaus.com.au/api/social/meta/data-deletion`;
   Webhooks for Instagram = the same webhook URL and verify token as the Page webhooks.
4. Anyone who connected "Facebook & Instagram" before reconnects: Facebook Pages (no Instagram scopes now) and
   Instagram on its own card. An agency chooses its Instagram on Social inbox to receive its messages.
5. Check (TEST-PLAN SP9–SP11).

## Ad audiences (ADR 0116)

1. Migration 0118 (three nullable contact columns, its FK NOT VALID then validated; two new tables).
2. `INTEGRATION_TOKEN_KEY` on the **web** project as well as the console (the minute cron decrypts each agency's Meta
   token; the phone routes there already need it).
3. Nothing else is ours to set: each agency enters its own dataset id and Events Manager token under Settings → Ad
   audiences, and tests with a Test Events code before clearing it. Google: the agency downloads and uploads the file.

## Lead outcomes — Converted and Lost (ADR 0134, migration 0126)

1. Migration 0126: `lead.outcome` (nullable varchar) and `lead_outcome_check` (an outcome only on a closed lead). Additive,
   metadata-only, every existing row passes. Applied on DEV 2026-12-24. **Production: not yet** — a fresh encrypted dump,
   then `db:migrate` with `CONFIRM_PRODUCTION`.
2. The code may deploy first: it reads the outcome through `to_jsonb(lead) ->> 'outcome'`, which is null on a database
   without the column, and an ordinary status change never writes it. Until production has 0126, choosing Converted or
   Lost there is refused with "Converted and Lost need the latest database update (migration 0126)".
3. After production has it: `leadOutcomeSql` in `packages/core/src/leads/outcome.ts` can read `lead.outcome` directly.

## Communication Centre (ADR 0135, migration 0127)

1. Migration 0127: tables `social_reply` and `social_read` (RLS on, no grants) and `contact.likelihood` (nullable varchar
   with `contact_likelihood_check`). Additive, metadata-only, every existing row passes. Applied on DEV 2026-12-24.
   **Production: not yet** — a fresh encrypted dump, then `db:migrate` with `CONFIRM_PRODUCTION`.
2. The code may deploy first: contacts read `likelihood` through `to_jsonb(contact) ->> 'likelihood'` (null without the
   column), and the live stamp reads only `social_message`. Until production has 0127, the Communication Centre page and
   saving a likelihood fail there; nothing else does.
3. Replying to Facebook and Instagram uses `pages_messaging` and `instagram_business_manage_messages` / `_comments`, which
   the apps already ask for (ADR 0115/0118) — Meta's App Review must have granted them for real Pages.

## Listing workspace, phase 2 (ADR 0139, migration 0129)

1. Migration 0129: listing number (`listing.listing_number`, table `listing_counter` with RLS on and no grants, the
   `listing_assign_number` insert trigger), authority, internal description, features, NatHERS, nearby facilities, offer
   terms on `lead`, `document.verified_at/by`. Additive; CHECKs and the FK are `NOT VALID`; re-runnable. Applied on DEV
   2026-12-27. **Production: not yet** — a fresh encrypted dump, then `db:migrate` with `CONFIRM_PRODUCTION`.
2. Then number the existing listings, once: `pnpm --filter @repo/db db:backfill-listing-numbers` (shows the count), then
   again with `--confirm` (production also needs `CONFIRM_PRODUCTION`). A second run finds nothing to do.
3. **Only then deploy the code**: it selects the new columns directly, so on a database without 0129 the listing pages
   fail.

## Migrations

Vercel does not run them. Migrate first, then deploy the code that reads the change:

    DIRECT_URL=<direct url> pnpm --filter @repo/db db:migrate          (production also needs CONFIRM_PRODUCTION=<ref>)

Use the **direct** connection, not the transaction pooler.

### Rules (PLATFORM-PLAN 1.13)

`packages/db/src/migration-rules.test.ts` checks the first three rules on every migration from 0104 onward.

1. **The first statement is `SET LOCAL lock_timeout = '1s';`.** Drizzle runs every pending migration in one
   transaction, so this covers the whole run. A statement that cannot get its lock within a second fails instead of
   queueing every query on that table behind it. Re-run it at a quieter moment.
2. **Indexes are `CREATE INDEX IF NOT EXISTS "<name>"`.** On a table big enough that building the index takes more
   than a few seconds (roughly 1M rows or more), build it first with
   `pnpm --filter @repo/db db:concurrent-indexes drizzle/NNNN_name.sql`. That builds each of the migration's indexes
   CONCURRENTLY, outside a transaction, without blocking writes. It drops and rebuilds an index left invalid by an
   interrupted build. Then `db:migrate` finds the indexes there already.
3. **Never `CONCURRENTLY` inside a migration.** It cannot run inside the migration's transaction.
4. **Expand → backfill → contract.** A change that the running code would not survive is split up:
   - **Expand:** add the new column or table, nullable or with a default. Deploy code that writes both and reads the
     old.
   - **Backfill:** in batches, by script, never in the migration.
   - **Contract:** switch reads to the new. Drop the old only in a later release.

   So the previous deploy always runs on the new schema, and a Vercel rollback is safe.
5. **Before every production migration, take a fresh encrypted dump** (PITR is off). "Backups" below and
   `backups.log` say how. Restore it once to prove it reads.
6. **New tables that will grow get `uuid_v7()` ids:** ``.default(sql`uuid_v7()`)`` in `schema.ts`, migration 0104.
   Time-ordered ids keep the primary key's inserts at its right edge.

### The weekly look at slow statements (PLATFORM-PLAN 1.11)

Every Monday, run `pnpm --filter @repo/db db:slow-queries` against production. It is read-only and prints the top 10
statements by total time, each with the index advisor's suggestion. Paste the table into `docs/SESSION.md`. An
index the advisor suggests goes through these rules like any other. It is not created by hand.

## Backups (PLATFORM-PLAN 0.3, 0.4, 0.8, 0.12)

PITR is off for now (PLATFORM-PLAN decision 7). Recovery is Supabase's daily backup plus two jobs of our own:

| Job | What | When | Script |
|---|---|---|---|
| Database backup | `pg_dump` of the whole database (`public`, `auth`, `storage` rows), encrypted to an **age public key**, so GitHub can write a backup but never read one. A dump with fewer than 100 tables, or from a database with no agency, fails instead of being stored | Every 6 h | `.github/workflows/db-backup.yml` → `scripts/db-backup.sh` |
| Files backup | Every Storage bucket (`media`, `documents`, `inspection-photos`, and any new one) copied to S3, only what changed, then checked file by file | Daily, 02:47 Sydney | `.github/workflows/files-backup.yml` → `scripts/files-backup.sh` |

One-time setup (the boss creates the accounts; nothing here is in the code). Also in `V1-OWNER-ACTIONS.md`, O-2 and O-6–O-10.
1. **The repository is private** before any of the secrets below go into it.
2. **Key pair:** `age-keygen -o backup-age-key.txt` on a laptop. The private key goes into the password manager and
   the file is deleted; the `age1…` public key line becomes the variable `BACKUP_AGE_RECIPIENT`.
3. **AWS, a separate account from everything else:** an S3 bucket in `ap-southeast-4` (Melbourne) with **versioning
   and Object Lock** (Governance, 14 days), and lifecycle rules: current objects under `db/` expire after 35 days;
   noncurrent versions everywhere expire after 35 days. An IAM role that trusts GitHub's OIDC provider for this
   repository's `main` branch only, maximum session 5 hours, allowed `s3:PutObject`, `s3:GetObject`,
   `s3:ListBucket` and `s3:DeleteObject` on that bucket (a delete only adds a delete marker: locked versions stay).
   Its ARN is the secret `BACKUP_AWS_ROLE_ARN`.
4. **Supabase Storage S3 keys:** Supabase → production project → Storage → Settings → S3 connection → enable, then
   New access key. The endpoint shown there is the variable `SUPABASE_S3_ENDPOINT`.
5. **healthchecks.io:** two checks. Database: period 6 h, grace 1 h → secret `BACKUP_HEALTHCHECK_URL`. Files: period
   1 day, grace 2 h → secret `FILES_HEALTHCHECK_URL`. A missed or failed run emails both developers.
6. **GitHub** → Settings → Secrets and variables → Actions:
   - secrets `BACKUP_DATABASE_URL` (production session pooler, port 5432), `BACKUP_AWS_ROLE_ARN`,
     `BACKUP_HEALTHCHECK_URL`, `FILES_HEALTHCHECK_URL`, `SUPABASE_S3_ACCESS_KEY_ID`, `SUPABASE_S3_SECRET_ACCESS_KEY`
   - variables `BACKUP_AGE_RECIPIENT`, `BACKUP_S3_URI` (`s3://<bucket>/db/`), `BACKUP_FILES_S3_URI`
     (`s3://<bucket>/files`), `SUPABASE_S3_ENDPOINT`, and `BACKUP_ENABLED=true` last
7. Actions → Database backup → **Run workflow**, then Files backup → **Run workflow** (the first files run copies the
   whole store and can take hours). Check the bucket and that both checks are green.

### What a backup cannot hold (PLATFORM-PLAN 0.12)
Written down here and kept current, because a new Supabase project starts without them. **Values that are secrets
live in the password manager, never here.**

| Setting | Where in Supabase | Ours |
|---|---|---|
| Site URL | Authentication → URL Configuration | the console's production origin |
| Redirect URLs | Authentication → URL Configuration | each app's `/auth/callback` (sign-up and reset use `?next=`), for production, preview and `localhost:3000` / `3001` |
| Email confirmation | Authentication → Sign In / Providers → Email | on |
| SMTP | Authentication → Emails → SMTP Settings | Resend (`smtp.resend.com`, 465, user `resend`); password: password manager |
| Email templates | Authentication → Emails → Templates | copy each template's text into the password manager's notes when it changes |
| Auth rate limits, MFA (TOTP), leaked-password protection | Authentication → Rate Limits / Multi-Factor / Attack Protection | as set; record the values here when 1.3 and 1.22 land |
| JWT expiry | Authentication → Sessions (or JWT keys) | 1.22: 15 minutes once set |
| Storage buckets | Storage | `media` public, `documents` and `inspection-photos` private; size and type limits come back with `storage.buckets` rows |
| Compute size, pool size | Project Settings → Compute and Disk; Database → Settings → Connection pooling | 1.9, 1.19 |
| Network restrictions, SSL enforcement | Database → Settings | as set |

**App secrets a restore needs** (all in Vercel and the password manager; a new Supabase project changes only the
first three): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`,
`DATABASE_URL`, `DIRECT_URL`, `INTEGRATION_TOKEN_KEY` (+ `_PREVIOUS`; **without it every stored integration token in
the backup is unreadable**), `CRON_SECRET`, `REVALIDATE_SECRET`, `ALERT_UNSUBSCRIBE_SECRET`, `MAIL_REPLY_SECRET`,
`RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `ANTHROPIC_API_KEY`, `GOOGLE_OAUTH_CLIENT_SECRET`,
`ZOOM_OAUTH_CLIENT_SECRET`, the Twilio and Retell keys, and the age private key for the backups themselves.

### Restore (the drill, monthly; and the real thing, PLATFORM-PLAN 4.4)
Always into a **new or scratch** project, never into production or dev.
1. Create the project (Sydney). Apply this section's settings table.
2. Run every migration against it (`db:migrate` with its URL; the guard lets a non-production ref through). This
   makes the schema, the `extensions` schema, the `ai_reader` role and every grant and revoke: **the dump holds none
   of them** (`--no-owner --no-privileges`), and restoring the schema from the dump instead would leave the browser
   keys with access to every table.
3. Decrypt: `age -d -i backup-age-key.txt prod-<stamp>.dump.age > prod.dump`.
4. Data only, with triggers off so nothing fires twice. The new project already has Supabase's own migration rows,
   so those tables are left out through a list file:
   `pg_restore -l prod.dump | grep -E ' TABLE DATA (public|auth|storage) ' | grep -vE ' (schema_migrations|migrations) ' > restore.list`
   then `PGOPTIONS='-c session_replication_role=replica' pg_restore --data-only --no-owner -L restore.list --dbname=<DIRECT_URL> prod.dump`.
   Untested until the first drill: write down every adjustment it needed here.
5. Files: `rclone sync dst:<bucket>/files/<name> new:<name>` for each bucket, with the new project's S3 keys.
6. Point a preview deployment at it (the env list above), run `pnpm smoke` against it, and sign in as a seeded user
   with their old password. Write the time taken next to the RTO in PLATFORM-PLAN section 6.

Before a production migration, also run the local encrypted backup (`backup.sh` in the private backups folder).

## Alert lines (PLATFORM-PLAN 1.23)

First values, tuned after the load test (4.3). **Critical** lines page a phone at night; the rest email.

| Line | Where it is watched | Threshold | Critical |
|---|---|---|---|
| Site down | Uptime monitor on `/api/health` (web and console) | not 200 for 2 checks (1 min apart) | yes |
| Database-only lines: job lag, dead job, stuck text, sends paused by a spike | Uptime monitor on `https://findoraaus.com.au/api/health/alerts` (flags only; 503 when one is in alert) | not 200 for 2 checks | yes (sends stuck, spend spike) |
| Scheduler stopped | healthchecks.io via `HEALTHCHECK_TICK_URL` (1.25) | no ping for 5 min | yes |
| API p95 > 1 s; 5xx > 2% for 5 min | Sentry performance + issue alerts (O-13) | as written | 5xx yes |
| DB CPU > 80%; pooler clients > 80% | Supabase → Reports / alerts, or the metrics endpoint into the uptime tool (O-14) | 10 min sustained | no |
| AI or SMS spend in an hour > 3× usual | The spike pause (3.7) pauses that agency and emails its owners; `/api/health/alerts` shows `sendsPaused` | as 3.7 | yes |
| Backup older than 7 h | healthchecks.io backup check (O-8): period 6 h, grace 1 h | missed | no |

Each line is fired once on purpose before launch and the date written here: the database-only lines by the smoke
group "Alert lines" (2026-11-19, dev); the others by the owner when each tool is set up.

## The scheduler tick

One Vercel cron on the web project: `*/5 * * * *` on `/api/cron/alerts`
(`apps/web/vercel.json`, Vercel Pro). It runs every scheduled thing for every
surface — saved-search alerts, agents' skills, template-email batches, the
assistant's scheduled actions, appointment sync. Full reasoning in
`apps/web/CRON.md`. Needs `CRON_SECRET` on the web project (Production);
Vercel sends it as `Authorization: Bearer`.

The every-minute tick, `/api/cron/minute` (ADR 0035), runs its jobs in rounds against a 45 s budget
(ADR 0073): every job gets one round, then the full queues drain until the budget is spent. Its log is
`{ ok, ms, budgetMs, jobs: { workflows, scheduled, reminders, aiCalls, platformEmails, zoomAlerts, deals,
phoneKyc } }`, each with `rounds`, `ms`, `more` and totals. A job with `more: true` tick after tick is
falling behind: look at its `ms` before raising a batch size (`MINUTE_BATCH` in `packages/core/src/cron`).

The shortest gap anywhere is 10 minutes — saved searches
(`MIN_INTERVAL_MINUTES`) and skills (`MIN_SKILL_INTERVAL_MINUTES`, migration
0038) alike — against the 5-minute tick: 2:1, so a backlog drains. Change the
tick and the floor together or not at all.

## After the first deploy — verify, do not assume

    # 1. The cron endpoint is reachable AND closed to strangers.
    curl -s -o /dev/null -w '%{http_code}\n' \
      -X POST https://<project>.vercel.app/api/cron/alerts
    # expect 401. A 200 here means CRON_SECRET is not set — stop and fix it.

    # 2. It runs with the secret.
    curl -s -X POST https://<project>.vercel.app/api/cron/alerts \
      -H "x-cron-secret: $CRON_SECRET" | jq
    # expect { ok: true, claimed, delivered, ... }

    # 3. Then watch the web project's logs: a GET /api/cron/alerts every 5 minutes.

Also worth a look on day one: `/` renders listings (the build reached the
database), `/search` returns results, `/listing/[id]` opens, and `/chat`
either answers or 503s with a readable reason rather than a stack trace.

`docs/TEST-PLAN.md` is the manual pass that needs a browser.

## AI help for the contacts import (ADR 0056)

1. **Migration 0064** (`listing_import.ai_mapped`, `ai_clean`) — apply before deploying this code:
   the import screens read both columns.
2. **Environment** — both projects: the console maps columns at upload and runs dry-run chunks
   while the page is open; the web cron carries on a dry run whose tab was closed.

       ANTHROPIC_API_KEY                    Already set. Unset: imports work exactly as before
                                            (header synonyms only, no "AI fixes" box).
       ANTHROPIC_IMPORT_MODEL               Default claude-opus-5-5 (low effort). Must be a model
                                            priced in packages/ai/src/models.ts. Not
                                            claude-haiku-5-5: a large chunk can pass its
                                            100K-token price tier, which is not modelled.
       IMPORT_AI                            `off` switches both steps off.
       IMPORT_AI_DAILY_BUDGET_USD_PER_AGENCY  Default 1. Trailing 24 h, both steps together; over it,
                                            the synonyms stand and failing rows say so.

3. **Check** (TEST-PLAN **BJ**).

## Skills, matched buyers, more roles, the inbox assistant (ADR 0058–0062)

1. **Migrations**, before deploying this code: **0065** (`skill_switch`) and **0066** (`email_batch.listing_id`,
   `listing_snapshot`) are applied; **0067** (three contact roles) was applied 2026-10-28. The contact form and
   directory list the new roles, so 0067 must be in before this code is deployed.
2. **Environment** — console only (the inbox assistant runs from the open conversation):

       ANTHROPIC_API_KEY                     Already set. Unset: no assistant over the reply box.
       ANTHROPIC_SKILL_AGENT_MODEL           The model both calls use (default claude-sonnet-5-5).
       INBOX_AI                              `off` hides the assistant on every conversation.
       CONTACT_SUMMARY_AI                    `off` turns off a profile's summary (ADR 0083).
       CONTACT_SUMMARY_DAILY_BUDGET_USD_PER_AGENCY   default 2.
       INBOX_AI_DAILY_BUDGET_USD_PER_AGENCY  Default 2. Trailing 24 h, summaries and drafts together; over
                                             it, the buttons say the budget is used up.
       NEXT_PUBLIC_WEB_URL                   Already set. `{{listing_link}}` points at its /listing/<id>.

3. **Inbound email** is ROADMAP 1.6's other half and needs no code — see "Email conversations" above
   (`MAIL_INBOUND_DOMAIN`, `MAIL_REPLY_SECRET`, the MX record). Until it is set, the assistant still works
   on enquiries and on what the agent sent; clients' replies just don't come back into the thread.
4. **Check**: TEST-PLAN **BK**, **BL**, **BM**, **BN**, **BO**, **BP**.

## The deal pipeline (ADR 0063)

1. **Migration 0068** (`deal` with its commission columns, `deal_condition`, `deal_event`) before deploying this
   code: the listing page's Deal tab, `/pipeline`, `/finance` and `/my-commission` read them. **0067** too, for
   settling's Past client tag. Both applied 2026-10-28.
2. Nothing new in the environment. The web project's every-minute cron (`/api/cron/minute`) now runs the deal
   sync and the condition/settlement reminders.
3. **Check**: TEST-PLAN **BQ** and **BR**.

## The property page (ADR 0065)

1. No migration of its own, but `/properties` and `/my-properties` read the deal: **0068** first.
2. **Environment** — console only:

       PROPERTY_AI                              `off` hides the summary button on every property.
       PROPERTY_AI_DAILY_BUDGET_USD_PER_AGENCY  Default 2. Trailing 24 h of property summaries; over it, the
                                                button says the budget is used up. AI_DAILY_BUDGET_USD still caps all AI.

   The summary uses ANTHROPIC_API_KEY and ANTHROPIC_SKILL_AGENT_MODEL, like the inbox assistant.
3. **Check**: TEST-PLAN **BS**.

## More workflow triggers (ADR 0066)

1. **Migration 0069** (widens `workflow_event_kind_check`) before deploying this code — a scan inserting a new kind
   into the old CHECK would fail the minute tick's workflow step.
2. Nothing new in the environment; the scans run in the existing minute cron, only while a workflow wants them.
3. **Check**: TEST-PLAN **BT**.

## "AI decides" in a workflow (ADR 0067)

1. **Migration 0069** also adds `workflow_run.decision` — the minute tick writes it, so 0069 goes in first.
2. **Environment** — the **web** project (the minute cron runs the decision):

       ANTHROPIC_API_KEY                         Set it on web too. Unset: every decision is "Not sure".
       ANTHROPIC_SKILL_AGENT_MODEL               The model (default as for the inbox assistant).
       WORKFLOW_AI                               `off` makes every decision "Not sure".
       WORKFLOW_AI_DAILY_BUDGET_USD_PER_AGENCY   Default 2. Trailing 24 h; over it, "Not sure" with the reason.

3. **Check**: TEST-PLAN **BU**.
