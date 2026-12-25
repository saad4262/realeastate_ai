import type { HelpPageContext } from './pages';

/**
 * The buyer site's help centre (/help) and its help bot. One source: the pages show these articles and the bot's
 * guide is built from the same text, so what the bot says cannot drift from what the help centre says.
 * Bodies are the chat's Markdown (`parseChatMarkdown`); a link is `[words](/path)` and only paths in
 * `buyerHelpHrefs()` become links (a test holds every body to that).
 */

export const BUYER_HELP_FEATURE = 'consumer:help';

export type BuyerHelpArticle = { slug: string; title: string; summary: string; body: string };
export type BuyerHelpSection = { title: string; articles: readonly BuyerHelpArticle[] };
/** `icon` is a name in apps/web's line icon set; core only carries the word. */
export type BuyerHelpCategory = { slug: string; title: string; blurb: string; icon: string; sections: readonly BuyerHelpSection[] };

/** The site's own pages an article or the bot may link to. */
export const BUYER_HELP_PAGES: Readonly<Record<string, string>> = Object.freeze({
  '/': 'AI Search, the home page: ask for a home in your own words',
  '/home': 'Browse: the listings with filters',
  '/search': 'Search results: List, Map, Inspections and Auctions',
  '/sold': 'Sold homes: List and Map',
  '/agents': 'Find an agent or an agency',
  '/signup': 'Create a free account',
  '/login': 'Sign in',
  '/forgot': 'Forgotten password',
  '/account': 'Your account: every page under it, grouped',
  '/account/hub': 'Property Hub: your favourites and notes',
  '/account/watching': 'Addresses you watch',
  '/account/inspections': 'Inspection notes',
  '/account/for-you': 'Homes for you',
  '/account/skills': 'Agents: chat with each one, or switch it on or off',
  '/account/profile': 'Personal Property AI: what the guide learnt you like',
  '/account/messages': 'Messages with agencies',
  '/account/meetings': 'Meetings and notifications',
  '/account/delete': 'Delete your account',
  '/chat?agent=tasks': 'Scheduled tasks: a chat that sets up reports, alerts and automations',
  '/opportunities': 'Opportunities: price reductions and long campaigns',
  '/affordability': 'Affordability: repayments, stamp duty and borrowing',
  '/privacy-policy': 'Privacy policy',
  '/terms-of-service': 'Terms of service',
});

