# ADR 0148 — A new agency waits for a platform admin; its own host comes after approval

**Status:** ACCEPTED, 2026-12-30 (the user: "admin sb approve kre ga tb mille gi agency ko wrna nhi"; the 19 agencies
already on the platform count as approved). Amends ADR 0113 §5 (when a host is queued) and ADR 0050 (two more controls).

## Decision
1. **`agency.approved_at`** (null = waiting) and **`agency.rejected_reason`**. Not a fourth `agency_status`: status is
   plan state (trial/active) and suspension, and the admin's plan form writes it. The column defaults to `now()`, so
   every row that existed (and the archive agency, seeds, fixtures) is approved; **only `registerAgency`** — the one
   self-serve door — writes null.
2. **Waiting shuts the door like a suspension** (`accessBlock` → `agency_pending` / `agency_rejected`): the actor has
   no agency, every can() refuses, and the console sends the member to `/pending` ("waiting for verification", or the
   reason it was declined). Nothing else in the console opens before approval.
3. **Approve / Reject** are admin controls (`platform:manage`, a reason for a rejection, `platform_action` rows, one
   transaction). Approve sets `approved_at`, clears a rejection and queues the `agency.host` job — registration no
   longer does, and the `agencyHosts` backfill skips agencies not approved. Reject keeps the agency (it can be
   approved later) and emails the reason.
4. **The email** goes through the platform outbox (ADR 0052), inside the same transaction. With agency hosts on, the
   "your address is ready" email is written by the `agency.host` job in the transaction that sets `host_ready_at`, so
   the link works when it arrives — only for an agency an admin approved (the 19 get no email). With hosts off,
   Approve writes it at once with the agency console's address.
5. **Signing in at the public site** (`findoraaus.com.au/login`) sends an agency member on to their console — their own
   host once it is up, else `agency.*` — with the shared COOKIE_DOMAIN session. Site users stay where they were.

## Consequences
A declined owner cannot register a second agency (still an active member); the admin approves or they ask support.
