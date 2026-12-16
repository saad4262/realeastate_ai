import { NextResponse, type NextRequest } from 'next/server';
import {
  chatRequestSchema,
  runPropertyChat,
  trackAiRunQuietly,
  type ChatEvent,
  type ChatTurnResult,
  type ToolContext,
} from '@repo/ai/chat';
import { appendTurn, threadOrigin, type ChatOwner } from '@repo/core/chat';
import { loadProfile, profileLine } from '@repo/core/profile';
import { latestReport } from '@repo/core/tasks';
import { ownRecords } from '@repo/core/own-records';
import { buildPlan, planToolResult } from '@repo/core/inspections';
import { discoverToolResult, forYou, similarHomes, SIGNED_OUT_DISCOVERY } from '@repo/core/discovery';
import { findOpportunities, opportunityToolResult } from '@repo/core/buyer-opportunities';
import { AgentMessageError, draftAgentMessage } from '@repo/core/agent-messages';
import { agentMessageWriterFromEnv } from '@repo/ai/acting';
import { floorplanToolResult, listingExtras } from '@repo/core/media';
import { landAndZoningToolResult } from '@repo/core/development';
import { lookPageHref, lookToolResult } from '@repo/core/visual-search';
import { consumerSkillBlocks, consumerSkillOffMessage, isConsumerSkillKey, type ConsumerSkillBlock, type ConsumerSkillKey } from '@repo/core/consumer-skills';
import {
  listSchedules,
  requireDraftSecret,
  updateSchedule,
} from '@repo/core/schedules';
import { aiBudgetAllows } from '@repo/core/ai-budget';
import { nearbyPlacesFinder } from '@repo/core/geo';
import { publicListingAddresses } from '@repo/core/listings';
import { GUIDE_FREE_QUESTIONS, takeGuideQuestion } from '@repo/core/activity';
import { getWebDb } from '../../../lib/db';
import { requestVisitor, visitorCookie, type RequestVisitor } from '../../../lib/visitor';
import { ensureConsumerAccount } from '../../../lib/account';
import { currentWebUser } from '../../../lib/session';
import {
  cachedFilterOptions,
  cachedDueDiligence,
  cachedResearchData,
  cachedLandAndZoning,
  cachedLook,
  cachedListing,
  cachedLiveListingId,
  cachedNearbyMarket,
  cachedOffMarketProperty,
  cachedRecentSales,
  cachedPlace,
  cachedSearch,
} from '../../../lib/cached';
import { suburbPath } from '../../../lib/suburb-slug';

/** postgres.js opens raw sockets, so this cannot run on the edge runtime. */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** A three-round turn can outlast a platform's default 10s function timeout. */
export const maxDuration = 60;

/**
 * The property chat.
 *
 * Everything about the conversation — the prompt, the tools, the loop — lives
 * in @repo/ai (non-negotiable #3). This handler rate-limits, validates, wires
 * the cached readers in, and serialises whatever the pipeline yields. That is
 * plumbing, not business logic (#10).
 */

/**
 * Requests per IP per minute.
 *
 * Far tighter than the places endpoint, because this one is in front of a
 * metered model rather than a cached geocoder. Read the comment there and then
 * read this one: an in-process counter is a ceiling on ACCIDENTAL cost. It is
 * not a security control — a determined caller rotates IPs, and behind several
 * instances the real ceiling is this times the instance count. The backstop
 * that actually matters is a spend cap set in the Anthropic console.
 */
const LIMIT = 10;
const WINDOW_MS = 60_000;

type Bucket = { count: number; resetAt: number };

const BUCKETS = Symbol.for('@repo/web.chat-rate-limit');
const DAILY = Symbol.for('@repo/web.chat-daily-cap');

function buckets(): Map<string, Bucket> {
  const g = globalThis as unknown as Record<symbol, Map<string, Bucket> | undefined>;
  return (g[BUCKETS] ??= new Map());
}

function overLimit(request: NextRequest): boolean {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown';

  const now = Date.now();
  const map = buckets();
  const current = map.get(ip);

  if (!current || current.resetAt < now) {
    map.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    if (map.size > 5000) {
      for (const [key, bucket] of map) if (bucket.resetAt < now) map.delete(key);
    }
    return false;
  }

  current.count += 1;
  return current.count > LIMIT;
}

