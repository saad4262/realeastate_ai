import { describe, expect, it } from 'vitest';
import type { ZodObject, ZodRawShape } from 'zod';
import { affordabilityInput } from './affordability-tool';
import { dueDiligenceInput } from './due-diligence-tool';
import { renovationInput } from './renovation-tool';
import { compareHomesInput, explainHomeInput, suburbProfileInput } from './research-tools';
import { planInspectionsInput } from './inspection-tools';
import { discoverHomesInput, findOpportunitiesFields } from './discovery-tools';
import { draftAutomationInput, draftMessageInput, draftTaskInput } from './acting-tools';
import { floorplanRoomsInput } from './immersive-tools';
import { landAndZoningFields } from './development-tools';
import { homesThatLookLikeFields } from './visual-tools';
import { nearbyPlacesInput } from './nearby-places-tool';
import { getListingInput } from './get-listing-tool';
import { resolveLocationInput } from './resolve-location';
import { recentSalesInput } from './recent-sales-tool';
import { searchListingsInput } from './search-listings-tool';
import { PROPERTY_CHAT_TOOLS } from './index';

/**
 * The JSON Schema shown to the model and the zod schema that guards the query
 * are written separately, on purpose — see the comment in index.ts. The cost
 * of that choice is drift, and this is what makes drift visible.
 */
const PAIRS = [
  { name: 'resolve_location', zod: resolveLocationInput },
  { name: 'search_listings', zod: searchListingsInput },
  { name: 'recent_sales', zod: recentSalesInput },
  { name: 'get_listing', zod: getListingInput },
  { name: 'affordability_estimate', zod: affordabilityInput },
  { name: 'due_diligence', zod: dueDiligenceInput },
  { name: 'renovation_plan', zod: renovationInput },
  { name: 'suburb_profile', zod: suburbProfileInput },
  { name: 'compare_homes', zod: compareHomesInput },
  { name: 'explain_home', zod: explainHomeInput },
  { name: 'plan_inspections', zod: planInspectionsInput },
  { name: 'discover_homes', zod: discoverHomesInput },
  { name: 'find_opportunities', zod: findOpportunitiesFields },
  { name: 'floorplan_rooms', zod: floorplanRoomsInput },
  { name: 'land_and_zoning', zod: landAndZoningFields },
  { name: 'homes_that_look_like', zod: homesThatLookLikeFields },
  { name: 'draft_message', zod: draftMessageInput },
  { name: 'draft_task', zod: draftTaskInput },
  { name: 'draft_automation', zod: draftAutomationInput },
  { name: 'nearby_places', zod: nearbyPlacesInput },
] as const;

function jsonSchemaOf(name: string) {
  const tool = PROPERTY_CHAT_TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`No tool definition named ${name}`);
  return tool.inputSchema as {
    properties?: Record<string, unknown>;
    required?: string[] | null;
    additionalProperties?: boolean;
  };
}

function zodShape(schema: ZodObject<ZodRawShape>) {
  const shape = schema.shape;
  const all = Object.keys(shape);
  const required = all.filter((key) => !shape[key]!.isOptional());
  return { all, required };
}

