import { z } from 'zod';
import { MAX_FLOORPLANS, parseMediaLink } from '../media/links';
import { LAND_UNITS, listingDraftSchema, propertyDraftSchema, propertyTypeLabel, propertyTypeSchema, soldDetailsSchema, soldListingDraftSchema } from '../listings/listing-schema';
import { localInputToInstant } from '../time/local-input';
import { parseOpenHomesCell } from '../inspections/open-home-rules';
import { stateTimeZone } from '../inspections/plan';

/**
 * The import's columns (ADR 0029 "The CSV template", docs/import/listings-template.csv),
 * derived from the console's own listing contract — and the one place a row's
 * cells become a property draft, a listing draft, a status and its extras.
 * Every check here is the form's own schema; nothing is parsed at query time.
 */

export const IMPORT_FIELDS = [
  'external_id', 'unit', 'street_number', 'street', 'suburb', 'state', 'postcode', 'property_type',
  'bedrooms', 'bathrooms', 'car_spaces', 'land_area_sqm', 'building_area_sqm', 'year_built',
  'channel', 'status', 'headline', 'description', 'price_display', 'price_from', 'price_to', 'rent_pw',
  'available_from', 'auction_at', 'listed_on', 'sold_price', 'sold_date', 'agent_emails', 'photo_urls',
  // ADR 0080, C9 Immersive: floorplan images, fetched like photos; video and tour links, on the allowlist.
  'floorplan_urls', 'video_url', 'tour_url',
  // ADR 0081: open-home times, on the property's clock.
  'open_homes',
  // ADR 0138: who sold a past sale, by name, when they have no account here. Last, so exports keep their column order.
  'agent_name',
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

/**
 * Columns a file must have before it can be checked. Only the address: every agency's export is different, and a
 * past-sales file has no channel, status or headline column at all. Each row still answers for what it needs — a
 * live row its channel and its price, a past sale its street, price and date (normalizeRow) — and a blank status
 * or headline is filled from facts on the row, never guessed.
 */
export const REQUIRED_FIELDS: readonly ImportField[] = ['suburb', 'state', 'postcode'];

export const FIELD_LABELS: Record<ImportField, string> = {
  external_id: 'Your listing id', unit: 'Unit', street_number: 'Street number', street: 'Street', suburb: 'Suburb',
  state: 'State', postcode: 'Postcode', property_type: 'Property type', bedrooms: 'Bedrooms', bathrooms: 'Bathrooms',
  car_spaces: 'Car spaces', land_area_sqm: 'Land (m²)', building_area_sqm: 'Building (m²)', year_built: 'Year built',
  channel: 'Sale or rent', status: 'Status', headline: 'Headline', description: 'Description', price_display: 'Price text',
  price_from: 'Price from', price_to: 'Price to', rent_pw: 'Rent per week', available_from: 'Available from',
  auction_at: 'Auction', listed_on: 'Listed on', sold_price: 'Sold price', sold_date: 'Sold date',
  agent_emails: 'Agent emails', photo_urls: 'Photo links',
  floorplan_urls: 'Floorplan links', video_url: 'Video link', tour_url: '3D tour link',
  open_homes: 'Open homes',
  agent_name: 'Agent name (past sale)',
};

/** Our field → the file's column index, or null when the file has no such column. */
export type ImportMapping = Partial<Record<ImportField, number | null>>;

const SYNONYMS: Record<string, ImportField> = {
  id: 'external_id', listing_id: 'external_id', ref: 'external_id', reference: 'external_id',
  unit_number: 'unit', number: 'street_number', street_no: 'street_number', street_name: 'street', address: 'street',
  type: 'property_type', beds: 'bedrooms', baths: 'bathrooms', cars: 'car_spaces', parking: 'car_spaces', car_parks: 'car_spaces',
  land: 'land_area_sqm', land_size: 'land_area_sqm', building_size: 'building_area_sqm', title: 'headline',
  price: 'price_display', price_text: 'price_display', rent: 'rent_pw', weekly_rent: 'rent_pw', auction: 'auction_at',
  listed: 'listed_on', date_listed: 'listed_on', agents: 'agent_emails', agent: 'agent_emails', agent_email: 'agent_emails',
  photos: 'photo_urls', images: 'photo_urls', photo_links: 'photo_urls',
  inspections: 'open_homes', inspection_times: 'open_homes', open_home: 'open_homes', open_home_times: 'open_homes',
  floorplan: 'floorplan_urls', floorplans: 'floorplan_urls', floor_plan: 'floorplan_urls', floor_plans: 'floorplan_urls',
  sold_by: 'agent_name', selling_agent: 'agent_name', sales_agent: 'agent_name', agent_full_name: 'agent_name',
  video: 'video_url', video_link: 'video_url', youtube: 'video_url', tour: 'tour_url', virtual_tour: 'tour_url', '3d_tour': 'tour_url', matterport: 'tour_url',
};

const key = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/** A first guess at the mapping from the header row (the template's own names, then common synonyms). */
export function autoMap(headers: readonly string[]): ImportMapping {
  const out: ImportMapping = {};
  headers.forEach((h, i) => {
    const k = key(h);
    const field = (IMPORT_FIELDS as readonly string[]).includes(k) ? (k as ImportField) : SYNONYMS[k];
    if (field && out[field] === undefined) out[field] = i;
  });
  for (const f of IMPORT_FIELDS) if (out[f] === undefined) out[f] = null;
  return out;
}

export const importMappingSchema = z.record(z.enum(IMPORT_FIELDS), z.number().int().min(0).max(500).nullable());

export const IMPORT_STATUSES = ['live', 'under_offer', 'sold', 'withdrawn', 'draft'] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

/** What a valid row becomes. Stored as `normalized`; the import writes exactly this. */
export type NormalizedRow = {
  externalId: string | null;
  /** Input shapes as JSON (dates are ISO strings); createListing parses them again with the form's schemas. */
  property: z.input<typeof propertyDraftSchema>;
  listing: Omit<z.input<typeof listingDraftSchema>, 'availableFrom' | 'auctionDate'> & { availableFrom?: string; auctionDate?: string };
  status: ImportStatus;
  sold: { soldPrice: number; soldDate: string } | null;
  agentEmails: string[];
  /** ADR 0138: a past sale's agent by name, used only when no agent email matches a member. Absent on rows parsed before it. */
  agentName?: string | null;
  photoUrls: string[];
  /** C9: floorplan image links (fetched like photos) and video / tour links (allowlist, stored as provider:id). Absent on rows parsed before C9. */
  floorplanUrls?: string[];
  mediaLinks?: string[];
  /** ADR 0081: as instants, read on the property's clock. Absent on rows parsed before it. */
  openHomes?: { startsAt: string; endsAt: string }[];
  listedOn: string | null;
};

export type CellError = { column: string; message: string };

/** "$850,000" and "850000" → 850000; "$1.2m", "850k", "Offers over" → error. Never guessed. */
export function parseMoney(v: string): number | null | 'invalid' {
  const t = v.trim();
  if (!t) return null;
  const bare = t.replace(/^\$/, '').replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(bare)) return 'invalid';
  return Number(bare);
}

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
/** Australian day-first dates: 2/3/2019, 02/03/2019, 02-03-2019, 02.03.2019. Never month-first. */
const dayFirstDate = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/;

