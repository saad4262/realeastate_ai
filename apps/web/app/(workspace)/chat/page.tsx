import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { toClientSlots } from '@repo/ai/chat-request';
import type { ResultsEvent, SalesEvent } from '@repo/ai/chat-events';
import { priceLabel } from '@repo/core/listings/format';
import type { PublicListingSummary } from '@repo/core/listings';
import { describeSavedQuery, savedQueryToPath, savedSearchQuerySchema } from '@repo/core/listings/url';
import { getThread, listThreads, type ChatOwner, type StoredTurn } from '@repo/core/chat';
import { listRunsForUser } from '@repo/core/schedules';
import { agentRuns, latestReport } from '@repo/core/tasks';
import { CONSUMER_SKILL_PAGE, CONSUMER_SKILLS, listConsumerSkillFavourites, listConsumerSkills, type ConsumerSkillView } from '@repo/core/consumer-skills';
import { WebShell } from '../../../components/web-shell';
import { ChatView, type DeliveredRunSeed } from './chat-view';
import type { ChatAgent } from './agent-panel';
import { getWebDb } from '../../../lib/db';
import { currentWebUser } from '../../../lib/session';
import { cookieVisitorId } from '../../../lib/visitor';
import { myAgents, sidebarAccount } from '../../../lib/sidebar';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Ask the guide — Property Platform',
  description:
    'Tell the AI property guide what you need — suburb, budget, or where to look — and search live listings in conversation.',
};

/**
 * The conversational way into the same search.
 */
