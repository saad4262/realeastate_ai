import type { ToolDefinition } from '../llm';
import { AU_STATES, PROPERTY_TYPES, SORT_OPTIONS } from '@repo/core/listings';
import { agentMayUse, CONSUMER_SKILL_OF_TOOL, consumerSkill, consumerSkillOffMessage, SCHEDULING_SKILLS } from '@repo/core/consumer-skills/catalog';
import { affordabilityInput, runAffordability } from './affordability-tool';
import { cheapestNearInput, runCheapestNear } from './cheapest-near';
import { dueDiligenceInput, runDueDiligence } from './due-diligence-tool';
import { renovationInput, runRenovation } from './renovation-tool';
import { compareHomesInput, explainHomeInput, runCompareHomes, runExplainHome, runSuburbProfile, suburbProfileInput } from './research-tools';
import { planInspectionsInput, runPlanInspections } from './inspection-tools';
import { discoverHomesInput, findOpportunitiesInput, runDiscoverHomes, runFindOpportunities } from './discovery-tools';
import { draftAutomationInput, draftMessageInput, draftTaskInput, runDraftAutomation, runDraftMessage, runDraftTask } from './acting-tools';
import { floorplanRoomsInput, runFloorplanRooms } from './immersive-tools';
import { landAndZoningInput, runLandAndZoning } from './development-tools';
import { homesThatLookLikeInput, runHomesThatLookLike } from './visual-tools';
import { nearbyPlacesInput, runNearbyPlaces } from './nearby-places-tool';
import { COMPARE_ORDERS, TASK_SECTIONS } from '@repo/core/tasks';
import { RENOVATION_CATEGORY_KEYS } from '@repo/core/renovation/categories';
import { getListingInput, runGetListing } from './get-listing-tool';
import { resolveLocationInput, runResolveLocation } from './resolve-location';
import {
  cancelScheduleInput,
  draftScheduleInput,
  runCancelSchedule,
  runDraftSchedule,
} from './schedule-tools';
import { runOwnRecords, runWatchAddress, watchAddressInput } from './own-tools';
import { recentSalesInput, runRecentSales } from './recent-sales-tool';
import { runSearchListings, searchListingsInput } from './search-listings-tool';
import type { ToolContext, ToolOutcome } from './context';

export { type ToolContext, type ToolOutcome, type TurnFacts, placeKey } from './context';
export { toPublicSearchQuery, type SearchListingsInput } from './search-listings-tool';

/**
 * The tool definitions the model is shown.
 *
 * Hand-written JSON Schema rather than generated from the zod schemas beside
 * them. Two reasons: the SDK's zod helper wants zod v4 and the tool runner,
 * and this array is the first thing in the cached prefix — tools render before
 * system and messages, so a schema generated slightly differently between two
 * library versions would silently cost every cache hit on the route.
 *
 * The cost is that the JSON Schema and the zod schema could drift, so
 * tools.test.ts asserts they agree on property names and required fields.
 *
 * NO `strict: true`, AND NO VALIDATION KEYWORDS. Both were here and both had
 * to go, for reasons only the live model showed:
 *
 * 1. `strict: true` made the guide fill in the optional filters. Watching the
 *    frames: `keywords: "-"`, then `keywords: "1"`, `priceTo: 22`, `priceTo: 0`
 *    — placeholder junk in fields the visitor had said nothing about, on every
 *    single call. Each one silently narrowed the search to zero results, and
 *    the visitor would only have seen "nothing matches". Optional has to mean
 *    optional, and under strict mode this model treats it as "supply
 *    something".
 * 2. With `strict: true` the API also refuses `minimum`/`maximum`/`pattern`
 *    outright — "tools.1.custom: For 'integer' type, properties maximum,
 *    minimum are not supported" — and 400s the whole request.
 *
 * So the schema now carries `type`, `enum` and `description` only. Bounds are
 * stated in prose, where the model reads them, and enforced in the zod schema
 * beside each tool, where they are actually checked. Nothing is lost: a JSON
 * Schema the model is shown was never the thing standing between an anonymous
 * visitor and the database — `dispatchTool` re-parses every input regardless.
 * tools.test.ts pins both of these down.
 *
 * FROZEN AND MODULE-LEVEL. Rebuilding this per request changes nothing
 * visible and destroys the cache.
 */
