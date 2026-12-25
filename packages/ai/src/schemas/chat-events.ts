import type { PublicListingSummary, PublicSearchQuery } from '@repo/core/listings';
import type { ChatSlots } from './chat-request';

/**
 * What the chat route sends down the wire, one JSON object per line.
 *
 * THIS FILE IS THE ONLY PART OF @repo/ai THE BROWSER MAY TOUCH, and only with
 * `import type`. It imports no SDK and no database driver, because @repo/ai is
 * in the web app's transpilePackages list: one accidental value import from a
 * client component would pull the Anthropic client and postgres.js into the
 * browser bundle. Keep this file types-only.
 *
 * NDJSON rather than SSE: EventSource is the only zero-dependency SSE client
 * and it is GET-only, so it cannot carry a POST body. The client parses the
 * body by hand either way, and once you are doing that, one JSON object per
 * line beats event:/data:/blank-line framing.
 */

/** Opens the stream. Exists to flush the response head before the first token. */
export type TurnEvent = { type: 'turn'; id: string };

/** A piece of the assistant's reply. Concatenate into the open bubble. */
export type TextEvent = { type: 'text'; delta: string };

/** A tool started (`running`), then finished (`done`, with the same id): the live steps while the answer is being made. */
export type ToolEvent = {
  type: 'tool';
  toolUseId: string;
  name: string;
  status: 'running' | 'done';
  /** Something short and human: "Searching Pakenham…". Server-authored. */
  label: string;
};

/**
 * Listings for the panel beside the conversation.
 *
 * `query` is what the SERVER ran after validation — not what the model asked
 * for and not what the client claimed. The filter chips on screen are built
 * from this, so what the visitor reads is always what was searched.
 *
 * The panel renders these rows directly. It never renders model text, which is
 * what keeps non-negotiable #4 true on screen regardless of what the model says.
 */
export type ResultsEvent = {
  type: 'results';
  toolUseId: string;
  query: PublicSearchQuery;
  deepLink: string;
  /** Capped — `capped: true` means "at least this many". */
  matched: number;
  capped: boolean;
  listings: PublicListingSummary[];
};

/**
 * One completed sale, as the panel draws it.
 *
 * SERVER-AUTHORED and pre-formatted, like every other frame here. `price` and
 * `soldOn` are strings because the server formatted them from what Postgres
 * returned — the panel renders these, never the model's prose, which is what
 * keeps #4 true on screen no matter what the guide says above it.
 *
 * `historyPath` comes from `saleHistoryPath`: the off-market page, or the live
 * listing when the address has been re-listed (that page carries the same
 * history), or null while it is under offer and neither page exists.
 */
export type SoldCard = {
  listingId: string;
  propertyId: string;
  address: string;
  suburb: string;
  state: string;
  postcode: string;
  /** "$812,000", already formatted. */
  price: string;
  /** "15 June 2026", already formatted. */
  soldOn: string;
  agencyName: string;
  /** For /sold's banner, as on the search card; the chat frame leaves them out. */
  agencyColor?: string | null;
  agentName?: string | null;
  agentPhotoKey?: string | null;
  agentPhotoUrl?: string | null;
  /** "2 days ago", for /sold's last line; the page is dynamic, so it is never a stale cached phrase. */
  soldAgo?: string;
  /** All the photos for /sold's carousel; the chat frame uses mainPhotoKey alone. */
  photoKeys?: string[];
  propertyType?: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  carSpaces: number | null;
  /** "4.2 km", when a radius was searched. */
  distance: string | null;
  /** The cover photo's storage KEY. A key, not a URL — `mediaUrl` makes those. */
  mainPhotoKey: string | null;
  /** What the ad asked before it sold, when it said anything. */
  priceDisplay: string | null;
  /** The pin, so a sale goes on the same map a live result does. */
  latitude: number | null;
  longitude: number | null;
  /** Where the full history is — see above. */
  historyPath: string | null;
  /**
   * True when `historyPath` is a live listing: the address is for sale again,
   * and the card says so rather than presenting it as only a past sale.
   * Optional because sales frames stored before it existed are replayed.
   */
  forSaleNow?: boolean;
};

