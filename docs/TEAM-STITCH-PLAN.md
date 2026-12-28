# Agency & Team Management — the Stitch workspace (ADR 0144, 0145)

Client design: Stitch project 394350011575160205, 24 screens. Branch `feat/team-stitch`, worktree
`../realestate_ai-team-stitch`. Decided by the user 2026-12-28: everything in the design; HR data in an owner-only
vault (0145); roles stay the 6 fixed roles, the matrix is read from `can()`.

Legend: **have** = data exists today · **add** = additive column/table (migration 0133) · **vault** = ADR 0145 ·
**later** = shown as not yet available.

## Shell (every screen)
Tab bar: Agency Dashboard · Agents (n) · Staff (n) · Roles & Permissions · Teams & Office · Team Chat (n online) ·
Agency Settings; chip "1 Office · N Users · N Online" (have: office, membership, user.last_seen_at). "Add User" opens
the quick invite (ADR 0141, built).

## 1. Agency Dashboard `/team`
- Stats: Total users (+online, pending) · Active agents (by position) · Staff members (by department) · Office (+teams).
  have/add (position, department).
- Agency Management & Control: Manage users · Permissions (6 role templates) · Office & Teams · Security & Audit
  (MFA: have — `mfa`; recent logs: have — `audit_log`).
- Directory: user + member number + online · position & team · access role · workload (listings · leads, or open
  tasks for staff) · status · actions (open workspace, message, Resend invite). have/add (number).
- Insights: SQL sentences — not seen in 14 days, pending invites, licences expiring. have.
- Agents Online · Task Chat: last messages of the team channel, send box. have (team messages).
- RBAC template table for one role (read from can()). have.

## 2. Agents `/team/agents` and 3. Staff `/team/staff`
Stats (total/active/pending, online, by team, office) and the directory (Position & Team, Status, Access Role,
Listings/Leads or Department, Last login). Last login: user.last_seen_at. have/add.

## 4. Roles & Permissions `/team/roles`
6 role cards with member counts; matrix per role: modules × View/Create/Edit/Delete/Approve/Export + data scope, each
cell from `can()` on a probe resource (own / assigned / agency). "Create Custom Role": later. Assign a role: existing
Edit (ADR 0140).

## 5. Teams & Office `/team/teams`
Office card (have: office), teams with lead and members (have: team, team_member.role_in_team), create/rename team,
add/remove members, set lead. Needs core write functions + permission tests (team:manage = owner/admin).

## 6. Team Chat `/team/chat`
Channels = team threads (have: ADR 0035), online colleagues (last_seen_at), messages, send, "Create task from chat"
(have: tasks). A channel for all office: a thread with every member.

## 7. Agency Settings `/team/settings`
Agency profile & licence (have: agency profile), subscription & seats (have: billing/seats), AI policy (have: skill
switches/automation policy, read-only summary), recent access & audit (have: audit_log). Links to the existing
settings pages for editing.

## Agent workspace `/team/agents/[userId]/[tab]` (10 tabs)
Header: name, online, role chip, position · team · office · AG-number; Message, Edit Permissions (→ role), Handover
(→ existing offboarding transfer).
1. Overview: listings, active opportunities, quarter sales volume, licence status; listings & offers list; access
   summary; coaching sentence (SQL). have.
2. Personal & Professional: legal name, number, email, mobile, office ext., preferred channel (add); licence,
   expiry, REIV, CPD (add); employment type, start date (joined_at), commission split, suburbs, languages, reports to
   (add), bio (have). Emergency contact, payroll, home address: vault.
3. Assigned Listings: stats + table (listing number, role lead/co, price, status, enquiries, inspections, offers). have.
4. Leads & Opportunities: stats + table (stage, value, priority, next action). have.
5. CRM & Contacts: stats + table. have.
6. Performance: quarter volume, avg days on market, appraisal→listing, lead response, CSAT (reviews), recent closed
   deals (have); targets vs actuals (add: agent_target). GCI: commission amount is not stored → shown only if the
   agency records it (later).
7. Teams: memberships, handover partners (co-agents on shared listings), office. have.
8. Access & Permissions: role matrix (can()), MFA status, last seen; sessions list / revoke all: Supabase admin
   sign-out (add, owner/admin).
9. Activity & History: audit_log by actor, newest first. have.
10. Documents & Compliance: vault (hr_document) + licence row from the profile.

## Staff workspace `/team/staff/[userId]/[tab]` (8 tabs)
Overview (responsibilities = open tasks assigned, access summary), Personal & Employment (add + vault: leave, bank,
super, emergency), Department & Position (add: department, title, supervisor, mandate, approval authority; direct
reports = reports_to), Assigned Responsibilities (have: tasks), Teams, Access, Activity, Documents (vault).

## Built (2026-12-28, branch feat/team-stitch, local)
All 24 screens' content is on real data, except: GCI (commission amounts are not recorded), the Agent Access tab's
"Revoke all sessions" (sessions are listed, not revoked), and custom roles (the user's decision). The polish pass
added Handover Records (work moves, both stay), Team on Create New User, the Dashboard's latest-conversation card;
a production-build crawl of all 20 team pages and 63 links found 0 broken. Added beyond the
first plan: `member_task` (migration 0134) for staff responsibilities and Create Task from Chat; `team_changed` and
the HR audit actions; /team/hr-file for opening a vault file. Found on the way: `can()` lets a read-only member who
is named on a listing or assigned a lead edit it (`listing:edit`, `lead:update` lack the write check) — shown
truthfully in the matrix, not changed here; the user's call.

## Phases (each: tests + break-check, commit; DEV only)
1. ADRs + this plan. 2. Migration 0133 (additive) + core read models with query counts + permission tests.
3. Shell + Dashboard + Agents + Staff. 4. Agent and Staff workspaces. 5. Roles matrix. 6. Teams & Office writes.
7. Team Chat. 8. Agency Settings. 9. HR vault (0145). 10. Help lines, TEST-PLAN, smoke group, browser run vs Stitch,
budgets, STATUS/SESSION. Production and push: the user's go only.
