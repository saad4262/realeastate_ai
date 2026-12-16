# User side: the remaining work, one task per loop turn

Written for a Claude Code loop, 2026-12-15. Branch `feat/userside_ui_redesign`. Background: ADR 0120, `docs/STATUS.md` (top section).
This file is the loop's memory: tick a task here in the same commit that finishes it.

## Each turn
1. Read this file. `git status` must show only known leftovers: `apps/web/next-env.d.ts` and five docs that are the
   user's (`COSTING*`, `HARDENING-PLAN`, `SKILLS-TEST-*`). This file is untracked until task 2.1 commits it. Anything else is unfinished work from the last turn: finish it first.
2. Take the **first** unticked task that is not `WAITING` or `BLOCKED`. Do that one only.
3. Read the files it names, then build the smallest thing that meets every "Done when" line (CLAUDE.md and ARCHITECTURE.md apply).
4. Run the checks below. Break what each new check guards, see it go red, restore it.
5. Tick the box, add one line under it (what was checked, what was not), commit with `git add` by path. Never `git add -A`.
6. Tell the user in Roman Urdu, in a few lines: what changed, what to look at, what is next.

**A check still fails after three honest tries:** put the code back to the last commit, mark the task `BLOCKED: <why>`, and go to the next
task that does not need it. **No task left that can be done:** update STATUS and SESSION, say what is waiting, end the loop.

## Limits
- Allowed without asking: edits on this branch, local commits, migrations on **DEV**, unit tests, smoke by group on DEV.
- Ask first, always: push, PR, merge, anything on production, live AI beyond US$0.50 in all (task 7.2), a new dependency, and any page not named in the task.
- `.env.local` is PRODUCTION. Load `.env.dev` as shown below, every time. A command that says "Refusing" is right: do not get round it.

## Checks
Every task: `pnpm test && pnpm typecheck && pnpm lint`.

Smoke, only the groups the task names (a whole run takes hours on DEV):
```bash
set -a; source .env.dev; set +a
export NEXT_PUBLIC_WEB_URL=http://web.lvh.me:3000 NEXT_PUBLIC_AGENCY_URL=http://agency.lvh.me:3001 NEXT_PUBLIC_AGENT_URL=http://agents.lvh.me:3001
ANTHROPIC_API_KEY= RESEND_API_KEY= VOYAGE_API_KEY= RETELL_API_KEY= SMOKE_LIVE_AI= SMOKE_ENABLED=true SMOKE_ONLY="Chat history" pnpm smoke
```
- Groups marked (HTTP) need the built site: `load/local-servers.sh build`, `start`, and `stop` after. Ports 3000 and 3001 must be free;
  stop only a server you started. An HTTP check that prints `–` was skipped, not passed.
- Two failures are older than this work: the `agency_id` index on `export_code` / `social_post_target`, and one leftover `e2e…-admin` account.
- Browser checks: a throwaway `e2eshot…@e2e.test` buyer on DEV, deleted at the end. Look at 1440 px and 390 px.

## Decisions (the user, 2026-12-15)
| | Decision |
|---|---|
| D1 | **New search** can do everything: answer, use every agent, set up a scheduled task. |
| D2 | **An agent** does only its own skill's work, never another's. |
| D3 | **A scheduled task** is what runs by itself ("give me a daily update"). The buyer says in the chat what they want and the guide builds it from that: one agent's step or several. "Top five" was only an example. |
| D4 | The AI still never says "best" and never writes a figure (CLAUDE.md 4 and 7). How many homes and in what order comes from the buyer's words; unsaid, the newest. |
| D5 | Search, listing, sold, suburb, property and compare pages move into the sidebar (phase 8). |
| D6 | Live AI on DEV is allowed at the end, up to US$0.50 in all. |
| D7 | The 46 Finder copies are in `_duplicates/` at the root, outside git, for the user to look at. |
| D8 | No photo upload for Visual Search: ADR 0080. |

---

## Phase 2: agents that remember and keep to their job

- [x] **2.1 Migration 0116, every column this plan needs** (so production gets one migration, not three)
  - `chat_thread.agent_key varchar(40)` null; `chat_thread.schedule_id uuid` null → `search_schedule`, on delete set null, with its index;
    `user.notifications_seen_at timestamptz` null.
  - First line `SET LOCAL lock_timeout = '1s'`, additive only, `IF NOT EXISTS`. Generate with `drizzle-kit generate`, then make it idempotent.
  - **Done when:** applied on DEV, the columns seen there, `pnpm --filter @repo/db test` green. Smoke: `Data layout`, `Foreign key indexes`.
  - *Done:* on DEV; the three columns and the index seen there; db tests green. Smoke's one failure is the old one (export_code, social_post_target).