/**
 * What has sold, for the panel beside the conversation.
 *
 * A frame of its own rather than a `results` event, because a sale is not a
 * listing: it cannot be enquired about, inspected or bought, and rendering it
 * through the same cards would invite exactly the confusion the prompt spends
 * three rules preventing. The panel labels these differently for the same
 * reason.
 *
 * Its absence was a real bug. `recent_sales` was the only tool whose findings
 * had nowhere to go, so the guide — told in general terms that results appear
 * beside the conversation — pointed a visitor at an empty panel.
 */
export type SalesEvent = {
  type: 'sales';
  toolUseId: string;
  /** "Pakenham", or "within 30 km of Pakenham". Server's words, for the heading. */
  searched: string;
  months: number;
  /** How many matched before the cap — the panel's "View all N sold". */
  total: number;
  /** Where the full list lives. Server-built, like the search deep link. */
  searchPath: string;
  sales: SoldCard[];
};

/** The accumulated requirements after this turn. The client echoes `slots` back. */
export type StateEvent = {
  type: 'state';
  /**
   * Client-safe shape only — radius as a number, never lat/lng. See
   * `toClientSlots`. Echoing a PublicSearchQuery `near` here 400s the next turn.
   */
  slots: ChatSlots;
  /** What the guide still needs, for the client to hint at. */
  missing: string[];
  deepLink: string | null;
};

/**
 * One chip under an answer: the obvious next thing to ask.
 *
 * SERVER-AUTHORED, like the schedule card and unlike the answer above it.
 * The model does not write these, is never shown them, and cannot add one.
 * That is what keeps non-negotiable #4 true on a chip that quotes a price:
 * every figure in a `label` was either copied from the query the server had
 * just run, or formatted by `priceLabel` from a number Postgres returned.
 *
 * `label` and `send` differ on purpose. A chip has room for three words; the
 * guide answers a whole sentence far better than a fragment, and the sentence
 * is what lands in the transcript as the visitor's own words.
 *
 * Pressing one costs a full model turn, so the list is deliberately short —
 * see MAX_SUGGESTIONS in ../suggestions.ts.
 */
export type ChatSuggestionKind =
  /** A neighbouring suburb with cheaper live stock, named by SQL. */
  | 'nearby_cheaper'
  /** The suburb itself was empty and no radius had been tried. */
  | 'widen_radius'
  /** Nothing matched, and one filter the visitor gave is the likely cause. */
  | 'drop_filter'
  /** Several matches and nobody has asked which is cheapest yet. */
  | 'cheapest_first'
  /** Listings inside the radius that say "contact agent" and were not ranked. */
  | 'unpriced'
  /** Run this same search on a schedule and email what is new. */
  | 'schedule'
  /** The first homes found, side by side. */
  | 'compare_homes'
  /** What to check before buying a home that was found or opened. */
  | 'before_buying'
  /** What sold where they just searched. */
  | 'sold_here'
  /** This suburb beside another. */
  | 'compare_suburbs'
  /** What a purchase here could cost each month. */
  | 'repayments';

export type ChatSuggestion = {
  kind: ChatSuggestionKind;
  /** What the chip says. Short. */
  label: string;
  /** The message posted when it is pressed. A whole sentence. */
  send: string;
};

/**
 * The chips for this turn. Often absent — silence is the common case.
 *
 * Emitted once, after `state` and before `done`, so the client has the final
 * slot state before it draws anything that depends on it. A turn that failed
 * emits none: chips under an error message read as though the error were a
 * menu.
 */
export type SuggestionsEvent = { type: 'suggestions'; items: ChatSuggestion[] };

export type ChatErrorCode =
  | 'rate_limited'
  | 'daily_cap'
  | 'unconfigured'
  | 'bad_request'
  | 'upstream'
  | 'refusal'
  /** The buyer switched the guide off in their Skills, or the platform paused it (ADR 0080). */
  | 'skill_off'
  /** Signed out: the guide needs an account (ADR 0111, amended 2026-12-25). */
  | 'sign_up_required';

