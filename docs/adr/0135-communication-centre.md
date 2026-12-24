# 0135: Communication Centre — every channel's conversations in one place, answered from there

**Status:** accepted 2026-12-24 (the user: Stitch "Remix of Communication Centre", 9681368144395797908; mocks
`docs/mocks/communication-centre/`). "However many platforms we attach, or a simple message, it comes here and the reply goes
from here. Same UI, and the logic right."

- **One page per console**: `/communication` (agency) and `/my-communication` (agent), "Communication Centre" in the sidebar
  under Live Hub / AI Agents. Inbox, Texts and Social inbox stay as they are; they are what other screens link to.
- **A conversation is the existing unit of each channel**, read by that channel's own scoped reader — never a copy:
  email = a `mail_thread` (`listMailThreads`), SMS = a number + counterpart (`listSmsConversations`), Facebook / Instagram =
  one sender (`social_identity`) on the agency's own Page (`listSocialConversations`, owners and admins, `social:read`).
  So an agent sees exactly what their inbox and texts show them. Up to 100 a channel, merged newest first, searched in memory.
- **Channels list = what is connected.** Email always; SMS when the agency has a number; Facebook / Instagram when a Page is
  connected. WhatsApp, TikTok and X are drawn as the design shows them, "Not connected", with no count — nothing on the
  platform receives them yet. Adding one later is a reader and a sender here, nothing else.
- **Reply goes back the way it came**, through the channel's own send code and its own checks: email `sendThreadReply`
  (ADR 0016/0026), SMS `sendSms` from the actor's own number (an owner reading an agent's texts reads only), Facebook DM
  `POST graph.facebook.com/v27.0/{page}/messages` (`messaging_type: RESPONSE`, Page token, `pages_messaging`), Instagram DM
  `POST graph.instagram.com/v27.0/me/messages` and Instagram comment `POST /{comment}/replies` (the account's token,
  `instagram_business_manage_messages` / `_comments`) — all already granted (ADR 0115/0118). Meta's docs read 2026-12-24.
  A DM is refused after Meta's 24-hour window from their last message (said before the send, not as Meta's error). A
  Facebook comment opens on Facebook: replying needs `pages_manage_engagement`, not asked for.
- **Our replies are a new table `social_reply`**, not rows in `social_message`: that table means "what the person wrote"
  to the intent job, the leads board and the morning brief, and stays so. A reply is written `queued` first, then `sent`
  with Meta's id or `failed` with the reason (the SMS pattern). Network before no transaction: the row is one statement.
- **Unread** is per person, as mail and texts already are: `social_read` (identity, user). "Mark all read" writes the
  three read tables for what this person can see, one statement each.
- **Cards**: Conversations (+ today), Unread (> 15 min waiting), Unassigned (no agent on the lead or contact; SMS is the
  number's agent), Priority (hot: the AI's urgency on their newest open lead, labelled AI, or marked Very likely by a person).
  Counted from the loaded rows, like the leads board.
- **Client panel** is the contact's own data (`getContact`): roles, likelihood, agent (Change = `assignContact`, admins),
  interested property (their newest lead's listing), and the lead score (`scoreLead`, ADR 0134 — a rule, never a model) with
  the lead's AI summary labelled as the AI's. A conversation with no contact yet says so and links to add one.
- **Client role & action likelihood** (the modal): roles are `contact_role` (Renter = tenant); likelihood is a person's
  judgement, `contact.likelihood` (`very_likely | likely | moderate | low`, CHECK), migration 0127. One transaction with the
  activity entries; whoever may edit the contact may (`contact:update`).
- **AI suggestion** over the composer is the inbox assistant's reply draft (ADR 0062) on email only — a draft into the box,
  never sent. SMS and social have no drafter yet.

Not done: WhatsApp / TikTok / X receiving or sending; Facebook comment replies; message tags beyond the 24-hour window;
attachments from the composer.

## Amended 2026-12-24: the inbox moved in

The user: everything comes and goes from here — email, every platform connected later, simple messages. So the Inbox,
its Texts and New email live in Communication Centre, and the old routes redirect.

- **Sidebar**: Inbox (both consoles) and Social inbox are gone; Communication Centre carries the unread-mail count.
- **Redirects** (`apps/console/lib/to-centre.ts`): `/inbox?thread=&folder=` → `?c=email:<id>&f=`; `/inbox/texts?n=&with=`
  → `?c=sms:<n>:<with>` (`?new=1` → `?new=sms`); `/inbox/new?contact=&q=&body=` → `/communication/new`. Every old link
  (emails to agents, leads board, dashboards, bookmarks) lands on the same conversation. Same for `/my-inbox`.
- **Folders** `?f=`: the inbox's Unread, Assigned to me, Offers, Agency mailbox, now over every channel. "Mine" keeps the
  inbox's rule — the lead's agent; with no lead, the contact's; a text, the number's agent. Offers and Agency mailbox are
  offered only where `listMailThreads` says this person may open them (can()).
- **In the conversation** (email): the lead's form message opens it; their quoted history is cut (`stripQuotedReply`);
  Status and Assigned to are the inbox's own controls (`lead-triage`); "View original formatting" is the same sandboxed
  frame; attachments listed; a failed send offers Send again (and from the platform address after a Gmail failure); the
  "Sent from" line. `MailSync` runs here, so inbound mail is pulled while the page is open, as the inbox did.
- **Header**: New email (`mail:compose`) → `/communication/new`; New text (only with an own number) → `?new=sms`; the
  agency's own address beside the subtitle on the agency console; the "inbound not set up" notice.
- **Facebook / Instagram**: what the AI read their message as is a labelled pill (AI); Tie a sender to a contact by email,
  and Untie, in the client panel (`linkSocialIdentity`, can()). `/social` stays for connecting Pages (Manage Pages).
- Deleted: `InboxPage`, `InboxView`, `TextsScreen`. Kept: `ThreadList`/`ThreadReader` (contact profile, admin's read-only
  inbox), the compose page (moved).

Production order: migration 0127 must be applied BEFORE this ships — without it the centre's list errors, and the
inbox would now redirect into it.
