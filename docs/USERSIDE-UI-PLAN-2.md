# User side, second round: Browse / AI Search, Property Hub, live progress, account menu, settings, dark theme

Asked for by the user on 2026-12-16 from six Stitch screens (`tmp/stitchclip.txt`, layout only: our name, our colours; never commit it).
Branch `feat/userside_ui_redesign`. **Steps 1 to 5 are built (2026-12-16). Step 6, the tests, is waiting: the user asked for none now.**

**Decided by the user**
- `/` opens on AI Search. Browse is today's Home. The sidebar under the switch stays the same in both, for now.
- Favourites moves into Property Hub. Saved, Recently viewed and more come later.
- Settings: build the screens now, their logic later. Theme works now, everywhere on the user side, and is remembered in a cookie.
- **Not now:** file attachments (with their storage and AI cost) and more than one account in a browser. Help and Install app: the user will say.

**What the reference file adds to the screenshots** (nine screens; the file also has Account, Personalisation, Memory, Connectors and Skills)
- Switch: two equal halves in one rounded box, the chosen one white with a soft shadow. Menu: 244 px, opens above the name, rows split by thin
  lines, a second small box opens to its right. Settings: 920 × 640 window, 252 px list on the left with a search box, the page on the right.
- Left out, because this site has no such thing: subscription and upgrade, username, two-factor, "Computer", Word/PDF skills, search console,
  analytics and Telegram connectors, advertising tracking.

**Rules:** one commit a step; the new check of each step broken once on purpose; every page at 1440 and 390 px; accessibility clean; no new package;
no live AI; `apps/console` (agent, agency and admin sites) untouched.

## Step 1: the switch and Property Hub
- `components/sidebar.tsx`: the switch under the site's name. AI Search → `/`, Browse → `/home`. Browse is lit on `/home`, search, sold, suburb,
  listing, property and compare; AI Search on everything else. Links, not buttons, so open-in-new-tab works. Home and Favourites leave the list.
- Property Hub → new page `/account/hub` with a tab row; one tab now, Favourites, which is today's page moved as it is. `/account/shortlist`
  leads there, so old links, the heart's "View saved" and sign-in returns still work. `lib/account-nav.ts` and the phone menu follow.
- **Done when:** `/home` is still static; every old link to Favourites lands on it; smoke's "every page offers a way into an account" still passes.

## Step 2: live progress and the buttons in the message box
- **Why nothing shows today:** the step's name is sent after the tool has finished (`property-chat.ts`, both loops). Send it when the tool starts,
  and again when it is done. One frame field, `status: 'running' | 'done'`, already in the type.
- The chat shows the steps of this answer as they happen: a spinner on the running one, a tick on the finished ones, the skeleton under them, and
  "Reading your message…" before the first. When the answer is complete they fold into one line, "Checked 3 things", which opens.
  Real steps only, in the server's words: no invented "thinking".
- An agent's chat first shows "Checking whose work this is…" only if that check takes over a second.
- A created task is a centred line in the chat, "Created scheduled task · name", as the reference has it.
- **Buttons in the box**, from the last answer: today's chips under an answer (`suggestions.ts`, built by the server, no AI cost) move into the box,
  and more kinds are added from what the turn did: homes found → Compare the first few, Cheapest first, Email me new ones; one home open → What to
  check, Nearby, Message the agent; sales → Compare suburbs. At most four and "More", which opens the agents' list the "+" opens now.
  Pressing one sends it. An agent's chat offers only its own work.
- **Done when:** unit tests show the running frame comes before the tool ends and the buttons for each kind of turn; an agent's chat never gets
  another agent's button; a screen reader hears one short line a step, not every redraw.

## Step 3: the account menu
- Pressing the name at the foot of the sidebar opens the menu instead of the page: who is signed in (name, email), All settings, Appearance
  (Light, Dark, System, in the second box), Sign out (the existing form). Keyboard arrows and Escape work; on a phone it is full width.
- **Add account** is drawn in the second box, greyed with "Soon". Help and Install app are not drawn until the user says what they do.
- Signed out: Sign in, and Appearance.

## Step 4: All settings
- A window over the page, from the menu or Ctrl/⌘ + Shift + comma. `?settings=<tab>` in the address, so Back closes it and a link opens a tab.
- Tabs and what is real on the first day:

| Tab | Works now | Drawn, marked "Soon" |
|---|---|---|
| Account | Name, email, change password, sign out, sign out everywhere, delete account | Picture, phone, download my data |
| Preferences | Theme, answer font (Serif / Sans-serif) | Text size, site language, AI answer language |
| Personalisation | | About you, answer length, use my location |
| Memory | Personal Property AI on/off, with its page | Use past searches |
| Notifications | | Email choices for tasks, alerts and news; browser notifications |
| Agents | The switches that exist today | |
| Connectors | | Google Calendar |

- A "Soon" control is shown but cannot be pressed: one that looks saved and is not would mislead.
- The search box filters the tabs and their rows. `/account` stays as a page for links; nothing is removed from it.
- No database change: the "Soon" rows get their columns when their logic is built.

## Step 5: light, dark, system
- One dark set of the existing colour names in `app/tailwind.css` under `[data-theme='dark']`; crimson slightly lighter so text on it stays readable.
- About 490 fixed colours in 40 files become those names. Maps, photos, brand logos and emails stay as they are.
- Remembered in a cookie for a year, `theme=light|dark`; System stores nothing and follows the device as it changes. A few lines in the page's head
  set it before anything is drawn, so there is no white flash and `/home` stays static. (Check that the site's script rules allow it.)
- Every user-side page, the sign-in pages and the legal pages. The agency, agent and admin sites do not change.
- **Done when:** a scan finds no fixed colour left outside an allowed list; contrast passes on every page in both themes; reload, a new tab and
  sign-out keep the choice.

## Step 6: finish
- All unit tests, typecheck, lint, both builds; smoke for the user side; the browser tests; TEST-PLAN steps; STATUS and SESSION.

## Later, when the user asks
- **Attachments:** photos and PDFs, three a message, 10 MB each, signed-in only, private storage; AI cost a file; what happens to them after 90 days.
- **More than one account:** up to five in a browser; needs its own decision record, because a mistake shows one person another's chats.
- Property Hub's other tabs: Recently viewed can start from the views already recorded for signed-in people.