export type ErrorEvent = { type: 'error'; code: ChatErrorCode; message: string };

export type DoneEvent = {
  type: 'done';
  stopReason: string | null;
  /** Tool round-trips this turn took. Useful in a log, harmless on screen. */
  rounds: number;
};

/**
 * The conversation was saved, and this is its id.
 *
 * Emitted by the ROUTE, not by the pipeline — the model knows nothing about
 * storage and `runPropertyChat` never yields this. It is in this union
 * because the browser has one NDJSON parser and giving storage a second one
 * would mean two things that must agree about a wire format.
 *
 * Only ever sent to a signed-in visitor. An anonymous conversation is not
 * stored, so there is no id and no frame.
 */
export type SavedEvent = { type: 'saved'; threadId: string };

/**
 * A schedule the guide has proposed and nobody has agreed to yet.
 *
 * `token` is an HMAC-signed copy of the whole draft. The browser may read
 * it and may hand it back on Accept; it cannot change the search or the
 * frequency inside it without the signature failing. Nothing is stored
 * until that Accept arrives.
 *
 * `search` and `cadence` are the SERVER's description of what will be
 * saved, not the model's — the card is what somebody is agreeing to, so it
 * has to say what the row will contain.
 */
export type ScheduleDraftEvent = {
  type: 'schedule_draft';
  toolUseId: string;
  token: string;
  search: string;
  cadence: string;
  searchPath: string;
};

/**
 * A card for something the guide proposed that acts for the visitor (ADR 0080, C8 decision 12): a message to an agency
 * (the text, editable, and Send), a task or an automation (Accept). `token` is the signed proposal; `title` and `lines`
 * are the SERVER's description of it, not the model's. Nothing happens until the visitor presses the button.
 */
export type ActingDraftEvent = {
  type: 'acting_draft';
  toolUseId: string;
  kind: 'message' | 'task' | 'automation' | 'watch';
  token: string;
  title: string;
  lines: string[];
  /** For a message: the draft text, who it goes to, and the day's count. */
  text?: string;
  to?: string;
  listingId?: string;
  sentToday?: number;
  perDay?: number;
};

/**
 * A page of this site the answer is about, as a button under it. Today: the suburb's own page after `suburb_profile`
 * found it, so a visitor goes from the answer to every figure behind it. SERVER-BUILT from the app's own path, never
 * model text: the guide does not write links.
 */
export type PageLinkEvent = { type: 'page_link'; toolUseId: string; href: string; label: string };

export type ChatEvent =
  | TurnEvent
  | TextEvent
  | ToolEvent
  | ResultsEvent
  | SalesEvent
  | StateEvent
  | ErrorEvent
  | DoneEvent
  | SavedEvent
  | ScheduleDraftEvent
  | ActingDraftEvent
  | PageLinkEvent
  | SuggestionsEvent;

/**
 * The whole turn at once, for callers that cannot stream.
 *
 * `pnpm smoke` uses this, so the NDJSON parser never has to be written twice —
 * once in the browser and once in a test runner that would then be testing its
 * own copy rather than the one that ships.
 */
export type ChatTurnResult = {
  id: string;
  text: string;
  results: ResultsEvent[];
  /** Completed sales the turn found. Empty unless `recent_sales` ran. */
  sales: SalesEvent[];
  /**
   * Which tools the turn ran, in order.
   *
   * Only ever present on the BUFFERED result — a streaming client watches the
   * `tool` frames go by instead. It exists so a black-box check can assert that
   * the guide reached for the right tool, which is otherwise unobservable from
   * outside: every unit test in @repo/ai runs against a fake model, so "does a
   * real one pick recent_sales for a sold-homes question" had no answer that did
   * not involve reading prose and guessing.
   */
  tools: { name: string; label: string }[];
  state: StateEvent | null;
  /** The chips the turn ended with. Empty when it offered none. */
  suggestions: ChatSuggestion[];
  error: ErrorEvent | null;
  stopReason: string | null;
  rounds: number;
};
