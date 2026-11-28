# 0108 — Export: an email code first, a complete backup, and an offline viewer

**Status:** accepted 2026-11-28 (the user's decisions: a Drive-ready file, not a Drive upload; one package with two
plain sections on the page). Amends ADR 0104.

**Why.** A client asked to see their data when the internet is down. ADR 0104 gives a member their data as CSVs;
this makes the download the backup: complete, cut at one moment, opened offline by a page that needs no network,
and guarded by a code sent to the member's email.

**1. An email code before any export.** Quick CSVs and the full backup alike, for every member (agents too).
- "Send code" writes a 6-digit code (crypto random) as `sha256(id:code)` in `export_code` (migration 0112, RLS on,
  no grants), valid 10 minutes, then emails it. At most 3 codes in 15 minutes and 10 a day per member.
- The code is checked in constant time, once; 5 wrong tries burn it (`export_code_locked` in the audit log). A
  member's code never opens another member's window.
- A right code opens a 15-minute window for that member in that agency. `requestFullExport` and `startQuickExport`
  refuse outside one (`ExportError` `needs_code`); a quick CSV link then lands on the data page's code form and
  continues to the same download. `data_exported` records `verified: 'email'`.
- No mail configured means no export, with the reason. `data:export` stays out of the TOTP `MFA_ACTIONS`: one gate,
  not two codes.
- The window is the member's, not the session's (the signed identity carries no session id). The code proves the
  inbox; someone who holds the inbox can also reset the password, so it raises the bar against a stolen session or
  an unlocked laptop, not against a stolen inbox.

**2. Complete.** New files, each scoped by its own screen's rule: `buyer_requirements` and `customer_properties`
(customers the member sees), `price_history` (listings in scope), `deal_conditions` and `deal_history`
(`visibleDealsSql`), `appointment_attendees` (`appointmentScopeFilters`), `email_campaigns` (the bulk email screen:
own, or the agency's for an admin), `email_templates` (the templates screen, retired ones too), `team_messages`
(threads the member is on), and for owners and admins `sms_opt_outs` and `audit_log`. Deals gain
`vendor_contact_id` and `buyer_contact_id` (last columns). A unit test lists every table with an `agency_id`: each is
in the member export or named in `NOT_IN_MEMBER_EXPORT` with a reason, so a new table cannot be missed silently.
Still never exported: ADR 0104's list, plus automations and workflows (settings, not records), saved filters,
opportunities (derived), notifications and read receipts.

**3. One moment, start to now.** The export's `created_at` is its `as_of`: every file keeps rows created before
`as_of` + 1 ms (`backupCutoff`; the database keeps microseconds and a JavaScript date milliseconds, so a plain `<=`
dropped rows made in the request's own millisecond, which the smoke caught), whenever the agency began. The steps run as separate jobs (no transaction may outlive a tick), so a row *edited*
during the build shows its new value and a row deleted is gone; the README says so. Deleted records are not kept.

**4. Drive-ready package.** One top folder, `LocalAgentHub-backup-<agency>-<date>/`, in every part: `README.txt`,
`viewer.html`, `manifest.json` (format 1, as_of, first record, agency, who, scope, rows per file) and `csv/*.csv`;
the photos and documents parts add `photos/` and `documents/` to the same folder. Extracted together they are one
folder to drag into Google Drive, OneDrive or Dropbox; Sheets and Excel open the CSVs (UTF-8 with BOM).

**5. viewer.html.** One file, no network: its own CSP (`default-src 'none'`, script and style by hash, images only
from `blob:`), fflate and the app inlined (esbuild, checked in as `viewer.generated.ts` with a test that it matches
its source). The member chooses or drops the backup zip (and photo zips) or the extracted folder; nothing is
uploaded. Read-only: overview, customers with their whole history, listings, leads and enquiries, deals, calendar,
emails, texts, calls, team. Every value is set as text; links in the data are not clickable. An ADR 0104 `data.zip`
(no manifest) still opens, marked "date unknown"; an unknown format is refused with the reason. Also served alone by
`GET /api/exports/viewer` (`data:export`). Desktop browsers; mobile not yet (a narrow window shows three columns).
No `<select>` anywhere: WebKit draws one with an internal stylesheet that this CSP refuses (found by the e2e in
WebKit), so filters are buttons. Quick CSV links are plain links (`ExportLink`), not `download`: with `download` the
browser would save the code page's redirect as a file instead of showing it.

**Limits.** The viewer holds the backup in memory. Measured (Chromium, M-series Mac): 50,000 customers, 50,000 notes and
100,000 emails open in 0.5 s and take ~130 MB; search 0.2 s. A backup several times that needs a computer with the memory. The backup is
as fresh as its last download: someone must download it while online (a scheduled backup is a later decision).
The files are not encrypted; the page and README say to keep them on an encrypted device or a private folder.