describe('tool definitions', () => {
  it.each(PAIRS)('$name — the model and the guard agree on the fields', ({ name, zod }) => {
    const json = jsonSchemaOf(name);
    const shape = zodShape(zod as unknown as ZodObject<ZodRawShape>);

    expect(Object.keys(json.properties ?? {}).sort()).toEqual(shape.all.sort());
    expect((json.required ?? []).sort()).toEqual(shape.required.sort());
  });

  it('requires channel and suburb, which is what makes the guide ask', () => {
    // Gate 1. A model that does not know whether the visitor is buying or
    // renting cannot form the call — enforced by the API, not by a prompt.
    expect(jsonSchemaOf('search_listings').required).toEqual(['channel', 'suburb']);
  });

  it('gives the model no way to name a centre, a status or a page size', () => {
    const props = Object.keys(jsonSchemaOf('search_listings').properties ?? {});
    for (const forbidden of ['lat', 'lng', 'near', 'status', 'limit', 'agencyId']) {
      expect(props).not.toContain(forbidden);
    }
  });

  it('is closed but NOT strict, so optional filters stay optional', () => {
    // strict: true made the model fill every optional field with placeholder
    // junk — keywords "-", priceTo 22 — each of which narrowed the search to
    // nothing while the visitor saw only "no matches". It also makes the API
    // refuse minimum/maximum outright. zod is the guard; this is the contract.
    for (const tool of PROPERTY_CHAT_TOOLS) {
      expect((tool as { strict?: unknown }).strict).toBeUndefined();
      expect((tool.inputSchema as { additionalProperties?: boolean }).additionalProperties).toBe(
        false,
      );
      expect(tool.description && tool.description.length).toBeGreaterThan(40);
    }
  });

  it('carries no validation keyword the API would refuse', () => {
    // With these present the whole request 400s. They live in the zod schema
    // and in the descriptions instead.
    const banned = ['minimum', 'maximum', 'minLength', 'maxLength', 'pattern'];
    for (const tool of PROPERTY_CHAT_TOOLS) {
      const props = Object.values(
        (tool.inputSchema as { properties?: Record<string, object> }).properties ?? {},
      );
      for (const prop of props) {
        for (const key of banned) expect(prop).not.toHaveProperty(key);
      }
    }
  });

  it('is frozen and stably ordered, because it is the head of the cache prefix', () => {
    // tools render before system, which renders before messages. A rebuilt or
    // reordered array costs every cache read on the route and says nothing.
    //
    // Adding a tool moves this list and resets the cache once, deliberately —
    // which is why the list is written out rather than counted. `cheapest_near`
    // went in beside search_listings because it is the other way of finding a
    // home; appending it after get_listing would have read as an afterthought
    // in the one place the model reads first.
    expect(Object.isFrozen(PROPERTY_CHAT_TOOLS)).toBe(true);
    expect(PROPERTY_CHAT_TOOLS.map((t) => t.name)).toEqual([
      'resolve_location',
      'search_listings',
      'cheapest_near',
      // Beside the other place-based reads and before the detail fetch: it is
      // another way of looking at an area, just backwards in time. Appending it
      // after get_listing would read as an afterthought in the one place the
      // model reads first. This move reset the cache once, deliberately.
      'recent_sales',
      'get_listing',
      // ADR 0080: after the detail fetch, because a price usually comes from a listing it fetched, and
      // before the scheduling pair, which acts on a search. This reset the cache once, deliberately.
      'affordability_estimate',
      // ADR 0080 C2: beside affordability — the other question about one home before buying. One cache reset.
      'due_diligence',
      // ADR 0080 C3: the third question about one home before buying. One cache reset.
      'renovation_plan',
      // ADR 0080 C5: research — a suburb, homes side by side, one home explained. One cache reset.
      'suburb_profile',
      'compare_homes',
      'explain_home',
      // ADR 0080 C6: the day of open homes, after the research that chose them. One cache reset.
      'plan_inspections',
      // ADR 0080 C7: homes they did not search for — like one, from their profile, or with a signal. One cache reset.
      'discover_homes',
      'find_opportunities',
      // ADR 0080 C9: a listing's floorplan rooms by name, video and tour — after the finders, before the acting three.
      'floorplan_rooms',
      // ADR 0080 C9: a property's zone from the state's data — beside the floorplan, before the acting three.
      'land_and_zoning',
      // ADR 0080 C9: homes whose photos look like the visitor's words or a photo — the last of the three.
      'homes_that_look_like',
      // ADR 0080 C8: the three that propose acting for the visitor — a card each, never an act. One cache reset.
      'draft_message',
      'draft_task',
      // ADR 0122: the visitor's own things, beside what acts for them. One cache reset.
      'watch_address',
      'my_watching',
      'my_inspection_notes',
      'my_profile',
      'draft_automation',
      // The scheduling pair goes at the END, after the four tools that find
      // a home. They are a different kind of thing — one acts on a search
      // that has already happened, the other on a saved search — and
      // slotting them among the finders would read as though the model
      // should reach for them while still looking.
      'draft_schedule',
      'cancel_schedule',
      // ADR 0109: last, so the list without it (Nearby AI off) is the v20 list exactly and keeps its cache.
      'nearby_places',
    ]);
  });
});