export const BUYER_HELP: readonly BuyerHelpCategory[] = Object.freeze([
  {
    slug: 'getting-started',
    title: 'Getting started',
    blurb: 'What the site does, Browse and AI Search, and the menu',
    icon: 'sparkle',
    sections: [
      {
        title: 'The basics',
        articles: [
          {
            slug: 'what-is-property-platform',
            title: 'What can I do on Property Platform?',
            summary: 'Find homes, understand them, and keep watch, with an AI guide beside you.',
            body: `Property Platform helps you buy or rent a home in Australia.

- **Find homes**: search live listings with filters, or ask the AI guide in your own words.
- **Understand a home**: what it is worth on the records, the suburb, zoning, nearby places, and what to check before you buy.
- **Plan**: repayments and stamp duty, renovation costs, and your open homes in a sensible order.
- **Keep watch**: save homes, watch an address, and get emails when something new comes up.

Most of it works without an account. An account keeps your favourites, notes, alerts and chats in one place. [Create a free account](/signup).`,
          },
          {
            slug: 'browse-or-ai-search',
            title: 'Browse or AI Search: which should I use?',
            summary: 'Two ways to look, at the top of the menu.',
            body: `At the top of the menu on the left are two buttons.

- **Browse** ([Browse](/home)) is the classic search: pick a suburb, price, bedrooms and other filters.
- **AI Search** ([AI Search](/)) is a chat. Write what you want, for example "3 bedroom house near a train station in Pakenham under 750k", and the guide searches the live listings for you.

Both search the same listings. Use whichever is quicker for you.`,
          },
          {
            slug: 'the-menu',
            title: 'Finding your way around the menu',
            summary: 'What each part of the sidebar is for.',
            body: `The menu on the left has everything:

1. **Browse** and **AI Search** at the top.
2. **Scheduled tasks**: reports, alerts and automations, set up in a chat.
3. **Property Hub**: your favourites and notes.
4. **Agents**: each AI agent, with its own chat.
5. **Searches**: every chat you have had, newest first. The search icon at the top finds one by its title.
6. Your name at the foot: settings, appearance, help and sign out.

On a phone, the menu button at the top opens it. On a computer you can hide it with the panel button.`,
          },
        ],
      },
    ],
  },
  {
    slug: 'account',
    title: 'Account',
    blurb: 'Signing up, signing in, password and your details',
    icon: 'user',
    sections: [
      {
        title: 'Signing up and in',
        articles: [
          {
            slug: 'create-an-account',
            title: 'How do I create an account?',
            summary: 'A free account keeps your homes, alerts and chats.',
            body: `1. Open [Create a free account](/signup).
2. Enter your name, email and a password.
3. If we ask you to confirm your email, open the link we send.

What you did before signing up on that browser, including your chats with the guide, is joined to your new account.`,
          },
          {
            slug: 'sign-in',
            title: 'How do I sign in?',
            summary: 'Email and password, from the foot of the menu.',
            body: `Press **Sign in** at the foot of the menu, or open [Sign in](/login), and enter your email and password.

Signed out, you can still search and browse. Chatting with the guide needs an account: press Send and a sign-in box opens, where you can sign in or create a free account.`,
          },
          {
            slug: 'forgot-password',
            title: 'I forgot my password',
            summary: 'Get a link by email to choose a new one.',
            body: `1. Open [Forgotten password](/forgot).
2. Enter the email you signed up with.
3. Open the link in the email and choose a new password.

No email? Check your spam folder, and make sure it is the address you signed up with. Signed in, you can also change it from **All settings → Account → Change password**.`,
          },
        ],
      },
      {
        title: 'Your details',
        articles: [
          {
            slug: 'account-settings',
            title: 'Where are my account settings?',
            summary: 'Your name at the foot of the menu opens them.',
            body: `Press your name at the foot of the menu, then **All settings**. On a computer, **Shift+Ctrl+,** opens it too.

The **Account** tab shows your name and email, **Change password**, **Sign out** and **Sign out everywhere**, and **Delete account**.

Some rows say **Soon**: a profile picture, a phone number and downloading your data. They are not working yet.`,
          },
          {
            slug: 'sign-out',
            title: 'How do I sign out, or sign out of every device?',
            summary: 'From the menu, or from All settings.',
            body: `Press your name at the foot of the menu, then **Sign out**.

To sign out of every browser and phone at once, open **All settings → Account** and press **Sign out everywhere**. Use it if you signed in on a computer that is not yours.`,
          },
          {
            slug: 'delete-account',
            title: 'How do I delete my account?',
            summary: 'Your account and everything in it, for good.',
            body: `Open **All settings → Account → Delete account**, or go to [Delete your account](/account/delete), and confirm.

It removes your account, favourites, notes, alerts and chats. It cannot be undone. Enquiries you already sent to an agency stay with that agency.`,
          },
        ],
      },
    ],
  },
  {
    slug: 'finding-homes',
    title: 'Finding homes',
    blurb: 'Search, filters, map, inspections, auctions and sold homes',
    icon: 'search',
    sections: [
      {
        title: 'Searching',
        articles: [
          {
            slug: 'search-views',
            title: 'List, Map, Inspections and Auctions',
            summary: 'Four ways to see the same results.',
            body: `Search results have four views at the top:

- **List**: the homes as cards.
- **Map**: the homes as pins. Click a pin to see the home.
- **Inspections**: homes with an open home coming up, by day.
- **Auctions**: homes going to auction, with the property reserve price (the seller's minimum) where the agent set one.

Rent has every view but Auctions. [Sold homes](/sold) has List and Map.`,
          },
          {
            slug: 'filters',
            title: 'Using filters',
            summary: 'Narrow results by place, price, bedrooms and more.',
            body: `On [Browse](/home), pick Buy, Rent or Sold, then a suburb, and add filters such as price, bedrooms, bathrooms, parking and property type.

You can also write a sentence in the search box, such as "townhouse with 2 bathrooms under 600k". The site reads it into the filters for you. Check them before you search.`,
          },
          {
            slug: 'save-a-search',
            title: 'How do I save a search and get emails?',
            summary: 'New homes for that search, by email.',
            body: `1. Search with the filters you want.
2. Press **Save this search**.
3. Give it a name, pick when it should run, and press **Save search**.

We email you only when something new matches. You need an account. Your saved searches are in [Scheduled tasks](/chat?agent=tasks), where you can stop one. Every email also has a one-click link to stop it.`,
          },
          {
            slug: 'find-an-agent',
            title: 'Finding an agent or agency',
            summary: 'Agent | Agency, inside the workspace.',
            body: `Open [Find an agent or an agency](/agents) and switch between **Agent** and **Agency**. Each listing also shows its agent, with a way to send an enquiry.`,
          },
        ],
      },
      {
        title: 'A home’s page',
        articles: [
          {
            slug: 'listing-page',
            title: 'What is on a home’s page?',
            summary: 'Photos, details, inspections and the tools for that home.',
            body: `A listing's page has its photos, price, features and description, open home and auction times, floorplans and tours when the agent published them, and the agent.

From there you can save it with the heart, add an inspection to your day, send an enquiry, make a private offer, and ask the guide about that home.`,
          },
          {
            slug: 'sold-prices',
            title: 'Where do sold prices come from?',
            summary: 'Sales recorded on this site.',
            body: `Sold prices and suburb figures come from sales recorded on this site, never from the AI. When there are too few sales, the site says so rather than guessing.`,
          },
        ],
      },
    ],
  },
  {
    slug: 'ai-guide',
    title: 'AI guide & agents',
    blurb: 'Asking the guide, the agents, and what each one does',
    icon: 'bot',
    sections: [
      {
        title: 'The guide',
        articles: [
          {
            slug: 'ask-the-guide',
            title: 'How do I ask the AI guide?',
            summary: 'Write what you want in plain words.',
            body: `Open [AI Search](/) and write your question, for example "compare 12 Smith St and 4 Jones Rd" or "what has sold in Berwick lately?". The guide shows each step as it works, and suggests what to ask next under the message box.

New search has every tool. Every chat is kept under **Searches** in the menu, so you can come back to it.`,
          },
          {
            slug: 'guide-numbers',
            title: 'Can I trust the numbers the guide gives?',
            summary: 'Figures come from the site’s records, not the AI.',
            body: `Prices, medians, days on market and counts come from the site's records. The AI only explains them. Repayments, stamp duty and renovation costs are estimates, not financial advice: check with a lender, broker or builder before you decide.`,
          },
        ],
      },
      {
        title: 'Agents',
        articles: [
          {
            slug: 'what-are-agents',
            title: 'What are agents?',
            summary: 'An AI helper for one job, with its own chat.',
            body: `Each agent does one job: Discovery AI finds homes you may like, Suburb AI explains suburbs, Comparison AI puts homes side by side, Due-Diligence AI says what to check, Affordability AI works out repayments, Renovation AI gives a cost range, Inspection AI plans your open homes, Property Monitor watches addresses, and more.

Open [Agents](/account/skills) to chat with one. An agent does only its own job: ask it something else and it shows a button to the right chat.`,
          },
          {
            slug: 'switch-agents',
            title: 'How do I switch an agent on or off?',
            summary: 'From the Agents page or All settings.',
            body: `On [Agents](/account/skills), each agent has a switch. Off, it stops working for you; turn it back on any time. The same switches are in **All settings → Agents**.

Heart an agent to keep it at the top of **My agents** in the menu.`,
          },
          {
            slug: 'personal-property-ai',
            title: 'What does Personal Property AI know about me?',
            summary: 'What you like, learnt from your searches and saves.',
            body: `Personal Property AI learns what you like from your searches and the homes you save, so answers fit you. See or change what it learnt on [Personal Property AI](/account/profile), or in **All settings → Memory**. You can delete it, or switch the agent off.`,
          },
        ],
      },
    ],
  },
  {
    slug: 'property-hub',
    title: 'Property Hub & saved homes',
    blurb: 'Favourites, notes, compare, watching and inspection notes',
    icon: 'heart',
    sections: [
      {
        title: 'Saving homes',
        articles: [
          {
            slug: 'favourites',
            title: 'How do I save a home?',
            summary: 'The heart on any listing.',
            body: `Press the heart on a listing card or a home's page. Saved homes are in [Property Hub](/account/hub), on its Favourites tab, where you can add your own notes to each. You need an account.`,
          },
          {
            slug: 'compare-homes',
            title: 'How do I compare homes?',
            summary: 'Two to four homes side by side.',
            body: `In [Property Hub](/account/hub), choose two to four saved homes and press compare. Or ask Comparison AI in its chat: "compare these two homes".`,
          },
        ],
      },
      {
        title: 'Keeping watch',
        articles: [
          {
            slug: 'watch-an-address',
            title: 'How do I watch an address?',
            summary: 'Hear when it is listed, changes price, goes under offer or sells.',
            body: `Press **Watch this address** on a property's page, or ask the guide "watch 12 Smith St". Watched addresses are on [Watching](/account/watching), where you can stop watching one.`,
          },
          {
            slug: 'inspection-notes',
            title: 'Keeping notes at an open home',
            summary: 'Checklist, notes and photos, kept private.',
            body: `On [Inspection notes](/account/inspections), open a home to tick the checklist, write notes and add photos while you are there. They are private to you, and the Inspection Assistant can summarise them.`,
          },
          {
            slug: 'opportunities',
            title: 'What are Opportunities?',
            summary: 'Price reductions, long campaigns and prices below recent sales.',
            body: `[Opportunities](/opportunities) lists homes whose price has dropped, that have been on the market a long time, or whose asking price is below this site's recent sales nearby.`,
          },
        ],
      },
    ],
  },
  {
    slug: 'tasks-alerts',
    title: 'Scheduled tasks & alerts',
    blurb: 'Reports, saved-search emails and automations',
    icon: 'calendar',
    sections: [
      {
        title: 'Scheduled tasks',
        articles: [
          {
            slug: 'scheduled-tasks',
            title: 'How do scheduled tasks work?',
            summary: 'Ask in a chat; it runs by itself and sends a report.',
            body: `Open [Scheduled tasks](/chat?agent=tasks) and say what you want and when, for example "every Monday at 8am, new 3 bedroom houses in Berwick under 800k". Approve the card and it runs by itself, with a report when it is done.

Tasks, saved-search alerts and automations are one list. Up to 12 can be active at once.`,
          },
          {
            slug: 'change-a-task',
            title: 'How do I change or stop a task?',
            summary: 'Stop it, then ask again with the new time.',
            body: `In [Scheduled tasks](/chat?agent=tasks), open the task and switch it off or delete it. To change its time, delete it and ask again with the new one. Every email a task sends has a one-click link to stop it.`,
          },
          {
            slug: 'automations',
            title: 'What is an automation?',
            summary: 'When something happens to a home you follow, do what you asked.',
            body: `An automation waits for something, such as a watched home dropping its price, then does what you asked, such as emailing you. Set one up in [Scheduled tasks](/chat?agent=tasks) by saying what should happen.`,
          },
        ],
      },
    ],
  },
  {
    slug: 'agents-messages',
    title: 'Contacting agents',
    blurb: 'Enquiries, offers, messages and meetings',
    icon: 'mail',
    sections: [
      {
        title: 'Getting in touch',
        articles: [
          {
            slug: 'send-an-enquiry',
            title: 'How do I contact an agent about a home?',
            summary: 'The enquiry form on the home’s page.',
            body: `On the home's page, fill in the enquiry form and send it. It goes to the listing's agent. Agent AI can draft the message for you: you read it and send it yourself.

Replies are in [Messages](/account/messages).`,
          },
          {
            slug: 'private-offer',
            title: 'How do I make an offer?',
            summary: 'A private offer, sent to the agent.',
            body: `On the home's page, use **Make a private offer**. Only the agency sees it. An offer through the site is not a contract: the agent will be in touch about the next steps.`,
          },
          {
            slug: 'meetings',
            title: 'Where are my meetings?',
            summary: 'Meeting invites from agents, with a Join button.',
            body: `Meeting invites an agent sends you are on [Meetings and notifications](/account/meetings), with a **Join** button when it is time. The bell shows new notifications.`,
          },
        ],
      },
    ],
  },
  {
    slug: 'money-tools',
    title: 'Money & planning',
    blurb: 'Affordability, renovation costs, inspections and due diligence',
    icon: 'chart',
    sections: [
      {
        title: 'Tools',
        articles: [
          {
            slug: 'affordability',
            title: 'How much can I borrow, and what will it cost?',
            summary: 'Repayments, stamp duty and borrowing, with what-ifs.',
            body: `Open [Affordability](/affordability), or ask Affordability AI. Enter the price, your deposit and the loan, and see repayments, stamp duty and what you could borrow. Change a number to see what if. These are estimates, not advice.`,
          },
          {
            slug: 'renovation',
            title: 'What would a renovation cost?',
            summary: 'What is involved, what drives the cost, and your quotes compared.',
            body: `Ask Renovation AI from [Agents](/account/skills), or use **Plan a renovation** on a home's page. It says what the work could involve, what drives the cost, and the trades and permits, with an indicative range where published figures exist, and it compares the quotes you get. Get quotes from a builder before you decide.`,
          },
          {
            slug: 'plan-inspections',
            title: 'How do I plan my open homes?',
            summary: 'A sensible order, added to your calendar.',
            body: `Add inspections to your day from each home's page, or ask Inspection AI "plan my Saturday inspections". It puts them in an order that works and lets you add them to your calendar.`,
          },
          {
            slug: 'due-diligence',
            title: 'What should I check before I buy?',
            summary: 'Due-Diligence AI: checks, records and questions for the agent.',
            body: `Ask Due-Diligence AI about a home. It says what to check, what the records show, and what to ask the agent. Property Development AI gives the zone and land size, and Nearby AI the schools, shops and transport around it. Facts, never advice.`,
          },
        ],
      },
    ],
  },
  {
    slug: 'settings-appearance',
    title: 'Settings & appearance',
    blurb: 'Theme, answer font, notifications and connectors',
    icon: 'edit',
    sections: [
      {
        title: 'Settings',
        articles: [
          {
            slug: 'dark-mode',
            title: 'How do I switch to dark mode?',
            summary: 'Light, dark or follow your device.',
            body: `Press your name at the foot of the menu, then **Appearance**, and pick Light, Dark or System. Signed out, the button at the foot of the menu does the same. It is kept on this device.`,
          },
          {
            slug: 'answer-font',
            title: 'Changing the font the guide answers in',
            summary: 'Serif or sans-serif.',
            body: `Open **All settings → Preferences** and pick **Serif** or **Sans-serif** under Answer font.`,
          },
          {
            slug: 'coming-soon',
            title: 'What does “Soon” mean in settings?',
            summary: 'Drawn, not working yet.',
            body: `A setting marked **Soon** is not working yet: language, text size, personalisation, notification choices, Google Calendar, phone number, profile picture and downloading your data. It will work once it is built.`,
          },
        ],
      },
    ],
  },
  {
    slug: 'privacy',
    title: 'Privacy & policies',
    blurb: 'What we keep, cookies, your data and our terms',
    icon: 'doc',
    sections: [
      {
        title: 'Privacy',
        articles: [
          {
            slug: 'what-we-keep',
            title: 'What do you keep about me?',
            summary: 'Your account, what you save, searches and chats.',
            body: `We keep your account details, what you save and send, your searches and the listings you open, and your chats with the guide so you can return to them. The details are in our [Privacy policy](/privacy-policy).`,
          },
          {
            slug: 'signed-out-cookie',
            title: 'What happens when I am not signed in?',
            summary: 'A random visitor number in a cookie.',
            body: `Signed out, a cookie holds a random visitor number, not your name or email. Your searches, and any chats from before the guide needed an account, are kept against it, so they are there when you come back on the same browser. Sign in on that browser and they join your account. Signing out removes the cookie.`,
          },
          {
            slug: 'terms',
            title: 'Terms of service and privacy policy',
            summary: 'The rules of the site and how we handle your information.',
            body: `Read our [Terms of service](/terms-of-service) and [Privacy policy](/privacy-policy).`,
          },
        ],
      },
    ],
  },
]);

