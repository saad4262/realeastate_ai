import type { Db } from '@repo/db';
import type { ConsumerSkillBlock, ConsumerSkillKey } from '@repo/core/consumer-skills/catalog';
import type { ResearchAsk } from '@repo/core/research';
import type { PlanAsk, PlanToolResult } from '@repo/core/inspections';
import type { DiscoverToolResult } from '@repo/core/discovery';
import type { MessageDraft } from '@repo/core/agent-messages';
import type { OpportunityAsk, OpportunityToolResult } from '@repo/core/buyer-opportunities';
import type { ResolvedPlace } from '@repo/core/geo/schema';
import type { NearbyPlacesFinder } from '@repo/core/geo';
import type {
  NearbyMarket,
  NearbyMarketQuery,
  PublicListing,
  PublicListingSummary,
  PublicSearchQuery,
  RecentSalesPage,
  RecentSalesQuery,
} from '@repo/core/listings';
import type { ResultsEvent, SalesEvent } from '../schemas/chat-events';

/**
 * What a tool needs to do its job.
 *
 * `resolvePlace` and `search` are injected rather than imported. apps/web wraps
 * both in unstable_cache, and unstable_cache is a Next API — importing it into
 * @repo/ai would make this package depend on the framework it happens to be
 * called from today. The pipeline takes the functions; the app decides whether
 * they are cached.
 */