/**
 * Turns this process will serve today.
 *
 * The per-IP limit stops one visitor; this stops all of them. It is the only
 * thing between a quiet afternoon and a bill, short of the console cap.
 */
function overDailyCap(): boolean {
  const cap = Number(process.env.AI_CHAT_DAILY_TURN_CAP ?? 2000);
  const g = globalThis as unknown as Record<symbol, Bucket | undefined>;
  const now = Date.now();
  const current = g[DAILY];

  if (!current || current.resetAt < now) {
    g[DAILY] = { count: 1, resetAt: now + 86_400_000 };
    return false;
  }

  current.count += 1;
  return current.count > cap;
}

function frame(event: ChatEvent): string {
  return `${JSON.stringify(event)}\n`;
}

function errorResponse(event: ChatEvent, status: number): NextResponse {
  return NextResponse.json(event, { status });
}

/**
 * The readers the tools use.
 *
 * All four go through apps/web/lib/cached.ts. The pipeline takes them as
 * functions precisely so @repo/ai never imports unstable_cache — that is a
 * Next API, and the package should not know which framework called it.
 */
/**
 * The scheduling half of the tool context, or WHY it cannot run.
 *
 * The two reasons are reported separately on purpose. This used to return
 * `undefined` for both, and an anonymous visitor asking to be emailed
 * daily was told "scheduling isn't available at the moment" — which is
 * false, unactionable, and reads as a broken feature when the fix is to
 * sign in. Seen in a real conversation.
 */
function schedulingContext(userId: string | null): ToolContext['scheduling'] {
  if (!userId) return { state: 'signed_out' };

  let draftSecret: string;
  try {
    draftSecret = requireDraftSecret();
  } catch {
    // ALERT_UNSUBSCRIBE_SECRET is unset. Nobody in the conversation can
    // fix that, so the model must not send the visitor off to try.
    return { state: 'unconfigured' };
  }

  const db = getWebDb();
  const actor = { userId };

  return {
    state: 'ready',
    draftSecret,
    listSchedules: async () =>
      (await listSchedules(db, actor)).map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description,
        status: s.status,
      })),
    /**
     * Pause, never delete, and `can()` decides inside `updateSchedule`.
     *
     * The id reaching here came from `listSchedules` for this same actor,
     * so it is already theirs — but the check is not skipped on that
     * basis. A model choosing which id to act on is exactly the situation
     * where the authorisation should not be inferred from context.
     */
    pauseSchedule: async (id: string) => {
      try {
        await updateSchedule(db, actor, id, { status: 'paused' });
        return true;
      } catch {
        return false;
      }
    },
  };
}