export const PROPERTY_CHAT_TOOLS: readonly ToolDefinition[] = Object.freeze([
  {
    name: 'resolve_location',
    description:
      'Turn a place the visitor named into a suburb the portal knows, with its state, postcode and a sensible default radius. Call this before searching whenever the visitor names a location. Returns no coordinates — you never need them.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        place: {
          type: 'string',
          description:
            'A suburb, postcode, region or address the visitor named, e.g. "Pakenham" or "Bondi Beach NSW". Two to eighty characters.',
        },
      },
      required: ['place'],
    },
  },
  {
    name: 'search_listings',
    description:
      "Search the portal's live listings. Requires both the channel (buying or renting) and a suburb — ask the visitor if you do not know either. Returns a match count and a few listings; the visitor sees the full results beside the conversation. If it comes back tooBroad, no listings were returned and you must ask for what `missing` names before searching again.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        channel: {
          type: 'string',
          enum: ['sale', 'rent'],
          description: 'REQUIRED. Whether the visitor is buying or renting.',
        },
        suburb: {
          type: 'string',
          description: 'REQUIRED. The suburb, as resolve_location returned it.',
        },
        state: {
          type: 'string',
          enum: [...AU_STATES],
          description: 'State abbreviation, e.g. VIC or NSW. Disambiguates a repeated suburb name.',
        },
        postcode: { type: 'string', description: 'Four digits, e.g. 3810.' },
        radiusKm: {
          type: 'number',
          description:
            'Between 0.5 and 50. Only when the visitor asked to include the surrounding area. Omit it to search the suburb itself. Use the defaultRadiusKm resolve_location gave you rather than inventing one.',
        },
        bedrooms: { type: 'integer', description: 'Minimum bedrooms, 0 to 10.' },
        bathrooms: { type: 'integer', description: 'Minimum bathrooms, 0 to 10.' },
        carSpaces: { type: 'integer', description: 'Minimum car spaces, 0 to 10.' },
        propertyType: {
          type: 'string',
          description:
            'Only when the visitor contrasted types (Unit, Apartment, Townhouse, Land vs House). Never for the everyday word "house" or "home" alone — omit the field.',
        },
        landFrom: { type: 'integer', description: 'Minimum land size in square metres.' },
        priceFrom: {
          type: 'integer',
          description: 'Lower bound in whole dollars. For rent this is dollars per week.',
        },
        priceTo: {
          type: 'integer',
          description:
            "The visitor's budget ceiling in whole dollars. For rent this is dollars per week.",
        },
        sort: {
          type: 'string',
          enum: [...SORT_OPTIONS],
          description:
            'price_asc for cheapest, price_desc for most expensive, newest for latest, relevance (default) for nearest-first when a radius is set.',
        },
        keywords: {
          type: 'string',
          description: 'A feature the visitor mentioned, e.g. "pool". Never a suburb name.',
        },
      },
      required: ['channel', 'suburb'],
    },
  },
  {
    name: 'cheapest_near',
    description:
      'Answer "where is the cheapest place near X" from one point — an office, a school, an address, a suburb. Returns the cheapest live listings inside a radius WITH each one\'s distance, and a per-suburb breakdown (how many, the cheapest, how far the nearest is). Use this instead of search_listings whenever the visitor ties price to a place they need to be near. Distances are straight-line, never drive time; say so if you mention minutes.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        place: {
          type: 'string',
          description:
            'What to measure from, in the visitor\'s own words — "Berwick", "my office in Dandenong", "3 Collins St Melbourne". No coordinates: this tool resolves the point itself.',
        },
        channel: {
          type: 'string',
          enum: ['sale', 'rent'],
          description: 'REQUIRED. Whether the visitor is buying or renting.',
        },
        radiusKm: {
          type: 'number',
          description:
            'Between 0.5 and 50. Only when the visitor named a distance they would travel. Omitted means 20 km, which is a commute somebody would consider.',
        },
        state: {
          type: 'string',
          enum: [...AU_STATES],
          description: 'Disambiguates a repeated place name. There is a Richmond in four states.',
        },
        bedrooms: { type: 'integer', description: 'Minimum bedrooms, 0 to 10.' },
        propertyType: {
          type: 'string',
          description:
            'Only when the visitor contrasted types (Unit, Apartment, Townhouse, Land vs House). Never for the everyday word "house".',
        },
      },
      required: ['place', 'channel'],
    },
  },
  {
    name: 'recent_sales',
    description:
      "What has recently SOLD in a suburb, newest first, with what each one sold for, the date and the agency. Use this whenever the visitor asks about sold homes, past sales, or what the market has been doing — search_listings cannot see sold properties and never will. These are completed sales, NOT homes the visitor can buy: never offer an inspection for one. The portal only knows sales its own agencies recorded, so a small result is not evidence the suburb is quiet, and you must say so rather than implying nothing sold.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        suburb: {
          type: 'string',
          description: 'REQUIRED. The suburb, as resolve_location returned it.',
        },
        state: {
          type: 'string',
          enum: [...AU_STATES],
          description: 'State abbreviation, e.g. VIC or NSW. Disambiguates a repeated suburb name.',
        },
        postcode: { type: 'string', description: 'Four digits, e.g. 3810.' },
        radiusKm: {
          type: 'number',
          description:
            'Between 0.5 and 50. Only when the visitor asked to include the surrounding area. Omit it for the suburb itself.',
        },
        months: {
          type: 'integer',
          description:
            'How far back to look, 1 to 120. Omitted means the last 24 months. Use this when the visitor names a period — "this year", "the last six months".',
        },
        bedrooms: { type: 'integer', description: 'Minimum bedrooms, 0 to 10.' },
        propertyType: {
          type: 'string',
          description:
            'Only when the visitor contrasted types (Unit, Apartment, Townhouse, Land vs House). Never for the everyday word "house".',
        },
      },
      required: ['suburb'],
    },
  },
  {
    name: 'get_listing',
    description:
      'Fetch one live listing in full by its id, including the price and the agency\'s own description. Use this whenever the visitor asks about a specific property — you cannot recall figures from earlier in the conversation and must not try.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        listingId: { type: 'string', description: 'The id from a search result.' },
      },
      required: ['listingId'],
    },
  },
  {
    name: 'affordability_estimate',
    description:
      "Stamp (transfer) duty for a purchase, from the state's published rates, and monthly repayments when the visitor has given a deposit and an interest rate. Use it whenever they ask what a home would cost to buy or to pay off. Every figure in the result is to be copied exactly, never recalculated.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        state: { type: 'string', enum: [...AU_STATES], description: 'The state or territory of the property.' },
        price: { type: 'number', description: 'The price in whole dollars, as the visitor or a listing gave it.' },
        buyer: {
          type: 'string',
          enum: ['first', 'home', 'investor'],
          description: "'first': their first home and they will live in it. 'home': they will live in it. 'investor': they will not. Ask if you do not know; never assume 'first'.",
        },
        propertyKind: { type: 'string', enum: ['established', 'new', 'vacant_land'], description: "Defaults to 'established'. 'new' only for a newly built home." },
        deposit: { type: 'number', description: 'Only if the visitor said it. Whole dollars.' },
        ratePct: { type: 'number', description: 'Only if the visitor said it. Interest rate per year, e.g. 6.1. Never assume one.' },
        termYears: { type: 'number', description: 'Loan term in years. Defaults to 30.' },
      },
      required: ['state', 'price', 'buyer'],
    },
  },
  {
    name: 'due_diligence',
    description:
      "What to check before buying one live listing: what the portal's records show about the address (when it was listed, days on the market, price changes, earlier sales) and the state's checklist for buyers. Use it when the visitor asks what to check, what to watch out for, or about a home's history before buying. Copy every figure exactly; never value the home or say whether to buy.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        listingId: { type: 'string', description: 'The id from a search result.' },
      },
      required: ['listingId'],
    },
  },
  {
    name: 'renovation_plan',
    description:
      "What a renovation involves: for the kinds of work the visitor describes, what drives the cost, the trades, and the state's permit notes from official sources. Pick the kinds of work yourself from the list. It gives NO prices — there is no reliable price list — so never give one.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        categories: { type: 'array', items: { type: 'string', enum: [...RENOVATION_CATEGORY_KEYS] }, description: 'The kinds of work they describe, from this list only, most important first.' },
        state: { type: 'string', enum: [...AU_STATES], description: "The home's state, if known. Not needed with a listingId." },
        listingId: { type: 'string', description: 'The id from a search result, when they ask about a particular home.' },
      },
      required: ['categories'],
    },
  },
  {
    name: 'suburb_profile',
    description: "What this portal's listings show about one suburb — for sale now, recent sales, medians when there are enough sales — and its ABS 2021 Census housing figures. The portal's figures are its own listings, not the whole market. Never a value or a prediction.",
    inputSchema: { type: 'object', additionalProperties: false, properties: { state: { type: 'string', enum: [...AU_STATES] }, suburb: { type: 'string', description: 'The suburb, as the visitor said it.' } }, required: ['state', 'suburb'] },
  },
  {
    name: 'compare_homes',
    description: 'Two to four live listings side by side, every figure from the portal: price, rooms, land, days on the market, price changes, last sale, a stamp duty estimate. Explain the trade-offs; never say which to choose.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        listingIds: { type: 'array', items: { type: 'string' }, description: 'Two to four ids from search results.' },
        buyer: { type: 'string', enum: ['first', 'home', 'investor'], description: "For the stamp duty estimate. Defaults to 'home'." },
      },
      required: ['listingIds'],
    },
  },
  {
    name: 'explain_home',
    description: 'One live listing explained from the portal: its facts, its history, and comparable homes nearby (listed, never averaged). Never a value.',
    inputSchema: { type: 'object', additionalProperties: false, properties: { listingId: { type: 'string', description: 'The id from a search result.' } }, required: ['listingId'] },
  },
  {
    name: 'plan_inspections',
    description:
      "Plan a day of open-home inspections for homes from a search or the visitor's shortlist: one open time for each, in order, with straight-line distances and any stop that is tight or cannot be reached, and a link to the plan page (calendar file, route). Times are the agents'. It never gives a driving time.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        listingIds: { type: 'array', items: { type: 'string' }, maxItems: 8, description: 'Ids from search results, up to 8.' },
        day: { type: 'string', description: 'YYYY-MM-DD, when they name a day. Leave it out to use the day most of the homes are open.' },
      },
      required: ['listingIds'],
    },
  },
  {
    name: 'discover_homes',
    description:
      "Homes the visitor may like: with a listingId, live homes similar to that one (suburb, kind, bedrooms, price); without one, from the visitor's own Personal Property AI profile when it is on, plus up to three homes NOT for sale that this site sold over a year ago. Each home says what it matches and its one difference. Copy them; never add, rank or value a home yourself. ALWAYS call it when they ask what else they might like or what would suit them — even when you were told nothing about them: only this tool knows whether they have a profile, and it says so when they do not.",
    inputSchema: { type: 'object', additionalProperties: false, properties: { listingId: { type: 'string', description: 'The id from a search result, for homes like that one. Leave it out for their profile.' } } },
  },
  {
    name: 'find_opportunities',
    description:
      "Live homes for sale in an area whose own records show a price reduction, a campaign of 60 days or more, or an asking price below this site's median sale for the same suburb, kind and bedrooms — each with its facts, what it can mean and questions to ask the agent. Facts, not a judgement: never call a home a bargain or good value.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        suburbs: { type: 'array', items: { type: 'string' }, description: 'Suburbs, as the visitor said them. Up to 8. Give these or a state.' },
        state: { type: 'string', enum: [...AU_STATES] },
        priceTo: { type: 'number', description: 'Only if the visitor gave a ceiling. Whole dollars.' },
        bedrooms: { type: 'number', description: 'At least this many, only if they said.' },
        propertyType: { type: 'string', enum: [...PROPERTY_TYPES] },
        signals: { type: 'array', items: { type: 'string', enum: ['price_reduced', 'long_campaign', 'below_median'] }, description: "Only the signals they asked about ('price drops' → price_reduced). Leave it out for all three." },
      },
    },
  },
  {
    name: 'floorplan_rooms',
    description: "One live listing's floorplan, video and 3D tour: the rooms on its floorplan by NAME, and whether it has a video or a tour, with the page to see them. It never gives a size; neither do you.",
    inputSchema: { type: 'object', additionalProperties: false, properties: { listingId: { type: 'string', description: 'The id from a search result.' } }, required: ['listingId'] },
  },
  {
    name: 'land_and_zoning',
    description:
      "One property's zoning from its state's own planning data, the land size from its ad, where to see the overlays, and the questions to ask a town planner or the council. Use it for any question about zoning, subdividing, building a second dwelling or developing a site. Records only: never say whether the land can be subdivided or built on.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        listingId: { type: 'string', description: 'The id from a search result, for a home for sale or rent.' },
        propertyId: { type: 'string', description: 'The property id, for an address not on the market. Give one of the two.' },
      },
    },
  },
  {
    name: 'homes_that_look_like',
    description:
      "Homes for sale or rent whose photos look like the visitor's words ('light-filled kitchen, timber floors') or like one photo on this site (its photoId), within any filters they gave. Ordered by how alike the photos look — never a judgement of condition or quality. Give words or a photoId, not both. Never for an image the visitor describes as their own.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        words: { type: 'string', description: 'The look, in the visitor\'s own words. 3–200 characters.' },
        photoId: { type: 'string', description: 'A photo id from a listing on this site, for "more like this".' },
        channel: { type: 'string', enum: ['sale', 'rent'] },
        suburbs: { type: 'array', items: { type: 'string' }, description: 'Suburbs, as the visitor said them. Up to 8.' },
        state: { type: 'string', enum: ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'] },
        priceTo: { type: 'number', description: 'Only if the visitor gave a ceiling. Whole dollars.' },
        bedrooms: { type: 'number', description: 'At least this many, only if they said.' },
        propertyType: { type: 'string', description: 'house, apartment, townhouse… only if they said.' },
      },
    },
  },
  {
    name: 'draft_message',
    description:
      "Draft a message from the visitor to the agency selling one live listing — questions, a request to inspect, anything they asked you to put to the agent — from their own words in this conversation and the listing's facts. It puts the draft in a card they edit and send themselves; it sends NOTHING. Never draft an offer or a price.",
    inputSchema: { type: 'object', additionalProperties: false, properties: { listingId: { type: 'string', description: 'The id from a search result.' } }, required: ['listingId'] },
  },
  {
    name: 'draft_task',
    description:
      "Propose a task: research done once or on a schedule, with a report by email — e.g. 'every Monday, new 3-bed houses in Pakenham and what sold'. Each section is one step done by one agent; choose only the ones they asked for, from one to four ('a daily update on Pakenham' is new_homes alone). If no section does what they asked, say so and do not call this. The task finds the homes itself each time it runs: do not search first, and do not ask for a budget. It saves NOTHING: the visitor presses Accept on a card.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', description: 'A short name they will recognise, e.g. "Monday in Pakenham".' },
        suburb: { type: 'string' },
        state: { type: 'string', enum: [...AU_STATES] },
        channel: { type: 'string', enum: ['sale', 'rent'] },
        priceTo: { type: 'number', description: 'Only if they gave a ceiling. Whole dollars.' },
        bedrooms: { type: 'number', description: 'At least this many, only if they said.' },
        propertyType: { type: 'string', enum: [...PROPERTY_TYPES], description: 'Only if they said: "houses" is house.' },
        sections: { type: 'array', items: { type: 'string', enum: [...TASK_SECTIONS] }, description: 'Up to four: new_homes (new homes for the search), sold, price_reduced, long_campaign, suburb_figures, open_homes (next 7 days, search and shortlist), watched (their watched addresses), compare (homes for the search side by side, in an order they choose; never "the best"), for_you (new suggestions from their own profile, no suburb needed).' },
        compareCount: { type: 'number', description: 'For compare: how many homes, 2 to 10, only if they said. Otherwise 5.' },
        compareOrder: { type: 'string', enum: [...COMPARE_ORDERS], description: 'For compare: only if they said. newest (the default), price_asc, price_desc, or reduced (latest price cut).' },
        request: { type: 'string', description: "The visitor's own sentence that asked for this, copied word for word." },
        cadence: { type: 'string', enum: ['once', 'daily', 'weekly'] },
        atTime: { type: 'string', description: '24-hour time, e.g. "07:00". Ask if they did not say.' },
        weekday: { type: 'number', description: 'For weekly. 0 = Sunday.' },
        timezone: { type: 'string', description: 'An Australian IANA zone. Defaults to Sydney.' },
      },
      required: ['name', 'sections', 'cadence', 'atTime'],
    },
  },
  {
    name: 'watch_address',
    description: "Propose watching one address (Property Monitor), so the visitor hears when it is listed, changes price, goes under offer or sells. Needs the id of a listing or a property you already have. It saves NOTHING: the visitor presses Accept on a card. For something about every home on their shortlist, use draft_automation.",
    inputSchema: { type: 'object', additionalProperties: false, properties: { listingId: { type: 'string' }, propertyId: { type: 'string', description: 'For a home not advertised now.' } } },
  },
  {
    name: 'my_watching',
    description: 'The addresses this visitor watches and the latest change at each.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'my_inspection_notes',
    description: 'Which homes this visitor keeps private inspection notes on, and the page where they read, add or summarise them. Never what the notes say.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'my_profile',
    description: 'What Personal Property AI has learnt this visitor is looking for, and the page where they change it.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'draft_automation',
    description:
      "Propose an automation about homes the visitor follows (their shortlist or watched addresses): when a price is reduced, an open home is added, it goes under offer, sells, is no longer advertised, or a watched address is listed — tell them, or add it to / take it off their own shortlist. It can NEVER contact an agent. It saves NOTHING: the visitor presses Accept on a card.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        trigger: { type: 'string', enum: ['price_reduced', 'open_home_added', 'under_offer', 'sold', 'not_advertised', 'listed'] },
        scope: { type: 'string', enum: ['shortlist', 'watched', 'both'], description: "'listed' fits only 'watched'." },
        action: { type: 'string', enum: ['tell', 'shortlist_add', 'shortlist_remove'], description: "shortlist_remove only for sold / not_advertised; shortlist_add only for listed." },
        delivery: { type: 'string', enum: ['daily', 'instant'], description: "'daily' (8 am, the default) or 'instant' (as it happens, held overnight)." },
        timezone: { type: 'string' },
      },
      required: ['trigger', 'scope', 'action'],
    },
  },
  {
    name: 'draft_schedule',
    description:
      "Propose running the CURRENT search on a repeating schedule and emailing the visitor what is new. Call this when homes are already on screen and they ask to be sent them regularly — 'send me this daily', 'each Saturday morning' — or for a gap in hours or minutes ('every two hours'). When their message itself says what to look for and the day or time ('every Monday, new houses in Pakenham'), call draft_task instead. A search must already have run in this conversation; this uses that exact search, so do not describe the filters yourself. It SAVES NOTHING: it puts a confirmation card on screen and the visitor must press Accept. Never tell them it is running.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        cadence: {
          type: 'string',
          enum: ['daily', 'weekly', 'interval'],
          description:
            "'interval' for anything expressed as a gap ('every 2 hours'), 'daily' for a time each day, 'weekly' for a day of the week.",
        },
        everyHours: {
          type: 'number',
          description:
            'Only for interval, and only for gaps of an hour or more. Hours between runs. There is no upper limit — every 336 hours is a fortnight and is fine. For anything under an hour use everyMinutes instead of a fraction.',
        },
        everyMinutes: {
          type: 'number',
          description:
            'Only for interval. Minutes between runs, for a gap the visitor expressed in minutes. Ten minutes is the shortest available and is a hard floor; anything shorter is moved up to ten and the card will say so.',
        },
        atTime: {
          type: 'string',
          description:
            "Only for daily and weekly. 24-hour local time, e.g. '20:00'. Defaults to 20:00 when the visitor did not say.",
        },
        weekday: {
          type: 'number',
          description: 'Only for weekly. 0 is Sunday, 6 is Saturday.',
        },
        timezone: {
          type: 'string',
          description:
            "The visitor's Australian IANA timezone, e.g. 'Australia/Melbourne'. Defaults to Australia/Sydney. Ignored for interval.",
        },
      },
      required: ['cadence'],
    },
  },
  {
    name: 'cancel_schedule',
    description:
      "Stop a saved search the visitor asked to cancel. Pauses it rather than deleting it, so it can be turned back on. If the visitor has more than one and it is not clear which they mean, this returns the names instead of guessing — ask them which.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        which: {
          type: 'string',
          description:
            "Words from the name or the search, as the visitor described it — e.g. 'Pakenham' or 'the rental one'. Leave out to stop all of them.",
        },
      },
      required: [],
    },
  },
  {
    name: 'nearby_places',
    description:
      "What is around one home: schools, banks, supermarkets, parks, hospitals, transport, cafes — any kind of place the visitor asks about. Returns each place's name and its straight-line distance from the home, nearest first, from Google Maps. Use it whenever they ask what is near a home, how far something is, or how many of something are close by. Never send them to Google Maps or another site for this.",
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        listingId: { type: 'string', description: 'The home, by its id from <homes_on_screen> or a search result.' },
        types: {
          type: 'array',
          items: { type: 'string' },
          description:
            'One to five Google place types, one per kind of place they asked about. For example: school, primary_school, secondary_school, preschool, child_care_agency, university, bank, atm, supermarket, grocery_store, convenience_store, shopping_mall, pharmacy, hospital, doctor, dentist, park, playground, gym, library, post_office, police, restaurant, cafe, train_station, bus_stop, bus_station, light_rail_station, gas_station, church, mosque, hindu_temple, synagogue.',
        },
        radiusKm: { type: 'number', description: 'How far to look, 0.2 to 5 km. Default 2. Only if the visitor said a distance.' },
      },
      required: ['listingId', 'types'],
    },
  },
] satisfies ToolDefinition[]);