export type ToolContext = {
  db: Db;
  resolvePlace: (query: string) => Promise<ResolvedPlace | null>;
  search: (query: PublicSearchQuery) => Promise<PublicListingSummary[]>;
  getListing: (id: string) => Promise<PublicListing | null>;
  /**
   * "Cheapest near here", ranked by Postgres.
   *
   * Injected like the other two rather than run off `db` directly, for the
   * reason at the top of this file: apps/web wraps every read in
   * unstable_cache, and which reads are cached is the app's decision, not this
   * package's. It was a direct `ctx.db` call for one commit and that was the
   * only read on this route that went to the database region every time.
   */
  nearbyMarket: (query: NearbyMarketQuery) => Promise<NearbyMarket>;
  /**
   * What has recently sold in an area.
   *
   * A separate read from `search`, not a flag on it. `search` answers what a
   * visitor can buy today and is the one place `PUBLIC_STATUS` is applied;
   * this answers what the market did, from listings that were public while
   * they ran. Injected for the same reason as the others — the app decides
   * what is cached.
   */
  recentSales: (query: RecentSalesQuery) => Promise<RecentSalesPage>;
  /**
   * Places resolved during this turn, keyed by lowercased suburb.
   *
   * The model calls resolve_location and then search_listings with a suburb
   * name. The coordinates never travel through the model — they are looked up
   * here instead, which is why the search tool's schema has no lat/lng field
   * for a forged one to arrive in.
   */
  places: Map<string, ResolvedPlace>;
  /**
   * The query the last `search_listings` actually ran, this turn.
   *
   * Written by the search tool and read by `draft_schedule`, so a schedule
   * freezes the search that returned rows rather than a search the model
   * described afterwards. The model never supplies it and has no field to
   * supply it in — same reasoning as `places` above, where coordinates are
   * kept out of the model's reach.
   */
  lastSearch?: PublicSearchQuery;
  /**
   * Everything the scheduling tools need — or WHY they cannot run.
   *
   * This was an optional object, and absent meant two entirely different
   * things: the visitor is not signed in, or the server has no signing
   * secret. The tools could not tell them apart, so an anonymous visitor
   * asking to be emailed daily was told "scheduling isn't available at the
   * moment" — which is false, unactionable, and reads as a broken product
   * when the fix was a ten-second sign-in.
   *
   * Same distinction packages/smoke already draws between "you chose not to
   * spend money" and "you asked to and cannot". Two situations that must
   * not read the same.
   */
  scheduling: SchedulingContext;
  /**
   * Due-Diligence AI's records for one PUBLIC listing (ADR 0080, C2), or null when there is no such listing.
   * Injected like the other reads: the app decides what is cached, and its reader is the one that applies the
   * public filter.
   */
  /**
   * Suburb AI, Comparison AI and Property Analyst's records (ADR 0080, C5), built from SQL and the census by the app's
   * cached reader — public listings only; null when there is nothing.
   */
  research: (ask: ResearchAsk) => Promise<{ subject: string; records: { ref: string; text: string }[]; link?: { href: string; label: string } } | null>;
  /**
   * Inspection AI's day plan (ADR 0080, C6 decision 5), as code-written lines: public listings' open times, the
   * straight-line distances, the flags and the plan page's link. Null when none of the homes is public. Never a note.
   */
  inspections: (ask: PlanAsk) => Promise<PlanToolResult | null>;
  /**
   * Discovery AI's suggestions (ADR 0080, C7 decisions 1–3): homes like one PUBLIC listing, or from the visitor's own
   * Personal Property AI profile while it is on — never from what they viewed. The app's reader knows who is signed in;
   * the model never names a user.
   */
  discover: (ask: { listingId: string } | { profile: true }) => Promise<DiscoverToolResult>;
  /** Opportunity AI's signals for public homes for sale in an area (C7 decisions 5–6), with our own words about each. */
  opportunities: (ask: OpportunityAsk) => Promise<OpportunityToolResult>;
  /**
   * Agent AI (ADR 0080, C8 decisions 1–2): a draft to the agency selling a PUBLIC listing, from THIS visitor's own words
   * in this conversation (the app has them; the model never passes them) and the listing's facts. A card the visitor
   * edits and sends — never a send. An error string when they are signed out, the skill is off, or the home is not public.
   */
  draftMessage: (listingId: string) => Promise<MessageDraft | { error: string }>;
  /**
   * The visitor's own records for Property Monitor, Inspection Assistant and Personal Property AI (ADR 0115), as lines
   * core wrote. Null when they are not signed in. Never what their inspection notes say.
   */
  own: (ask: import('@repo/core/own-records').OwnRecordsAsk) => Promise<import('@repo/core/own-records').OwnRecords | null>;
  /** The address of a PUBLIC listing or of an address once advertised here; null for anything else. */
  addressOf: (ref: { listingId: string } | { propertyId: string }) => Promise<string | null>;
  /** The secret that signs a task's or an automation's card (C8 decision 12), or null when the server has none. */
  proposalSecret: string | null;
  /** The visitor's own messages, oldest first, this one last: a task keeps the words it was asked for in. */
  said?: readonly string[];
  /**
   * Immersive (ADR 0080, C9 decision 3): a PUBLIC listing's floorplan room names (never a size) and whether it has a
   * video or a 3D tour. Null when the listing is not public.
   */
  floorplan: (listingId: string) => Promise<ReturnType<typeof import('@repo/core/media').floorplanToolResult> | null>;
  /**
   * Property Development (ADR 0080, C9 decisions 4–6): a PUBLIC listing's or off-market property's zone from the state's
   * own data, its land size from the ad and the questions to ask. Null when the address is not public.
   */
  development: (ref: { listingId: string } | { propertyId: string }) => Promise<ReturnType<typeof import('@repo/core/development').landAndZoningToolResult> | null>;
  /**
   * Visual Search (ADR 0080, C9 decisions 9–11): homes whose photos look like the visitor's words or one public photo,
   * within their filters; "still filling up" below 500 searchable photos. Never a score.
   */
  visualSearch: (ask: import('@repo/core/visual-search').LookAsk) => Promise<ReturnType<typeof import('@repo/core/visual-search').lookToolResult>>;
  /**
   * Nearby AI (ADR 0109): Google places of a few types around a point, nearest first, each distance measured in
   * core. One finder per HTTP request, so its cap on Google requests is per turn.
   */
  nearbyPlaces: NearbyPlacesFinder;
  dueDiligence: (listingId: string) => Promise<{ address: string; state: string; facts: { ref: string; when: string; text: string }[] } | null>;
  /**
   * The consumer skills not running for this visitor, and why (ADR 0080) — read once per turn by the
   * route. Required, not optional: a context built without it would be a chat with every switch ignored.
   * `dispatchTool` refuses a tool whose skill is here.
   */
  skillBlocks: ReadonlyMap<ConsumerSkillKey, ConsumerSkillBlock>;
  /** The agent this chat was opened with (ADR 0113): `dispatchTool` keeps it to its own tools. Absent, the guide: every tool. */
  agent?: ConsumerSkillKey | null;
};

