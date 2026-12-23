# 0134: Leads board and the lead workspace

**Status:** accepted 2026-12-23 (the user: Stitch "Remix of Leads and Opportunities", 3086961314573487264; mocks `docs/mocks/leads/`).
"Make the same design. The popup that opens a lead should be navigation, next page, back. Everything in the leads section is a
lead: any email, message, phone call, enquiry, inspection, auction, meeting."

- **Every inbound thing is a row**, read from the tables that already hold it; no new table, no migration. Core
  `listLeadBoard` (`packages/core/src/leads/board.ts`) calls the existing scoped readers in parallel, one statement each, each
  only when `can()` lets this person read that source: `listAgencyLeads` (enquiry, inspection, appraisal, offer; an enquiry or
  inspection through a listing with an auction date is an **auction** lead), `listMailThreads({ withoutLead })` (email no lead
  owns — a lead's own thread is drawn as the lead), `listSmsConversations` (one row per conversation), `listMissedCalls` (30 days),
  `listAppointments` (client appointments, upcoming and past: meetings, inspections, appraisals, calls, Zoom) and
  `listSocialMessages` (owners and admins). An agent's `/my-leads` holds exactly what those readers already show them.
- **Up to 100 rows a source**, merged newest first, filtered and paged in memory (25 a page). The cards count the loaded rows.
- **Stage** is the lead's own status (new, contacted, qualified, nurture → "Active", closed); for the rest it is read off the
  record (unanswered → New, answered → Contacted, an appointment ahead → Active, done or cancelled → Closed). The design's
  Converted and Lost are one "Closed": the platform does not record which.
- **Converted and Lost** (amended 2026-12-24, the user: "add converted and lost too"): migration 0126 adds `lead.outcome`
  ('converted' | 'lost' | null), allowed only while `status = 'closed'`. Status stays the open/closed truth, so every "is it
  open" rule and the workflows' `lead.status_changed` (`to: 'closed'`, now with `outcome`) are unchanged. The status control
  offers New, Contacted, Qualified, Nurture, Converted, Lost; a lead closed before outcomes existed keeps "Closed" until someone
  picks. The board shows the design's seven pills, and a "Closed" pill only while rows ended with no outcome exist (old leads,
  meetings that are over). Ended rows have no likelihood. Deploy-order safe: see DEPLOY.md "Lead outcomes".
- **Temperature** only where something stored says it: the AI's urgency on a lead (labelled AI, ADR 0078), the AI call-back's
  priority on a call.
- **Likelihood / lead score** (amended 2026-12-24, the user: "make it exactly the same"): `scoreLead` in core, a fixed rule
  over what the row holds — stage gives the base (New 40, Contacted 55, Active 65, Qualified 75), hot +15 / warm +5 / cold −15,
  an agent +5, a known contact +5, older than 14 days −10 and older than 30 days −20; kept within 1–99; none once closed. It is
  computed, never asked of a model (non-negotiable 4), and says why (the title on the bar, the workspace's score card). It is
  labelled "Lead score", not the design's "AI lead score". The workspace shows the best score among the person's open leads.
- **Board header and filters as drawn**: Lead type = role, Source = what it is (enquiry, email, SMS, call, meeting…), More
  filters = the likelihood pills (80%+, 50%+) and Export CSV. "Sync portals" opens Integrations, where the mailboxes and feeds
  that bring portal enquiries are connected; there is no separate portal sync. The checkbox column selects rows on the page.
- **The workspace is pages, not a popup**: `/leads/<contactId>` (Overview) and `/leads/<contactId>/<tab>` for Personal,
  Requirements, Communication, Properties, Journey, Tasks, Notes; `/my-leads/...` on the agent console. Each page has the tab bar,
  Back and Next to the neighbouring tabs, and "All leads". A row with no contact yet opens where it lives (thread, texts, call).
  Every read is the contact profile's own (ADR 0018), so the workspace shows what `/customers/<id>` would.
- **The right-hand panel is facts, not a model**: the contact's next action and ADR 0083's signals. Text a model wrote (a lead's
  AI summary) carries "AI generated".