export const buyerArticleHref = (category: string, article: string) => `/help/${category}/${article}`;
export const articleCount = (c: BuyerHelpCategory) => c.sections.reduce((n, s) => n + s.articles.length, 0);

export function findBuyerCategory(slug: string): BuyerHelpCategory | null {
  return BUYER_HELP.find((c) => c.slug === slug) ?? null;
}

export function findBuyerArticle(category: string, slug: string): { category: BuyerHelpCategory; section: BuyerHelpSection; article: BuyerHelpArticle } | null {
  const c = findBuyerCategory(category);
  for (const section of c?.sections ?? []) {
    const article = section.articles.find((a) => a.slug === slug);
    if (article) return { category: c!, section, article };
  }
  return null;
}

export type BuyerHelpHit = { href: string; title: string; summary: string; category: string };

export const allBuyerArticles = (): BuyerHelpHit[] =>
  BUYER_HELP.flatMap((c) => c.sections.flatMap((s) => s.articles.map((a) => ({ href: buyerArticleHref(c.slug, a.slug), title: a.title, summary: a.summary, category: c.title }))));

/** Articles whose words hold every word asked, titles first. Small and in memory: about 40 articles. */
export function searchBuyerHelp(query: string, limit = 8): BuyerHelpHit[] {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return [];
  const text = (h: BuyerHelpHit, body: string) => `${h.title} ${h.summary} ${body}`.toLowerCase();
  const bodies = new Map(BUYER_HELP.flatMap((c) => c.sections.flatMap((s) => s.articles.map((a) => [buyerArticleHref(c.slug, a.slug), a.body] as const))));
  return allBuyerArticles()
    .filter((h) => words.every((w) => text(h, bodies.get(h.href) ?? '').includes(w)))
    .sort((a, b) => Number(words.every((w) => b.title.toLowerCase().includes(w))) - Number(words.every((w) => a.title.toLowerCase().includes(w))))
    .slice(0, limit);
}