export type SchedulingContext =
  | {
      state: 'ready';
      draftSecret: string;
      listSchedules: () => Promise<
        { id: string; name: string; description: string; status: string }[]
      >;
      pauseSchedule: (id: string) => Promise<boolean>;
    }
  /** No session. The visitor can fix this, and should be told how. */
  | { state: 'signed_out' }
  /** No ALERT_UNSUBSCRIBE_SECRET. Nobody in the conversation can fix it. */
  | { state: 'unconfigured' };

/**
 * What a tool call established, for the chips under the answer.
 *
 * Deliberately NOT part of `result`. `result` is what the model reads; this
 * is what the suggestion builder reads, and the two must not be the same
 * object. The model is never shown these facts and has no way to write one,
 * so a chip quoting a price is quoting Postgres by construction rather than
 * by the model behaving itself — the same reasoning that keeps coordinates
 * out of the tool schemas above.
 *
 * Merged across the calls in one turn; a later call of the same tool wins,
 * because the visitor is looking at the later result.
 */
export type TurnFacts = {
  /** A `search_listings` call, and what it found. */
  search?: {
    matched: number;
    suburb?: string;
    /** Present only when the search actually ran with a radius. */
    radiusKm?: number;
  };
  /**
   * `cheapest_near`'s per-suburb breakdown, cheapest first.
   *
   * `cheapest` is already a formatted label from `priceLabel` — the same
   * string the cards show. Never a raw number, so nothing downstream is even
   * able to do arithmetic on it.
   */
  nearby?: { suburb: string; cheapest: string }[];
  /** The suburb the breakdown was measured from, so it is not offered back. */
  nearbyCentre?: string;
  /** Listings inside the radius carrying no price, and so ranked nowhere. */
  unpriced?: number;
};

/** What one tool call produces: a block for the model, and maybe a frame for the UI. */
export type ToolOutcome = {
  /** JSON the model reads. Every figure in it was computed by Postgres. */
  result: unknown;
  isError?: boolean;
  /** Listings for the panel, when this call produced any. */
  resultsFrame?: Omit<ResultsEvent, 'type' | 'toolUseId'>;
  /**
   * Completed sales for the panel. A separate frame from `resultsFrame` because
   * a sale is not a listing — it cannot be enquired about or bought, and one
   * set of cards for both would undo the rules that keep the guide from
   * offering an inspection on a house somebody already owns.
   */
  salesFrame?: Omit<SalesEvent, 'type' | 'toolUseId'>;
  /** Filters this call established, merged into the running slot state. */
  slots?: PublicSearchQuery;
  /** What this call establishes for the chips. Never shown to the model. */
  facts?: TurnFacts;
  /** Something short for the "running" indicator. */
  label?: string;
  /**
   * A schedule awaiting confirmation. Becomes a card in the chat.
   *
   * Carried on the outcome rather than written anywhere: nothing exists
   * until the visitor presses Accept and the signed token comes back.
   */
  scheduleDraft?: {
    token: string;
    search: string;
    cadence: string;
    searchPath: string;
  };
  /** A page of this site the answer is about, shown as a button under it — built by the app, never by the model. */
  pageLink?: Omit<import('../schemas/chat-events').PageLinkEvent, 'type' | 'toolUseId'>;
  /** A message, task or automation card (ADR 0080, C8). Nothing is sent or saved until the visitor presses its button. */
  actingDraft?: Omit<import('../schemas/chat-events').ActingDraftEvent, 'type' | 'toolUseId'>;
};

export function placeKey(suburb: string, state?: string): string {
  return [suburb.trim().toLowerCase(), state?.trim().toLowerCase()].filter(Boolean).join('|');
}
