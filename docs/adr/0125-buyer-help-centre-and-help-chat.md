# 0125: A help centre for buyers (/help), with the help bot from ADR 0088

**Status:** accepted 2026-12-19 (the user asked for it, from four Manus help-centre screenshots, with Property Platform's name in place of theirs).

- **Where it is.** The buyer's name at the foot of the sidebar → **Help** → a second box: Help center, Chat with help (`/help#chat`, opens the
  chat on arrival), Terms of service, Privacy policy. Each opens in a new tab, so the chat or search the buyer is in stays. Signed out, the
  small menu has a Help center row.
- **`/help`** is its own chrome (no sidebar): a search box and ten collections; a collection page has sections of article rows; an article page
  has breadcrumbs, the article, related articles and "Ask the help assistant". All static (`generateStaticParams`, unknown slugs 404).
- **One source:** `packages/core/src/help/buyer.ts` holds every article. The pages render them and the bot's guide is built from the same
  text, so they cannot disagree. A test holds every link in an article to a known page; another to unique slugs.
- **The chat** (corner of every /help page: Home | Messages, as the reference draws it) calls `/api/help`, which is `answerHelp` with
  `audience: 'buyer'`: its own prompt (`help-buyer@v1`) and `ai_run.feature = 'consumer:help'` ("Help bot (public)" on the AI cost page). One
  request, no tools, reads no records, nothing stored. Public and anonymous like the help centre: 6 a minute per IP, a daily cap
  (`AI_HELP_DAILY_CAP`, default 1000) and the platform AI budget. Outside the middleware matcher, so `ai_run` has no user on it.
- **English by default** (the user, 2026-12-19): the bot replies in English whatever the person writes in, and in Urdu or Roman Urdu only
  when they ask for it.
- **Not built:** the reference's language picker and "Did this answer your question?" faces (nothing would read them), and messages from a
  human team (the Messages tab is the AI assistant, and says so).