function toolContext(userId: string | null, skillBlocks: ReadonlyMap<ConsumerSkillKey, ConsumerSkillBlock>, words: { all: string; latest: string }): ToolContext {
  const db = getWebDb();
  const proposalSecret = (() => {
    try {
      return requireDraftSecret();
    } catch {
      return null;
    }
  })();
  return {
    // ADR 0080, C8 decision 12: signs a task's or an automation's card; nothing is saved until Accept.
    proposalSecret,
    // ADR 0080, C9 decision 3: a public listing's floorplan rooms by name, and its video and tour; never a size.
    floorplan: async (listingId) => {
      if (!(await cachedListing(listingId))) return null;
      return floorplanToolResult(listingId, await listingExtras(db, listingId));
    },
    /**
     * ADR 0080, C9 decisions 4–7: a PUBLIC address's zone — a live listing, or an address once advertised and now off
     * the market (the /property page's own gate); one re-listed since is read as its live listing.
     */
    // ADR 0080, C9 decisions 9–11: homes whose photos look like the visitor's words or a public photo, within their filters.
    visualSearch: async (ask) => lookToolResult(await cachedLook(ask), lookPageHref(ask)),
    development: async (ref) => {
      const listingId = 'listingId' in ref ? ref.listingId : await cachedLiveListingId(ref.propertyId);
      const found = listingId ? await cachedListing(listingId) : null;
      const off = found || 'listingId' in ref ? null : await cachedOffMarketProperty(ref.propertyId);
      const subject = found ? { propertyId: found.propertyId, address: found.address, page: `/listing/${found.id}#land` } : off ? { propertyId: off.id, address: off.address, page: `/property/${off.id}#land` } : null;
      if (!subject) return null;
      const panel = await cachedLandAndZoning(subject.propertyId, found?.id ?? null);
      if (!panel) throw new Error('database unavailable');
      return landAndZoningToolResult(subject.address, subject.page, panel);
    },
    /**
     * ADR 0080, C8 decisions 1–2: a draft from THIS visitor's own words in this conversation (the request's, never the
     * model's) and the listing's facts — a card they edit and send; core decides whether they may.
     */
    draftMessage: async (listingId) => {
      if (!userId) return { error: 'Sign in to send a message to the agent.' };
      if (!proposalSecret) return { error: 'Messages cannot be drafted on this site just now.' };
      try {
        return await draftAgentMessage(db, { userId }, { listingId, buyerWords: words.all, latest: words.latest }, { writer: agentMessageWriterFromEnv(db), secret: proposalSecret });
      } catch (err) {
        if (err instanceof AgentMessageError) return { error: err.message };
        throw err;
      }
    },
    // ADR 0122: the session decides whose; core writes the lines, and never what an inspection note says.
    own: async (ask) => (userId ? ownRecords(db, { userId }, ask) : null),
    addressOf: async (ref) => ('listingId' in ref ? ((await cachedListing(ref.listingId))?.address ?? null) : ((await cachedOffMarketProperty(ref.propertyId))?.address ?? null)),
    db,
    // ADR 0109: one finder per request, so its cap on Google requests is per turn.
    nearbyPlaces: nearbyPlacesFinder(),
    scheduling: schedulingContext(userId),
    skillBlocks,
    places: new Map(),
    resolvePlace: (query) => cachedPlace(query),
    search: async (query) => {
      const { rows, down } = await cachedSearch(query);
      /**
       * A database that is down must not read as "nothing matched".
       *
       * cachedSearch degrades to an empty list so a page still renders, which
       * is right for a page. Here it would have the guide tell a visitor there
       * are no homes in their suburb, confidently and wrongly. Throwing lets
       * dispatchTool say the database could not be reached.
       */
      if (down) throw new Error('database unavailable');
      return rows;
    },
    getListing: (id) => cachedListing(id),
    /**
     * Due-Diligence AI (ADR 0080, C2): a PUBLIC listing only — `cachedListing` is the public read — and its
     * records from the same cache the listing page uses. A database blip throws, so the guide says the database
     * could not be reached instead of "no history".
     */
    // ADR 0080, C5: research records — public data only, the core reader decides.
    research: async (ask) => {
      const data = await cachedResearchData(ask);
      // Suburb AI's page under the answer: the app builds the path; the model never writes a link.
      return data && ask.kind === 'suburb' ? { ...data, link: { href: suburbPath(ask.state, ask.suburb), label: `Open the ${data.subject} profile` } } : data;
    },
    // ADR 0080, C6: the day plan — public listings' open times, read fresh (a moved time must show); never a note.
    inspections: async (ask) => {
      const plan = await buildPlan(db, ask);
      return plan ? planToolResult(plan) : null;
    },
    /**
     * ADR 0080, C7: suggestions from a public listing, or from THIS visitor's profile — the session decides whose,
     * never the model — and the Personal Property AI switch inside `forYou` decides whether there is one.
     */
    discover: async (ask) => {
      if ('listingId' in ask) return discoverToolResult(await similarHomes(db, ask.listingId));
      if (!userId) return SIGNED_OUT_DISCOVERY;
      return discoverToolResult(await forYou(db, { userId }));
    },
    // ADR 0080, C7: signals for public homes for sale, read fresh — a price change must show the day it happens.
    opportunities: async (ask) => opportunityToolResult(await findOpportunities(db, ask), ask),
    dueDiligence: async (id) => {
      const found = await cachedListing(id);
      if (!found) return null;
      const facts = await cachedDueDiligence(found.propertyId, found.id);
      if (!facts) throw new Error('database unavailable');
      return { address: found.address, state: found.state, facts };
    },
    nearbyMarket: (query) => cachedNearbyMarket(query),
    recentSales: (query) => cachedRecentSales(query),
  };
}

/**
 * Save the exchange, if there is somebody to save it for.
 *
 * Both turns in one transaction: half an exchange in the record — a
 * question with no answer — is worse than none, because reopening the
 * thread would replay it to the model as though the guide had said nothing.
 *
 * Failure is swallowed on purpose. A visitor who asked about a house has
 * already had their answer streamed to them; losing the transcript is a
 * smaller harm than a 500 after a successful turn, and the same trade
 * `trackAiRunQuietly` makes one line above.
 */