export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ alert?: string; thread?: string; history?: string; ask?: string; agent?: string; task?: string }>;
}) {
  const params = await searchParams;
  const showHistory = params.history === '1';

  /**
   * The sentence somebody typed on the home page, on its way to the guide.
   *
   * Only ever honoured on a blank chat. Arriving with both `?thread=` and
   * `?ask=` would mean appending a message to a conversation the visitor did
   * not choose to append it to, and `?history=1` is a list rather than a
   * conversation at all. Trimmed and capped to the same 1000 characters
   * `chatRequestSchema` accepts, so a hand-written URL cannot make the
   * client fire a request the server is going to refuse.
   */
  const ask =
    !showHistory && !params.thread ? (params.ask?.trim().slice(0, 1000) || null) : null;

  const [delivered, user] = await Promise.all([
    params.alert && !showHistory ? loadDeliveredRun(params.alert) : Promise.resolve(null),
    currentWebUser(),
  ]);

  /**
   * The thread list and the reopened thread, started together (§ 5).
   *
   * For the account, or signed out for this browser's visitor cookie (ADR 0112);
   * a first visit has no cookie yet and so nothing to list. History does not
   * need the open thread — it is a list.
   */
  const db = getWebDb();
  const visitorId = user ? null : await cookieVisitorId();
  const owner: ChatOwner | null = user ? { userId: user.id } : visitorId ? { visitorId } : null;

  const [[threads, opened], skills, favourites] = await Promise.all([
    owner
      ? Promise.all([
          listThreads(db, owner),
          !showHistory && params.thread ? getThread(db, owner, params.thread) : Promise.resolve(null),
        ])
      : Promise.resolve([[], null] as const),
    // The sidebar's "My agents": the buyer's own switches, one indexed read; signed out, the catalog.
    user ? listConsumerSkills(db, { userId: user.id }) : null,
    user ? listConsumerSkillFavourites(db, { userId: user.id }) : undefined,
  ]);

  // A thread id that is not this person's reads as missing, not as refused.
  if (!showHistory && params.thread && !opened) notFound();

  const restored = opened ? reopenFrom(opened.turns) : { results: null, sales: null, slots: null };

  // A stored chat's own agent, or `/chat?agent=…` from the sidebar's "My agents" or an agent's card for a new one.
  const agentKey = showHistory ? null : opened ? opened.thread.agentKey : params.agent;
  const agent = agentKey ? chatAgent(agentKey, skills) : null;
  // `/chat?task=…` from a task's page, or the task stored on the chat: its newest report, read as this person's own.
  const taskId = showHistory ? null : opened ? opened.thread.scheduleId : params.task;
  const [about, runs] = await Promise.all([
    taskId && user ? latestReport(db, { userId: user.id }, taskId) : null,
    agent && user ? agentRuns(db, { userId: user.id }, agent.key) : [],
  ]);
  if (taskId && !opened && !about) notFound();
  const firstName = sidebarAccount(user)?.firstName ?? null;
  const agents = myAgents(skills, threads, favourites);

  /**
   * The rail's date headings, decided here rather than in the browser.
   *
   * `/chat` is `force-dynamic`, so this costs nothing to compute per
   * request — and doing it on the server is the only way the rail renders
   * the same GROUPS on both sides of hydration. Working it out in the
   * client component would compare `lastMessageAt` to `Date.now()` once
   * during the server render and once during hydration, in two different
   * zones, and a row landing in "Today" on one pass and "Yesterday" on the
   * other is a structural mismatch React cannot reconcile.
   *
   * Pinned to Sydney rather than to the server's own zone. This is an
   * Australian site — the schedules are already stored against AU zones —
   * and an hour's disagreement with a visitor's own midnight is a heading
   * that reads oddly, where a floating server zone is a heading that
   * changes when the deployment region does.
   */
  const now = new Date();

  return (
    // `/chat` is inside the middleware matcher, so this is the verified
    // session rather than a cookie sniff.
    <WebShell bare account={{ signedIn: Boolean(user) }}>
      {/*
        Remount when the open conversation changes.

        ChatView keeps its transcript in useState. A client navigation from
        /chat to /chat?thread=… delivers new props to the same instance, and
        useState ignores them — so a past chat changed the URL and left the
        hero on screen. The key is what makes opening one actually open it.
      */}
      <ChatView
        key={showHistory ? 'history' : (opened?.thread.id ?? (agent ? `agent:${agent.key}` : about ? `task:${about.task.id}` : 'new'))}
        delivered={delivered}
        signedIn={Boolean(user)}
        account={sidebarAccount(user)}
        agents={agents}
        menuAgents={agents}
        greeting={about ? `What would you like to know about “${about.task.name}”?` : greeting(firstName)}
        agent={agent}
        agentRuns={runs.map((r) => ({
          href: `/account/tasks/${r.taskId}?run=${r.id}`,
          name: r.taskName,
          detail: `${r.at.toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: r.timezone })}: ${r.skipped ? 'skipped, it was off' : r.found ? `${r.found} ${r.found === 1 ? 'result' : 'results'}` : 'nothing this time'}`,
        }))}
        task={about && { id: about.task.id, name: about.task.name }}
        historyOpen={showHistory}
        activeTitle={opened?.thread.title ?? null}
        initialThreadId={opened?.thread.id ?? null}
        initialSlots={restored.slots}
        initialResults={restored.results}
        initialSales={restored.sales}
        initialTurns={
          opened?.turns.map((turn) => ({
            role: turn.role,
            text: turn.text,
            ...(turn.searches ? { searches: turn.searches as never } : {}),
            ...(turn.resultsFrame ? { results: turn.resultsFrame as never } : {}),
            ...(isSalesFrame(turn.salesFrame) ? { sales: turn.salesFrame } : {}),
            ...(turn.deepLink ? { stateLink: turn.deepLink } : {}),
          })) ?? []
        }
        initialAsk={ask}
        threads={threads.map((thread) => ({
          id: thread.id,
          title: thread.title,
          agentKey: thread.agentKey,
          lastMessageAt: thread.lastMessageAt.toISOString(),
          group: groupFor(thread.lastMessageAt, now),
        }))}
      />
    </WebShell>
  );
}

/**
 * A new chat's opening line, one of a few as ChatGPT and Gemini vary theirs, with the first name when there is one.
 * Chosen here, on the server, so the hydrated page shows the same line.
 */
const GREETINGS: readonly ((name: string) => string)[] = [
  (n) => `Ready to search your dream property${n}?`,
  (n) => `Where are we looking today${n}?`,
  (n) => `What can I find for you${n}?`,
  (n) => `Let's find your next home${n}.`,
];

function greeting(firstName: string | null): string {
  const pick = GREETINGS[Math.floor(Math.random() * GREETINGS.length)]!;
  return pick(firstName ? `, ${firstName}` : '');
}

/** An agent from the URL, with this person's switch when signed in; null for a key that is not one, or not built yet. */
function chatAgent(key: string, skills: ConsumerSkillView[] | null): ChatAgent | null {
  const own = skills?.find((s) => s.key === key) ?? null;
  const skill = own ?? CONSUMER_SKILLS.find((s) => s.key === key);
  if (!skill || skill.status === 'planned') return null;
  return {
    key: skill.key,
    name: skill.name,
    description: skill.description,
    group: skill.group,
    kind: skill.kind,
    // Signed out: what needs no account and answers is on by default (ADR 0080); the guide still decides per turn.
    on: own ? own.on : !skill.account && skill.kind === 'answers',
    chosen: own ? own.chosen : null,
    page: CONSUMER_SKILL_PAGE[skill.key] ?? null,
    account: skill.account,
  };
}