/**
 * A file's date as YYYY-MM-DD, or null when it is not one. ISO as written, or day-first as Australian agencies
 * export it. A day that does not exist (31/02) is refused rather than rolled into March.
 */
export function parseImportDate(v: string): string | null {
  const t = v.trim();
  let y: number, m: number, d: number;
  const dmy = dayFirstDate.exec(t);
  if (isoDate.test(t)) [y, m, d] = t.split('-').map(Number) as [number, number, number];
  else if (dmy) [d, m, y] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])];
  else return null;
  const at = new Date(Date.UTC(y, m - 1, d));
  if (at.getUTCFullYear() !== y || at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) return null;
  return at.toISOString().slice(0, 10);
}

/** The words agencies' exports use for sale and rent. A word not here is an error, never a guess. */
const CHANNEL_WORDS: Record<string, 'sale' | 'rent'> = {
  sale: 'sale', sales: 'sale', for_sale: 'sale', buy: 'sale', selling: 'sale', residential_sale: 'sale', sold: 'sale',
  rent: 'rent', rental: 'rent', rentals: 'rent', for_rent: 'rent', lease: 'rent', for_lease: 'rent', leasing: 'rent', residential_lease: 'rent',
};

/** The same for status. "Leased" is not here on purpose: a finished lease has no status yet (only sales do). */
const STATUS_WORDS: Record<string, ImportStatus> = {
  live: 'live', active: 'live', current: 'live', available: 'live', listed: 'live', on_market: 'live', for_sale: 'live', for_lease: 'live',
  under_offer: 'under_offer', under_contract: 'under_offer', contract: 'under_offer', offer: 'under_offer', conditional: 'under_offer',
  sold: 'sold', settled: 'sold',
  withdrawn: 'withdrawn', off_market: 'withdrawn', offmarket: 'withdrawn', expired: 'withdrawn', inactive: 'withdrawn',
  draft: 'draft',
};
const word = (v: string) => v.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/** A land size with its unit, as files write it: "450", "450 m²", "450sqm", "2.5 ha", "3 acres". Always m² out. */
export function parseLandArea(v: string): number | 'invalid' | undefined {
  const t = v.trim().toLowerCase().replace(/,/g, '');
  if (!t) return undefined;
  const m = /^(\d+(?:\.\d+)?)\s*(m2|m²|sqm|sq m|square metres|square meters|ha|hectares?|ac|acres?)?$/.exec(t);
  if (!m) return 'invalid';
  const unit = m[2] ?? 'm2';
  const factor = unit.startsWith('h') ? LAND_UNITS.ha : unit.startsWith('ac') ? LAND_UNITS.acres : 1;
  return Math.round(Number(m[1]) * factor * 100) / 100;
}