/** Every path a help answer or article may link to. */
export function buyerHelpHrefs(): ReadonlySet<string> {
  return new Set([...Object.keys(BUYER_HELP_PAGES), '/help', ...BUYER_HELP.map((c) => `/help/${c.slug}`), ...allBuyerArticles().map((h) => h.href)]);
}

/** The bot's guide: the site's pages, then every article. The same text every time: it is a cached prefix. */
export function buildBuyerHelpGuide(): string {
  const pages = Object.entries(BUYER_HELP_PAGES).map(([href, what]) => `- ${href}: ${what}`);
  const articles = BUYER_HELP.flatMap((c) =>
    c.sections.flatMap((s) => s.articles.map((a) => `### ${a.title} (${buyerArticleHref(c.slug, a.slug)})\nSection: ${c.title} → ${s.title}\n${a.body}`)),
  );
  return `Pages of the site:\n${pages.join('\n')}\n\nHelp articles:\n\n${articles.join('\n\n')}`;
}

/** Where the person is, in the help centre's own words. Null off the help centre. */
export function buyerHelpPageContext(path: string): HelpPageContext | null {
  const clean = path.split(/[?#]/)[0]!.replace(/\/$/, '');
  const [, root, category, article] = clean.split('/');
  if (root !== 'help') return null;
  if (category && article) {
    const hit = findBuyerArticle(category, article);
    return hit ? { pattern: buyerArticleHref(category, article), name: `The help article “${hit.article.title}”`, what: hit.article.summary, tab: null } : null;
  }
  if (category) {
    const c = findBuyerCategory(category);
    return c ? { pattern: `/help/${c.slug}`, name: `The help centre’s ${c.title} collection`, what: c.blurb, tab: null } : null;
  }
  return { pattern: '/help', name: 'The help centre’s front page', what: 'Every help collection, and a search box for articles.', tab: null };
}