async function persistTurn(input: {
  userId: string | null;
  /** Signed out: the visitor's cookie id (ADR 0112), whose row `takeGuideQuestion` already made. */
  visitorId: string | null;
  threadId: string | null;
  agentKey: ConsumerSkillKey | null;
  /** The task it is about, already read as this person's. */
  scheduleId: string | null;
  userMessage: string;
  answer: string;
  citations: { query: unknown; matched: number; shown: number }[];
  resultsFrame: unknown;
  salesFrame: unknown;
  deepLink: string | null;
  pageLinks: { href: string; label: string }[];
}): Promise<string | null> {
  const owner: ChatOwner | null = input.userId ? { userId: input.userId } : input.visitorId ? { visitorId: input.visitorId } : null;
  if (!owner) return null;
  if (!input.threadId && !input.answer.trim()) return null;

  try {
    /**
     * The `public.user` row has to exist before anything can reference it.
     *
     * Normally the sign-in action created it. This is the belt: a session
     * minted before that existed, or a row removed underneath us, would
     * otherwise fail the foreign key and lose the transcript silently —
     * which is exactly how this was found.
     */
    if (input.userId) await ensureConsumerAccount();

    const db = getWebDb();

    return await db.transaction(async (tx) => {
      const { threadId } = await appendTurn(tx, owner, {
        threadId: input.threadId,
        role: 'user',
        text: input.userMessage,
        agentKey: input.agentKey,
        scheduleId: input.scheduleId,
      });

      await appendTurn(tx, owner, {
        threadId,
        role: 'assistant',
        text: input.answer,
        searches: input.citations.length > 0 ? input.citations : null,
        resultsFrame: input.resultsFrame,
        salesFrame: input.salesFrame,
        deepLink: input.deepLink,
        pageLinks: input.pageLinks.length ? input.pageLinks : null,
      });

      return threadId;
    });
  } catch (err) {
    console.error('[chat] failed to save the conversation', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function POST(request: NextRequest) {
  // Before validation, so a flood of malformed bodies is cheap too.
  if (overLimit(request)) {
    return errorResponse(
      { type: 'error', code: 'rate_limited', message: 'Too many messages. Wait a moment.' },
      429,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(
      { type: 'error', code: 'bad_request', message: 'Could not read that message.' },
      400,
    );
  }

  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      { type: 'error', code: 'bad_request', message: 'That message could not be understood.' },
      400,
    );
  }

  /**
   * The key and the cap come AFTER validation, cheaply.
   *
   * Validation is pure CPU on a body of at most a thousand characters, and
   * doing it first means a malformed request is told it was malformed rather
   * than being told the service is down — which was the wrong answer, and the
   * one that would have sent someone looking at the deployment.
   */
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    return errorResponse(
      {
        type: 'error',
        code: 'unconfigured',
        message: 'The property guide is not available right now. Try the search page instead.',
      },
      503,
    );
  }

  if (overDailyCap()) {
    return errorResponse(
      {
        type: 'error',
        code: 'daily_cap',
        message: 'The property guide is resting for today. Try the search page instead.',
      },
      503,
    );
  }

  /**
   * The platform's AI budget (AI_DAILY_BUDGET_USD over ai_run, packages/core ai-budget). The cap above
   * is per instance and resets on a cold start; this one is shared by every instance and every
   * feature, so the guide stops when the console's AI has, and the other way round. Refused, too,
   * when the spend cannot be read.
   */
  if (!(await aiBudgetAllows(getWebDb()))) {
    return errorResponse(
      {
        type: 'error',
        code: 'daily_cap',
        message: 'The property guide is resting for today. Try the search page instead.',
      },
      503,
    );
  }

  /**
   * Read once, here, and passed down.
   *
   * The scheduling tools and the transcript writer both need it, and
   * `currentWebUser` is a header read with no I/O — but calling it twice
   * would make it look like two different questions were being asked.
   */
  const sessionUser = await currentWebUser();
  const sessionUserId = sessionUser?.id ?? null;

  let catalogue: { suburbs: string[]; propertyTypes: string[] };
  let tools: ToolContext;
  try {
    catalogue = await cachedFilterOptions();
    // The buyer's consumer-skill switches (ADR 0080): one read when signed in, none when not.
    const said = [...parsed.data.turns.filter((t) => t.role === 'user').map((t) => t.text), parsed.data.message];
    tools = toolContext(sessionUserId, await consumerSkillBlocks(getWebDb(), sessionUserId ? { userId: sessionUserId } : null), { all: said.join('\n'), latest: parsed.data.message });
  } catch {
    return errorResponse(
      {
        type: 'error',
        code: 'upstream',
        message: 'The property database could not be reached. Please try again shortly.',
      },
      503,
    );
  }

  /**
   * Buyer AI is the guide itself: switched off or paused, the turn ends here, before a model is paid for.
   * Not `needs_account` — the guide works signed out.
   */
  const guideBlock = tools.skillBlocks.get('buyer_assistant');
  if (guideBlock === 'switched_off' || guideBlock === 'paused') {
    return errorResponse({ type: 'error', code: 'skill_off', message: consumerSkillOffMessage('buyer_assistant', guideBlock) }, 403);
  }

  const db = tools.db;

  // ADR 0111: signed out, the guide answers GUIDE_FREE_QUESTIONS times, then asks them to sign up — before a model is paid for.
  let visitor: RequestVisitor | null = null;
  if (!sessionUserId) {
    visitor = requestVisitor(request);
    const taken = await takeGuideQuestion(db, visitor).catch(() => null);
    if (!taken) {
      return errorResponse({ type: 'error', code: 'upstream', message: 'The property database could not be reached. Please try again shortly.' }, 503);
    }
    if (!taken.allowed) {
      return errorResponse(
        { type: 'error', code: 'sign_up_required', message: `You have used your ${GUIDE_FREE_QUESTIONS} free questions. Create a free account, or sign in, to keep asking.` },
        403,
      );
    }
  }
  const setCookie = visitorCookie(visitor);

  /**
   * The thread to append to, as a header rather than a body field.
   *
   * `chatRequestSchema` is `.strict()` and describes what the MODEL is
   * given; a thread id is app plumbing and has no business in it. Widening
   * that schema for storage would blur the one boundary it exists to hold.
   * An id the session does not own is refused in appendTurn.
   */
  const threadId = request.headers.get('x-chat-thread')?.trim() || null;

  // ADR 0120, 0121: the agent this chat is with and the task it is about. The browser names them once, on the first message; after that the stored thread says.
  const asked = request.headers.get('x-chat-agent');
  const owner: ChatOwner | null = sessionUserId ? { userId: sessionUserId } : visitor?.id ? { visitorId: visitor.id } : null;
  const origin = threadId && owner ? await threadOrigin(db, owner, threadId).catch(() => null) : null;
  const agentKey = threadId ? (origin?.agentKey ?? null) : isConsumerSkillKey(asked) && asked !== 'buyer_assistant' ? asked : null;
  // Read through the owner check, and its rows from the database: the browser can only name the task. A failed read costs the block, never the turn.
  const taskId = threadId ? origin?.scheduleId : request.headers.get('x-chat-task');
  const about = taskId && sessionUserId ? await latestReport(db, { userId: sessionUserId }, taskId).catch(() => null) : null;

  /**
   * Personal Property AI (ADR 0080, C4): only for a signed-in visitor who switched it on — the skill block says.
   * A failed read costs the line, never the turn.
   */
  const profile =
    sessionUserId && !tools.skillBlocks.has('personal_profile')
      ? await loadProfile(db, { userId: sessionUserId })
          .then((p) => (p.on ? profileLine(p.facts) : null))
          .catch(() => null)
      : null;

  // ADR 0109: the homes in the visitor's panel, by id; addresses from public listings only. A failed read costs the block, never the turn.
  const onScreen = parsed.data.onScreen?.length ? await publicListingAddresses(db, parsed.data.onScreen).catch(() => []) : [];

  const turn = runPropertyChat({
    apiKey,
    profile,
    onScreen,
    report: about && { name: about.task.name, ranAt: about.run.scheduledFor.toLocaleString('en-AU', { dateStyle: 'full', timeStyle: 'short', timeZone: about.task.timezone }), sections: about.run.report.sections },
    request: parsed.data,
    catalogue,
    tools: { ...tools, agent: agentKey, said: [...parsed.data.turns.filter((t) => t.role === 'user').map((t) => t.text), parsed.data.message] },
    signal: request.signal,
    track: (row) =>
      trackAiRunQuietly(db, {
        feature: row.feature ?? 'property-chat',
        model: row.model,
        usage: row.usage,
        latencyMs: row.latencyMs,
        entityId: row.entityId,
        promptVersion: row.promptVersion,
        ...(sessionUserId ? { userId: sessionUserId } : {}),
      }),
  });

  /**
   * One buffered object for callers that cannot stream.
   *
   * pnpm smoke uses this, which is what keeps the NDJSON parser from being
   * written twice — once for the browser and once for a test runner that would
   * then be testing its own copy rather than the one that ships.
   */
  if (request.headers.get('accept')?.includes('application/json')) {
    const collected: ChatTurnResult = {
      id: '',
      text: '',
      results: [],
      sales: [],
      tools: [],
      state: null,
      suggestions: [],
      error: null,
      stopReason: null,
      rounds: 0,
    };

    for await (const event of turn) {
      switch (event.type) {
        case 'turn':
          collected.id = event.id;
          break;
        case 'text':
          collected.text += event.delta;
          break;
        case 'results':
          collected.results.push(event);
          break;
        case 'sales':
          collected.sales.push(event);
          break;
        case 'tool':
          // Name and label only. The tool's RESULT is never collected — it is
          // the model's working, not the visitor's answer, and some of it
          // (coordinates, ids) is deliberately kept out of reach.
          if (event.status === 'done') collected.tools.push({ name: event.name, label: event.label });
          break;
        case 'state':
          collected.state = event;
          break;
        case 'suggestions':
          collected.suggestions = event.items;
          break;
        case 'error':
          collected.error = event;
          break;
        case 'done':
          collected.stopReason = event.stopReason;
          collected.rounds = event.rounds;
          break;
      }
    }

    return NextResponse.json(collected, { headers: { 'cache-control': 'no-store', ...(setCookie ? { 'set-cookie': setCookie } : {}) } });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      /**
       * Collected as the stream goes out, and written once at the end.
       *
       * For an account, or signed out for the browser's visitor cookie
       * (ADR 0112) — see persistTurn.
       */
      let answer = '';
      const citations: { query: unknown; matched: number; shown: number }[] = [];
      let lastResults: unknown = null;
      // Saved too, or reopening the thread loses the sold cards, their map and
      // the "View all sold" link that the answer above them points at.
      let lastSales: unknown = null;
      let lastLink: string | null = null;
      // The buttons under the answer: an agent's hand-over, a suburb's page.
      const pageLinks: { href: string; label: string }[] = [];

      try {
        for await (const event of turn) {
          controller.enqueue(encoder.encode(frame(event)));

          if (event.type === 'text') answer += event.delta;
          else if (event.type === 'results') {
            citations.push({
              query: event.query,
              matched: event.matched,
              shown: event.listings.length,
            });
            lastResults = event;
            lastLink = event.deepLink;
          } else if (event.type === 'sales') {
            lastSales = event;
          } else if (event.type === 'page_link') {
            if (!pageLinks.some((l) => l.href === event.href)) pageLinks.push({ href: event.href, label: event.label });
          } else if (event.type === 'state' && event.deepLink) {
            lastLink = event.deepLink;
          }
        }

        const savedId = await persistTurn({
          userId: sessionUserId,
          visitorId: visitor?.id ?? null,
          threadId,
          agentKey,
          scheduleId: about?.task.id ?? null,
          userMessage: parsed.data.message,
          answer,
          citations,
          resultsFrame: lastResults,
          salesFrame: lastSales,
          deepLink: lastLink,
          pageLinks,
        });

        // After `done`, so a client that stops reading early loses only the
        // id and never a word of the answer.
        if (savedId) {
          controller.enqueue(encoder.encode(frame({ type: 'saved', threadId: savedId })));
        }
      } catch (err) {
        console.error('[chat] stream failed', err instanceof Error ? err.message : err);
        try {
          controller.enqueue(
            encoder.encode(
              frame({
                type: 'error',
                code: 'upstream',
                message: 'The answer stopped unexpectedly. Please try again.',
              }),
            ),
          );
        } catch {
          // The client is already gone; there is nobody to tell.
        }
      } finally {
        controller.close();
      }
    },
    cancel() {
      // The visitor closed the tab. request.signal is what the pipeline reads;
      // returning ends the iteration and its finally block still runs.
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      // no-transform and x-accel-buffering are the two that stop a proxy
      // buffering the whole body and handing the browser a fake stream.
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
      ...(setCookie ? { 'set-cookie': setCookie } : {}),
    },
  });
}
