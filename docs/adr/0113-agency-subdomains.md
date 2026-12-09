# ADR 0113 — Each agency's own host: a door, never a key

**Status:** ACCEPTED, 2026-12-10 (the client, through the user: every agency gets `{slug}.findoraaus.com.au`, one
shared database, ADR 0030's isolation unchanged). The user's decisions: **D1** one host per agency serves both consoles
and the path picks the surface; **D2** Cloudflare `*` CNAME + a post-commit Vercel API call per agency (nameservers stay
at Cloudflare), idempotent, retried, with a backfill; **D3** `agents.*` and `agency.*` keep working and send a signed-in
member on to their agency's host. Amends ADR 0003 (cookie), ADR 0049 (admin) and non-negotiable #12.

## Decision
1. **The host is a door, never a key.** `agencyId` always comes from the membership (`memberContext`). The host's slug
   only decides whether this signed-in person is at *their* agency's door. Middleware puts the slug on
   `x-console-agency-slug` (deleted first, like the session headers); the console's one actor loader
   (`load-actor.ts` → `agencyDoor`) shuts the actor's agency for the request when the slug is not theirs, so the page,
   every API route and every server action refuse through `can()` — they all load the actor there. Block `wrong_agency`.
2. **Slugs are DNS labels** (`@repo/auth/agency-host`): ≤ 63, `[a-z0-9-]`, no `--`, never a reserved name (the console
   hosts, `www`, `api`, `admin`, platform words). `slugifyAgency` cuts at 58; `allocateSlug` skips reserved names ("Admin"
   → `admin-2`). Migration 0115: a CHECK (DNS label, never `www|agents|agency|admin|api|app`) and `agency.host_ready_at`.
3. **Surface on an agency host (D1)** is `surfaceForPath`: `/assistant`, `/listings`, `/my-*` are the agent desk, the rest
   the agency console (a unit test reads both route groups' folders). An API call takes the surface of its same-origin
   Referer, else `agent`. `allowedSurface` gives the assistant and help the agency surface only when
   `can(actor, 'console:agency')`. `CONSOLE_SURFACE_OVERRIDE` never applies to an agency host. Rule #12 now reads: the
   surface comes from the host — and on an agency's own host from the host plus the path.
4. **No registering on an agency host:** `/get-started` and `/signup` without an invite go to `/login`. The login page
   names the agency; a host no agency has is a 404.
5. **Bringing a host up (D2):** registration queues an `agency.host` job inside its transaction (no network there). The job
   calls the provisioner (`AGENCY_HOST_PROVISIONER=vercel`: `POST /v10/projects/{id}/domains`, a 409 then `GET` 200 is
   "already ours", unverified → one `verify`; `none`: a wildcard domain already serves it), then asks
   `https://{slug}.<root>/api/health` itself. Only a 200 there sets `host_ready_at`, and only then is anyone sent to it.
   8 attempts with the queue's backoff; dead → Failed work, replayable. The minute tick's `agencyHosts` (every 10 min)
   queues every agency without a ready host and without a job for its current slug: the backfill and the safety net.
6. **Sending members home (D3):** `requireConsoleAccess` redirects to the member's own host, same path and query, from
   `agents.*` / `agency.*` or from another agency's host, once `host_ready_at` is set and `AGENCY_HOST_BASE` is on.
7. **Cookie (amends ADR 0003):** the browser's Supabase client now writes the session under `COOKIE_DOMAIN` from the
   first sign-in (the root layout puts `cookieDomainFor(host)` on `<html data-cookie-domain>`). Before, the shared cookie
   only appeared on middleware's first refresh, so a member sent to another host arrived signed out.
8. **Admin (amends ADR 0049):** an agency's **Logs** tab — its own address, the setup job, its dead jobs and failed
   workflow events (replay), its newest 50 jobs. `/failed-work?agency=<id>` narrows to one agency. Sentry tags every
   console error with `agency_id` (a no-op until the DSN is set).

## Off by default
`AGENCY_HOST_BASE` unset (today everywhere): no host is an agency's, nobody is redirected, no job is queued — the console
behaves as before. It must sit under `COOKIE_DOMAIN`.

## Alternatives
A database per agency (the client's first idea: cost, N migrations, and the public site searches every agency's
listings). Resolving the agency from the host (the host would become a key). Middleware checking membership (edge, no
database). A wildcard domain with Vercel nameservers (D2 kept Cloudflare; Vercel documents ACME delegation as another
way — then `AGENCY_HOST_PROVISIONER=none`). Invite links on the agency host (they stay on `agents.*`, which sends the
new member home after sign-in).

## Consequences
One redirect hop for a member who bookmarks `agency.*`. OAuth returns still land on the registered `agency.*` return URI
and reach the agency host through D3. Vercel does not document whether a single subdomain under an external `*` CNAME
gets its own certificate; the health probe is what decides readiness either way. Supabase Redirect URLs need
`https://*.findoraaus.com.au/**` (`*` does not cross a dot, so one level only — which is all a slug is).