/** A headline for a row that came without one, from facts on the row: the street address, else "House in Pakenham". */
export function headlineFromAddress(p: { unit?: string; streetNumber?: string; street?: string; suburb: string; propertyType?: string }): string {
  const street = [p.streetNumber, p.street].filter(Boolean).join(' ').trim();
  if (street) return `${p.unit ? `${p.unit}/` : ''}${street}, ${p.suburb}`;
  return `${p.propertyType ? propertyTypeLabel(p.propertyType) : 'Property'} in ${p.suburb}`;
}

/**
 * One row's cells → a NormalizedRow, or the reasons it cannot be one. Every
 * problem is reported at once, in plain words, against the column it is in.
 */
export function normalizeRow(
  cells: readonly string[],
  mapping: ImportMapping,
  timeZone: string,
  /** pastSaleWithoutPrice: this import writes sold rows straight to `sold` (an owner or admin's, mode `live`). */
  opts: { pastSaleWithoutPrice?: boolean } = {},
): { row: NormalizedRow | null; errors: CellError[]; warnings: CellError[] } {
  const errors: CellError[] = [];
  const get = (f: ImportField) => {
    const i = mapping[f];
    return i === null || i === undefined ? '' : (cells[i] ?? '').trim();
  };
  const err = (f: ImportField, message: string) => errors.push({ column: FIELD_LABELS[f], message });
  const num = (f: ImportField) => {
    const v = get(f);
    if (!v) return undefined;
    const n = Number(v.replace(/,/g, ''));
    if (!Number.isFinite(n)) {
      err(f, `“${v}” is not a number`);
      return undefined;
    }
    return n;
  };
  const money = (f: ImportField) => {
    const p = parseMoney(get(f));
    if (p === 'invalid') {
      err(f, `“${get(f)}” — write whole dollars like 850000 (put text such as “Offers over” in Price text)`);
      return undefined;
    }
    return p ?? undefined;
  };
  const date = (f: ImportField) => {
    const v = get(f);
    if (!v) return undefined;
    const iso = parseImportDate(v);
    if (!iso) err(f, `“${v}” — write the date as DD/MM/YYYY or YYYY-MM-DD, e.g. 14/11/2026`);
    return iso ?? undefined;
  };

  for (const f of REQUIRED_FIELDS) if (!get(f)) err(f, 'is required');

  // Status: the file's word, mapped; blank is a past sale when the row carries a sale, else a draft (nothing goes
  // public by accident). "Leased" has no status yet, so it is named rather than turned into something else.
  const statusCell = get('status');
  const statusWord = word(statusCell);
  const isPastSale = !statusCell && Boolean(get('sold_price') || get('sold_date'));
  const status: ImportStatus | null = statusCell ? (STATUS_WORDS[statusWord] ?? null) : isPastSale ? 'sold' : 'draft';
  if (statusCell && !status) {
    err('status', statusWord === 'leased' ? 'a finished lease cannot be imported yet — leave the row out' : `“${statusCell}” — use live, under_offer, sold, withdrawn or draft`);
  }

  // Channel: the file's word, mapped. A sale on file is a sale; a live row must say which it is.
  const channelCell = get('channel');
  const mappedChannel = channelCell ? CHANNEL_WORDS[word(channelCell)] : undefined;
  if (channelCell && !mappedChannel) err('channel', `“${channelCell}” — use sale or rent`);
  if (!channelCell && status !== 'sold') err('channel', 'is required — write sale or rent');
  const channel = mappedChannel ?? 'sale';
  if (status === 'sold' && channel === 'rent') err('status', 'a rental cannot be sold — use sale as the channel, or leave the row out');

  let propertyType: string | undefined;
  if (get('property_type')) {
    const pt = propertyTypeSchema.safeParse(get('property_type'));
    if (pt.success) propertyType = pt.data;
    else err('property_type', `“${get('property_type')}” is not one of the property types`);
  }

  const landParsed = parseLandArea(get('land_area_sqm'));
  if (landParsed === 'invalid') err('land_area_sqm', `“${get('land_area_sqm')}” — write a number, in m² unless it says ha or acres (e.g. 450, 2.5 ha, 3 acres)`);
  const land = landParsed === 'invalid' ? undefined : landParsed;

  const property = {
    ...(get('unit') ? { unit: get('unit') } : {}),
    ...(get('street_number') ? { streetNumber: get('street_number') } : {}),
    ...(get('street') ? { street: get('street') } : {}),
    suburb: get('suburb'),
    state: get('state').toUpperCase(),
    postcode: get('postcode'),
    ...(propertyType ? { propertyType } : {}),
    ...(num('bedrooms') !== undefined ? { bedrooms: num('bedrooms') } : {}),
    ...(num('bathrooms') !== undefined ? { bathrooms: num('bathrooms') } : {}),
    ...(num('car_spaces') !== undefined ? { carSpaces: num('car_spaces') } : {}),
    ...(land !== undefined ? { landAreaSqm: land } : {}),
    ...(num('building_area_sqm') !== undefined ? { buildingAreaSqm: num('building_area_sqm') } : {}),
    ...(num('year_built') !== undefined ? { yearBuilt: num('year_built') } : {}),
  };
  const auctionRaw = get('auction_at');
  let auctionDate: string | undefined;
  if (auctionRaw) {
    // ADR 0081: on the property's clock; the file's zone only when the state is missing (a row refused anyway).
    const auctionZone = get('state') ? stateTimeZone(get('state')) : timeZone;
    // A date (either way round parseImportDate takes) and a 24-hour time.
    const parts = /^(\S+)[ T](\d{1,2}):(\d{2})$/.exec(auctionRaw);
    const day = parts ? parseImportDate(parts[1]!) : null;
    const at = parts && day ? localInputToInstant(`${day}T${parts[2]!.padStart(2, '0')}:${parts[3]}`, auctionZone) : null;
    if (at) auctionDate = at.toISOString();
    else err('auction_at', `“${auctionRaw}” — write the day and a 24-hour time, e.g. 14/11/2026 11:00`);
    // As on the listing's Inspections & Auction tab: a rental is leased, not auctioned.
    if (at && channel === 'rent') err('auction_at', 'a rental is leased, not auctioned — leave Auction empty on a rent row');
  }
  const listing = {
    channel,
    // A blank headline is the address (or "House in Pakenham"), never left empty and never written for them.
    headline: get('headline') || (get('suburb') ? headlineFromAddress({ ...property, suburb: property.suburb }) : ''),
    ...(get('description') ? { description: get('description') } : {}),
    ...(get('price_display') ? { priceDisplay: get('price_display') } : {}),
    ...(money('price_from') !== undefined ? { priceFrom: money('price_from') } : {}),
    ...(money('price_to') !== undefined ? { priceTo: money('price_to') } : {}),
    ...(money('rent_pw') !== undefined ? { rentPw: money('rent_pw') } : {}),
    ...(date('available_from') ? { availableFrom: date('available_from') } : {}),
    ...(auctionDate ? { auctionDate } : {}),
  };

  // The form's own rules, word for word.
  const p = propertyDraftSchema.safeParse(property);
  if (!p.success) for (const i of p.error.issues) errors.push({ column: String(i.path[0] ?? 'Address'), message: i.message });
  // A past sale an owner or admin imports straight to `sold` needs no asking price: its sold price is its price.
  // Anywhere else (an agent's import goes to approval first) it is an ad, and an ad says something about price.
  const asSale = status === 'sold' && opts.pastSaleWithoutPrice === true;
  const l = (asSale ? soldListingDraftSchema : listingDraftSchema).safeParse(listing);
  if (!l.success) for (const i of l.error.issues) errors.push({ column: String(i.path[0] ?? 'Listing'), message: i.message });
  if (!get('street') && get('street_number')) err('street', 'is required when there is a street number');
  if (!get('street') && status === 'sold') err('street', 'is required for a past sale');

  let sold: NormalizedRow['sold'] = null;
  const soldPrice = money('sold_price');
  const soldDate = date('sold_date');
  if (status === 'sold') {
    const s = soldDetailsSchema.safeParse({ soldPrice, soldDate });
    if (!s.success) for (const i of s.error.issues) err(i.path[0] === 'soldDate' ? 'sold_date' : 'sold_price', i.message);
    else sold = { soldPrice: s.data.soldPrice, soldDate: s.data.soldDate.toISOString() };
  } else if (soldPrice !== undefined || soldDate) {
    err('sold_price', 'a sold price or date only belongs on a row whose status is sold');
  }

  const agentEmails = get('agent_emails')
    .split(';')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  for (const e of agentEmails) if (!z.string().email().safeParse(e).success) err('agent_emails', `“${e}” is not an email address`);
  if (agentEmails.length > 10) err('agent_emails', 'at most 10 agents');
  const agentName = get('agent_name').trim() || null;
  if (agentName && status !== 'sold') err('agent_name', 'an agent name only belongs on a row whose status is sold');
  if (agentName && agentName.length > 120) err('agent_name', 'at most 120 characters');

  const photoUrls = get('photo_urls')
    .split('|')
    .map((u) => u.trim())
    .filter(Boolean);
  for (const u of photoUrls) {
    let ok = false;
    try {
      ok = ['http:', 'https:'].includes(new URL(u).protocol);
    } catch {
      ok = false;
    }
    if (!ok) err('photo_urls', `“${u.slice(0, 80)}” is not a web link`);
  }
  if (photoUrls.length > 30) err('photo_urls', 'at most 30 photos per listing');

  const floorplanUrls = get('floorplan_urls')
    .split('|')
    .map((u) => u.trim())
    .filter(Boolean);
  for (const u of floorplanUrls) {
    let ok = false;
    try {
      ok = ['http:', 'https:'].includes(new URL(u).protocol);
    } catch {
      ok = false;
    }
    if (!ok) err('floorplan_urls', `“${u.slice(0, 80)}” is not a web link`);
  }
  if (floorplanUrls.length > MAX_FLOORPLANS) err('floorplan_urls', `at most ${MAX_FLOORPLANS} floorplans per listing`);
  const mediaLinks: string[] = [];
  for (const [field, kind] of [['video_url', 'video'], ['tour_url', 'tour']] as const) {
    const raw = get(field).trim();
    if (!raw) continue;
    const link = parseMediaLink(raw);
    if (!link || link.kind !== kind) err(field, kind === 'video' ? 'use a YouTube or Vimeo link' : 'use a Matterport 3D tour link');
    else mediaLinks.push(raw);
  }

  const listedOn = date('listed_on') ?? null;
  const externalId = get('external_id').slice(0, 120) || null;

  // ADR 0081: a time it cannot read is a warning; the listing still imports.
  const openHomes = parseOpenHomesCell(get('open_homes'), get('state'));
  const warnings: CellError[] = openHomes.problems.map((message) => ({ column: FIELD_LABELS.open_homes, message }));

  if (errors.length || !status) return { row: null, errors, warnings: [] };
  return {
    // Validated above by the form's own schemas; kept in input form (it is JSON, and createListing parses it again).
    row: { externalId, property: property as NormalizedRow['property'], listing, status, sold, agentEmails, agentName, photoUrls, floorplanUrls, mediaLinks, openHomes: openHomes.slots, listedOn },
    errors: [],
    warnings,
  };
}