/**
 * The list without `nearby_places`, for a deployment where Nearby AI is off (ADR 0109). Frozen and module-level
 * like the full one, so each deployment sends one unchanging list and keeps its cache.
 */
export const PROPERTY_CHAT_TOOLS_WITHOUT_NEARBY: readonly ToolDefinition[] = Object.freeze(PROPERTY_CHAT_TOOLS.filter((t) => t.name !== 'nearby_places'));

export type ToolName =
  | 'resolve_location'
  | 'search_listings'
  | 'cheapest_near'
  | 'recent_sales'
  | 'get_listing'
  | 'draft_schedule'
  | 'watch_address'
  | 'my_watching'
  | 'my_inspection_notes'
  | 'my_profile'
  | 'cancel_schedule';

/**
 * Run one round's tool calls together, answers in the order they were asked.
 *
 * `draft_schedule` goes last: it schedules the search that has just run, and the model often sends
 * both in one round (live, 2026-12-15: it found no search, and the rounds ran out with no card).
 */
export async function dispatchTools<T extends { name: string; input: unknown }>(uses: T[], ctx: ToolContext) {
  const done = new Map<T, ToolOutcome>();
  for (const last of [false, true]) {
    const now = uses.filter((use) => (use.name === 'draft_schedule') === last);
    await Promise.all(now.map(async (use) => done.set(use, await dispatchTool(use.name, use.input, ctx))));
  }
  return uses.map((use) => ({ use, outcome: done.get(use)! }));
}