- [x] **2.2 A chat saves its agent**
  - Where: `packages/core/src/chat/threads.ts` (`appendTurn` writes it only when it creates the thread; `getThread` and `listThreads` return it),
    `packages/ai/src/schemas/chat-request.ts` (optional `agent`, a catalog key), `apps/web/app/api/chat/route.ts` (`persistTurn`).
  - On later turns the server takes the agent from the stored thread, never from the browser, and only for the thread's owner.
  - **Done when:** tests show an unknown key is refused, a later turn cannot change the agent, and another person's thread id gives nothing.
    Smoke: `Chat history`, `Visitor history`.
  - *Done:* the agent travels in the `x-chat-agent` header like the thread id, not in the body (the body is what the model is given), and an unknown key is ignored. Smoke: set once, owner only, bad id. Its one other failure is the leftover e2e account.

- [x] **2.3 An agent keeps to its own tools**
  - Where: `dispatchTool` in `packages/ai/src/tools/index.ts`, beside the switch gate, using `CONSUMER_SKILL_OF_TOOL`. Both chat loops call it.
  - Everyone also gets the helpers `resolve_location`, `search_listings`, `get_listing` and `cancel_schedule`.
  - Return an error result, as the switch gate does. Do not shorten the tool list: it is the cached prefix.
  - Tell the model which agent it is in a server-written block, the way `onScreenBlock` does it, in **both** loops. Then the "Ask X:" prefix
    in `chat-view.tsx` goes.
  - **Done when:** tests cover a blocked tool, a helper, and no agent (everything allowed); parity snapshots change only for an agent's chat.
    Not proven without a live model: add that to 7.2.
  - *Done:* gate broken on purpose and seen red; agent block tested in both loops; the "Ask X:" prefix is gone. Whether the model obeys is for 7.2.

- [x] **2.4 The screens read the saved agent**
  - `/chat?thread=…` brings the agent's panel back after a reload. Library comes from `agent_key`. `myAgents` (`apps/web/lib/sidebar.ts`):
    favourites first, then most recently used. Delete the code that reads agents off titles, and its `shortcut:` notes.
  - **Done when:** `lib/sidebar.test.ts` covers the order; a browser run shows reload, Library and the highlighted agent. Query count on
    `/chat` does not grow with the number of chats.
  - *Done:* seen in a browser: panel, Library and highlight after a reload, hearted agent first. One more read (hearts), fixed however many chats there are.

- [x] **2.5 The three agents with nothing to do in a chat**
  - `property_monitor`, `inspection_notes` and `personal_profile` have no chat tool. Their chat shows a button to their own page (Watching,
    Inspection notes, Personal Property AI) and starters the guide can really answer (`agent-starters.ts`).
  - A test fails when an agent has neither a tool nor a page, so a new one cannot be forgotten.
  - **Done when:** the test is green and all three are seen in the browser.
  - *Done:* the chat of those three shows a button to their page instead of starters; the guard test was broken on purpose and went red; all three opened in a browser.

- [x] **2.6 "Skills" becomes "Agents" in what a buyer reads**
  - `consumerSkillOffMessage` (says "My account → Skills"), its tests, the smoke check that reads it, `app/unsubscribe/route.ts`.
    Buyer side only: the agency console keeps "Skills".
  - **Done when:** no buyer-facing "Skills" is left in `apps/web`. Smoke: `Consumer skills (ADR 0080)`.
  - *Done:* buyer text and the messages core sends it; the URL stays /account/skills, and the agency console is untouched.

## Phase 3: scheduled tasks that use several agents

Already built, do not rebuild: the clock and claim, the SQL report, the email, the run history (`packages/core/src/tasks/`), and the guide's
`draft_task` card. A task holds up to four sections; each section becomes one agent's step. One step is a whole task too.

- [x] **3.1 ADR 0121**
  - About ten lines: a step is a section owned by an agent; steps read SQL, so no model runs per step and no figure is
    model-written; the buyer's own sentence is kept on the task; email is the delivery, not an agent; Automations stay in their own tab.
  - **Done when:** it is written and matches D1 to D4 in this file.
  - *Done:* written; agrees with D1 to D4.