/** Calendar days between two instants, as Sydney counts them. */
const SYDNEY_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Australia/Sydney',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function daysApart(earlier: Date, later: Date): number {
  // `en-CA` renders as YYYY-MM-DD, which Date.parse reads as midnight UTC —
  // so subtracting two of them measures whole days in the named zone rather
  // than 24-hour blocks straddling whatever local midnight is.
  const a = Date.parse(SYDNEY_DAY.format(earlier));
  const b = Date.parse(SYDNEY_DAY.format(later));
  return Math.round((b - a) / 86_400_000);
}

/**
 * Which heading a conversation sits under in the rail.
 *
 * By day and not by elapsed hours, because "yesterday" is a thing people
 * say about a calendar and not about the last 48 hours — a chat at 11pm is
 * yesterday's chat at 1am, and calling it "today" for another hour is the
 * kind of correctness nobody asked for.
 */
function groupFor(when: Date, now: Date): string {
  const days = daysApart(when, now);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days <= 7) return 'Previous 7 days';
  if (days <= 30) return 'Previous 30 days';
  return 'Older';
}

/**
 * The last search a reopened thread ran, for the sidebar and the next turn.
 *
 * `resultsFrame` is display data the live stream already sent to the browser.
 * Slots are the client-safe brief only — `toClientSlots` drops the radius
 * centre, which must not be echoed back on the next message.
 */
function reopenFrom(turns: StoredTurn[]): {
  results: ResultsEvent | null;
  sales: SalesEvent | null;
  slots: ReturnType<typeof toClientSlots> | null;
} {
  // The last sales frame, found independently: a thread that asked what sold
  // and never searched live still has a panel to redraw.
  let sales: SalesEvent | null = null;
  for (let i = turns.length - 1; i >= 0 && !sales; i--) {
    const frame = turns[i]?.salesFrame;
    if (isSalesFrame(frame)) sales = frame;
  }

  for (let i = turns.length - 1; i >= 0; i--) {
    const frame = turns[i]?.resultsFrame;
    if (!frame || typeof frame !== 'object') continue;
    const event = frame as ResultsEvent;
    if (event.type !== 'results' || !event.query || !Array.isArray(event.listings)) continue;
    const slots = toClientSlots(event.query);
    return { results: event, sales, slots: Object.keys(slots).length > 0 ? slots : null };
  }
  return { results: null, sales, slots: null };
}

/** A stored `sales` frame, checked the way `reopenFrom` checks a results one. */
function isSalesFrame(frame: unknown): frame is SalesEvent {
  if (!frame || typeof frame !== 'object') return false;
  const event = frame as SalesEvent;
  return event.type === 'sales' && Array.isArray(event.sales) && typeof event.searchPath === 'string';
}

/**
 * A scheduled run, if this visitor owns it.
 *
 * `/chat` is inside the middleware matcher, so there is a verified session
 * here — unlike `/search`. Ownership is decided by `can()` inside
 * `listRunsForUser`, and an id belonging to somebody else simply is not in
 * the list, so it 404s rather than rendering an empty card. A card that says
 * "nothing here" for another person's run still confirms the run exists.
 */
async function loadDeliveredRun(runId: string): Promise<DeliveredRunSeed | null> {
  const user = await currentWebUser();
  if (!user) return null;

  const runs = await listRunsForUser(getWebDb(), { userId: user.id }, { limit: 50 });
  const run = runs.find((r) => r.id === runId);
  if (!run) notFound();

  const query = savedSearchQuerySchema.safeParse(run.query);
  if (!query.success) notFound();

  const listings = (run.listings ?? []) as unknown as PublicListingSummary[];

  return {
    ranAtIso: new Date(run.createdAt).toISOString(),
    scheduleName: describeSavedQuery(query.data),
    description: describeSavedQuery(query.data),
    matched: run.matched ?? 0,
    newCount: run.newCount ?? 0,
    summary: run.summary,
    summarySource: run.summarySource,
    searchPath: savedQueryToPath(query.data),
    // Formatted on the server: priceLabel lives beside the database types and
    // the client may not import the listings barrel (it pulls postgres.js).
    listings: listings.slice(0, 4).map((listing) => ({
      id: listing.id,
      price: priceLabel(listing),
      address: `${listing.address}, ${listing.suburb}`,
    })),
    prompt: describeSavedQuery(query.data),
  };
}
