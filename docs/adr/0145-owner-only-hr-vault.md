# 0145: An owner-only HR vault for a member's personal and payroll details

**Status:** accepted 2026-12-28 (the user chose "Owner-only HR vault" over storing plainly or not storing). Part of
the Stitch workspace (ADR 0144): the Details and Documents tabs.

## Context
The design shows a home address, emergency contact, bank BSB/account, superannuation, leave balance, and HR files
(employment agreement, police check, confidentiality deed, insurance). That is sensitive personal information under the
Privacy Act (APP 11). The existing `document` table is agency-wide and chunked for the AI; it must not hold these.

## Decision
- **Who:** the owner always; an admin only when the owner ticks "HR access" on their membership. Nobody else, not the
  person themself through this screen, not the assistant, not any AI view. `can(actor, 'hr:read' | 'hr:write', …)`.
- **Storage:** `member_hr` (one row per member) and `hr_document` (metadata). Bank account, BSB, home address and the
  emergency phone are encrypted with the integration key scheme (`encryptToken`, slot = row + column) and shown masked
  (•••• 4821); the full value only on an explicit Reveal, which is audited. HR files live in the private documents
  bucket under `hr/<agencyId>/…`, opened only by a short signed URL after the same check.
- **Audit:** every view of the vault, reveal, upload and change writes `audit_log`.
- **Never leaves:** not in the AI schema, not in the agency data export (redacted like other secrets), not in search,
  deleted with the member's agency data on closure.

## Consequences
No key in an environment means the vault refuses to save (fail closed), as connectors do. Losing the key loses the
encrypted fields, so the key is backed up with the others.