- [x] **3.2 Each section names its agent**
  - `tasks/sections.ts`: new_homes → property_search; sold, suburb_figures → suburb_insights; price_reduced, long_campaign → opportunities;
    open_homes → inspection_planner; watched → property_monitor.
  - `runOneTask`: one read of the buyer's switches per task. An agent that is off has its step skipped, and the report says
    "Comparison AI is off" in that place. It is never dropped silently.
  - **Done when:** tests cover on, off, and all off. Smoke: `Nearby AI` (it holds the Tasks checks).
  - *Done:* unit test (an off agent's step is not even read) broken on purpose and went red; smoke runs a real task with Suburb AI off. The Tasks check now has its own smoke group, `Scheduled tasks`: the Nearby AI group takes a quarter of an hour.

- [x] **3.3 A compare step**
  - New section `compare`, owned by `comparison`: the homes the task's search finds, side by side. It carries `count` (2 to 10, default 5) and
    `order` (`newest`, `price_asc`, `price_desc`, `reduced`; default `newest`). No migration: `sections` is already JSON, and a plain string
    stays valid for the others.
  - SQL picks and orders the homes (the search's own sorts, `findOpportunities` for reductions); `homeRows` gives the facts. With a price order,
    a home with no numeric price is left out and the report says how many were.
  - The opening sentence keeps its rule: no figures, no verdict (`taskSummaryPasses`).
  - **Done when:** tests cover order, fewer than asked, none, and no price. Smoke runs one real task end to end with the fake email transport.
  - *Done:* smoke ran one real task end to end with the fake email: price order, count 2, the unpriced home counted, facts from SQL. The count of unpriced homes covers the 24 homes a task reads.

- [x] **3.4 The guide builds a task from the buyer's words**
  - `draft_task`: say what each step does and whose it is, take `compare`'s count and order, and keep the buyer's sentence (`prompt` column, shown
    in Details). "A daily update on Pakenham" gives one step; "new homes in Pakenham, compare them, email me five" gives two.
  - The Scheduled tasks page's "New task" offers "Tell the guide" (opens the chat) beside the form.
  - **Done when:** tool tests cover one step, several, and a request no step can do (the guide says so, no card). Live behaviour goes to 7.2.
  - *Done:* tool tests: one step, several, none possible. The buyer's sentence is kept only if they really typed it (the server compares). The tool's payload snapshot was updated on purpose. Whether the live model builds the right card is for 7.2.

- [x] **3.5 The Scheduled tasks page**
  - `account/tasks/page.tsx`: cards in the Agents page's style with the steps as agent chips, last result, next run, on/off. The form moves
    behind "New task" and groups the steps by agent. Tabs stay Tasks | Automations.
  - **Done when:** seen empty, with tasks, and with Tasks switched off, at both widths. Create, pause and delete still work.
  - *Done:* seen off, empty, with a task, with the form open, at 1440 and 390; create, pause and a refused form tried in the browser.

- [x] **3.6 One task's page, with the right panel**
  - `account/tasks/[id]/page.tsx` with the same `InfoPanel` as an agent's chat. Middle: the latest report. **Activity:** each run, when, what
    each step found, emailed or not. **Library:** past reports. **Details:** what it does, its agents, when, pause, skip-empty, delete.
  - **Done when:** seen with a run, a failed run, and no run yet. Two reads, as now.
  - *Done:* seen with a good, an empty and a failed run and with none, at both widths; delete asks first. Three reads, not two: the third is the chats of 3.7.

- [x] **3.7 Chat about a task**
  - "Ask about this report" opens `/chat?task=<id>`. The server checks the owner, saves `schedule_id` on the new thread, and gives the model the
    latest report's rows (they came from SQL) as a server-written block. The browser sends only the id.
  - The task's Library then lists those chats under the reports.
  - **Done when:** tests show another person's task id gives nothing, and the report's text cannot arrive from the browser. Smoke: `Chat history`.
  - *Done:* `x-chat-task` carries only the id; another person's id gives nothing (smoke and unit); the report block cannot be closed by text inside it. Smoke for it is in `Scheduled tasks`.

- [x] **3.8 An agent's Activity tab**
  - Runs of the buyer's tasks that used this agent, newest first, at most ten, in one read. Replaces the "Nothing has run" note when there are any.
  - **Done when:** a core test covers the owner check and an agent with no runs.
  - *Done:* one read; owner check broken on purpose and the smoke went red; seen in a browser.

## Phase 4: searches

- [x] **4.1 Rename and delete from the sidebar**
  - Core `renameThread` (`chat:write`, owner only, 1–80 characters) beside the existing `deleteThread`. A "…" menu on each row: Rename, Delete
    with a confirm. Works by keyboard, and for a signed-out visitor's own chats.
  - Today's delete action sends the person to the history screen: from the sidebar, stay on the page unless the open chat was deleted.
  - **Done when:** permission tests for rename; both seen in the browser at both widths. Smoke: `Chat history`.
  - *Done:* core test: owner only, bad id, 1 to 80 characters (broken on purpose, red). In a browser: rename on /home, delete by keyboard alone, deleting the open chat goes to a new one; menu seen at 1440 and 390. The actions verify the session themselves, because /home is outside the middleware: the first version refused everyone there. Not tried: a signed-out visitor in a browser (the unit test covers the rule).

- [x] **4.2 Search the whole history**
  - Titles of all the person's chats (kept 90 days), not only the 30 loaded: `listThreads` takes a query; one GET endpoint, answering only
    about the caller, at most 30 rows; the box waits for a pause in typing.
  - **Done when:** a smoke check shows a signed-out caller with no cookie gets nothing, `%` and `_` are searched as plain characters, and an old
    chat outside the first 30 is found.
  - *Done:* `GET /api/searches?q=`. Smoke: a chat 80 days old outside the first 30 is found, `%` and `_` are plain characters (broken on purpose, red), a stranger and a visitor with no cookie get nothing.

## Phase 5: notifications

- [x] **5.1 Task results in the bell**
  - `apps/web/lib/notifications.ts`: the last few finished task runs, linking to the task. One more read.
  - **Done when:** the loader's test covers signed out, a task run, and a failed run.
  - *Done:* finishedRuns in core; loader test covers signed out, a report, a failed run; seen in the browser.

- [x] **5.2 "Read" follows the person to every device**
  - Use `user.notifications_seen_at`. Something is new when it **happened** after that time, so a meeting needs its invitation time, not its start
    time (`listCustomerMeetings` must return it). "Mark all read" is one server action on the caller's own row. Delete the browser storage.
  - **Done when:** a permission test for the write, and the red dot is gone in a second browser after "Mark all read".
  - *Done:* isNew from user.notifications_seen_at (meeting by invitation, email by unread + last activity); dot gone in a second browser; localStorage code deleted; three checks broken on purpose, red.

## Phase 6: the mic

- [x] **6.1 Speak instead of type**
  - The browser's own speech recognition; the button is not shown where the browser has none. The words go in the box; the person presses send.
  - `packages/core/src/http/security-headers.ts` blocks the microphone on every app. Allow it for our own origin on the web app only; agent,
    agency and admin stay blocked, and the test says so.
  - Chrome sends the sound to Google to turn it into words. Put that in the report to the user: the privacy policy may need a line.
  - **Done when:** the header tests cover both cases and the box works with the browser API faked.
  - *Done:* use-dictation.ts; header (self) on web only, console test broken on purpose → red; faked speech in the browser: words join, typing takes over, blocked mic explained, hidden when unsupported.

## Phase 7: finish

- [x] **7.1 Everything once more**
  - `pnpm test`, typecheck, lint, both builds, `/home` still static. Smoke in the groups phases 2 to 5 name plus `Consumer site (HTTP)`, `Speed`,
    `Consumer accounts (HTTP, signed out)` and `Account deletion`. Every page in the sidebar at both widths.
  - Manual steps for the user in `docs/TEST-PLAN.md`. STATUS and SESSION updated. `/ponytail-review` on the branch's diff, real findings fixed.
  - *Done:* tests, typecheck, lint, both builds; `/home` static; smoke groups pass but for local setup and one old account; 24 pages at both widths; review found no bug; manual steps in TEST-PLAN DJ.

- [x] **7.2 Live AI on DEV, at most US$0.50:** an agent staying in its job, a one-step and a several-step task each becoming one right card, a question
  about a report. Cost read from `ai_run` and reported.
  - *Done:* US$0.165 from `ai_run`. All four right after five fixes; also the plain "email me" with Tasks off. Left: a price range taken from the 8 newest sales (STATUS, Open).

- [ ] **7.3 WAITING, the user:** migration 0122 (it replaced 0115 to 0117) on production **before** the deploy, then push and PR.
- [ ] **7.4 WAITING, the user:** look through `_duplicates/` (36 identical, 10 differ) and delete it.

## Phase 8: public pages in the sidebar (do this before 7.1)

- [x] **8.1 Into the workspace.** Search, sold, suburb, listing, property and compare move into `(workspace)`. They must stay as fast and as cached
  as today (no session read in them), and Google must still see the same content and links.
  - *Done:* Six pages moved by git mv; same status, titles, meta, h1 and page links before/after (only the old header's own links went); no session read added; two columns start at xl, beside the sidebar; sticky bars sit under the menu bar; rename works from a listing page; 1440/1280/1024/390 checked, no overflow.