/**
 * Run one tool call.
 *
 * Every input is re-parsed with zod before it reaches a query, no matter what
 * `strict: true` promised — the schema is the contract, this is the guard, and
 * the guard is what stands between an anonymous visitor and the database.
 *
 * A bad input comes back as an error result the model can read and recover
 * from, not a thrown exception that kills the turn. The visitor asked a
 * question; a malformed tool call is not their problem.
 */
export async function dispatchTool(
  name: string,
  rawInput: unknown,
  ctx: ToolContext,
): Promise<ToolOutcome> {
  /**
   * The buyer's switch (ADR 0080 §5), before the input is even read. An error result rather than a
   * smaller tool list: the list is the first thing in the cached prefix and stays one frozen array.
   * `needs_account` is left to the tool — the scheduling tools already tell a signed-out visitor how
   * to sign in, in their own words.
   */
  const skill = CONSUMER_SKILL_OF_TOOL[name];
  // An agent does its own skill's work only (ADR 0120). Refused here, not left out of the list, for the same cache reason.
  if (ctx.agent && !agentMayUse(ctx.agent, name)) {
    return {
      isError: true,
      result: {
        error: `That is ${skill ? `${consumerSkill(skill).name}'s` : "another agent's"} work, not ${consumerSkill(ctx.agent).name}'s.`,
        notThisAgent: true,
        instruction:
          skill && SCHEDULING_SKILLS.has(skill)
            ? 'This agent’s work cannot be put on a schedule: say so in one sentence. Do not try another tool to do the same thing.'
            : 'Say this in one sentence and that New search can do it. Do not try another tool to do the same thing.',
      },
    };
  }
  const block = skill ? ctx.skillBlocks.get(skill) : undefined;
  if (skill && block && block !== 'needs_account') {
    // Tasks off by the buyer's own choice: the plain "email me new homes" it is most often asked for also works as an alert.
    const alertInstead = name === 'draft_task' && !ctx.agent && !ctx.skillBlocks.has('smart_alerts');
    return {
      isError: true,
      result: {
        error: consumerSkillOffMessage(skill, block),
        skillOff: true,
        instruction: alertInstead
          ? 'If new homes for one search is all they asked for, call search_listings and then draft_schedule now, which does not need Tasks. For anything more, tell the visitor this in one sentence.'
          : 'Tell the visitor this in one sentence. Do not try another tool to do the same thing.',
      },
    };
  }

  try {
    switch (name) {
      case 'resolve_location': {
        const parsed = resolveLocationInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runResolveLocation(parsed.data, ctx);
      }
      case 'search_listings': {
        const parsed = searchListingsInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runSearchListings(parsed.data, ctx);
      }
      case 'cheapest_near': {
        const parsed = cheapestNearInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runCheapestNear(parsed.data, ctx);
      }
      case 'draft_schedule': {
        const parsed = draftScheduleInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runDraftSchedule(parsed.data, ctx);
      }
      case 'cancel_schedule': {
        const parsed = cancelScheduleInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runCancelSchedule(parsed.data, ctx);
      }
      case 'watch_address': {
        const parsed = watchAddressInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runWatchAddress(parsed.data, ctx);
      }
      case 'my_watching':
        return await runOwnRecords('watching', ctx);
      case 'my_inspection_notes':
        return await runOwnRecords('inspection_notes', ctx);
      case 'my_profile':
        return await runOwnRecords('profile', ctx);
      case 'recent_sales': {
        const parsed = recentSalesInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runRecentSales(parsed.data, ctx);
      }
      case 'affordability_estimate': {
        const parsed = affordabilityInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return runAffordability(parsed.data);
      }
      case 'due_diligence': {
        const parsed = dueDiligenceInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runDueDiligence(parsed.data, ctx);
      }
      case 'renovation_plan': {
        const parsed = renovationInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runRenovation(parsed.data, ctx);
      }
      case 'suburb_profile': {
        const parsed = suburbProfileInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runSuburbProfile(parsed.data, ctx);
      }
      case 'compare_homes': {
        const parsed = compareHomesInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runCompareHomes(parsed.data, ctx);
      }
      case 'explain_home': {
        const parsed = explainHomeInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runExplainHome(parsed.data, ctx);
      }
      case 'plan_inspections': {
        const parsed = planInspectionsInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runPlanInspections(parsed.data, ctx);
      }
      case 'discover_homes': {
        const parsed = discoverHomesInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runDiscoverHomes(parsed.data, ctx);
      }
      case 'find_opportunities': {
        const parsed = findOpportunitiesInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runFindOpportunities(parsed.data, ctx);
      }
      case 'floorplan_rooms': {
        const parsed = floorplanRoomsInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runFloorplanRooms(parsed.data, ctx);
      }
      case 'land_and_zoning': {
        const parsed = landAndZoningInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runLandAndZoning(parsed.data, ctx);
      }
      case 'homes_that_look_like': {
        const parsed = homesThatLookLikeInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runHomesThatLookLike(parsed.data, ctx);
      }
      case 'draft_message': {
        const parsed = draftMessageInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runDraftMessage(parsed.data, ctx);
      }
      case 'draft_task': {
        const parsed = draftTaskInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runDraftTask(parsed.data, ctx);
      }
      case 'draft_automation': {
        const parsed = draftAutomationInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runDraftAutomation(parsed.data, ctx);
      }
      case 'nearby_places': {
        const parsed = nearbyPlacesInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runNearbyPlaces(parsed.data, ctx);
      }
      case 'get_listing': {
        const parsed = getListingInput.safeParse(rawInput);
        if (!parsed.success) return invalid(name, parsed.error);
        return await runGetListing(parsed.data, ctx);
      }
      default:
        return {
          isError: true,
          result: { error: `Unknown tool: ${name}` },
        };
    }
  } catch (err) {
    // The database was unreachable, or the geocoder was. Say so to the model so
    // it can tell the visitor, rather than letting the stream die mid-sentence.
    console.error(`[ai] tool ${name} failed`, err instanceof Error ? err.message : err);
    return {
      isError: true,
      result: {
        error: 'The property database could not be reached. Tell the visitor to try again shortly.',
      },
    };
  }
}

function invalid(name: string, error: { issues: { path: PropertyKey[]; message: string }[] }): ToolOutcome {
  return {
    isError: true,
    result: {
      error: `Invalid arguments for ${name}.`,
      issues: error.issues.slice(0, 5).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
    },
  };
}
