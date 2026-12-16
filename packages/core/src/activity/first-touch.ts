import { z } from 'zod';

/**
 * ADR 0114: an ad's link, read once (pure).
 *
 * 1. `adLandingSearch`: `/?suburb=Bondi&beds=3&price_max=1200000&utm_source=facebook` opens the site's own search with
 *    those filters — the "instant personalised feed" is the search page, never a second feed. Aliases cover the
 *    usual ad-builder names. Prices are parsed to numbers here, once (#6); nothing is guessed from words.
 * 2. `firstTouchFrom`: how the browser first arrived — the utm words, whether a click id came (never the id: it is a
 *    tracking identifier of someone else's), the landing path and the referring host. Stored once per visitor.
 */

const MAX_PRICE = 100_000_000;
const PLACE = /^[\p{L}\p{M}' .-]{2,80}$/u;
const STATES = new Set(['NSW', 'VIC', 'QLD', 'SA', 'WA', 'TAS', 'NT', 'ACT']);
const TYPES = new Set(['house', 'apartment', 'unit', 'townhouse', 'villa', 'land', 'acreage', 'rural', 'retirement', 'studio', 'duplex', 'terrace']);

const first = (p: URLSearchParams, ...names: string[]) => {
  for (const n of names) {
    const v = p.get(n)?.trim();
    if (v) return v;
  }
  return null;
};

/** "1.2m", "850k", "1,200,000", "$900000" → a whole number of dollars; anything else → null. */
export function parsePrice(raw: string | null): number | null {
  if (!raw) return null;
  const m = /^\$?\s*([\d,]+(?:\.\d+)?)\s*([km])?$/i.exec(raw.trim());
  if (!m) return null;
  const n = Number(m[1]!.replace(/,/g, ''));
  const scaled = m[2]?.toLowerCase() === 'm' ? n * 1_000_000 : m[2]?.toLowerCase() === 'k' ? n * 1_000 : n;
  return Number.isFinite(scaled) && scaled > 0 && scaled <= MAX_PRICE ? Math.round(scaled) : null;
}

const count = (raw: string | null) => {
  const n = raw && /^\d{1,2}$/.test(raw) ? Number(raw) : null;
  return n !== null && n >= 1 && n <= 10 ? n : null;
};

/**
 * The `/search` query an ad's link asks for, or null when it names no filter (a bare utm link to `/` stays on the
 * guide). utm_* and click ids ride along, so the search page's beacon can record the first touch.
 */
export function adLandingSearch(p: URLSearchParams): string | null {
  const out = new URLSearchParams();
  const suburb = first(p, 'suburb', 'location', 'area');
  if (suburb && PLACE.test(suburb)) out.set('suburb', suburb);
  const state = first(p, 'state')?.toUpperCase() ?? null;
  if (state && STATES.has(state)) out.set('state', state);
  const postcode = first(p, 'postcode');
  if (postcode && /^\d{4}$/.test(postcode)) out.set('postcode', postcode);
  const beds = count(first(p, 'beds', 'bedrooms', 'min_beds'));
  if (beds) out.set('beds', String(beds));
  const baths = count(first(p, 'baths', 'bathrooms'));
  if (baths) out.set('baths', String(baths));
  const type = first(p, 'type', 'property_type')?.toLowerCase() ?? null;
  if (type && TYPES.has(type)) out.set('type', type);
  const intent = first(p, 'channel', 'intent')?.toLowerCase() ?? null;
  if (intent === 'rent' || intent === 'buy' || intent === 'sale') out.set('channel', intent === 'rent' ? 'rent' : 'sale');

  let from = parsePrice(first(p, 'priceFrom', 'price_min', 'min_price'));
  let to = parsePrice(first(p, 'priceTo', 'price_max', 'max_price'));
  const range = first(p, 'price_range', 'price');
  if (range && from === null && to === null) {
    const [a, b] = range.split(/\s*(?:-|–|to)\s*/i);
    from = parsePrice(a ?? null);
    to = parsePrice(b ?? null);
  }
  if (from !== null && to !== null && from > to) [from, to] = [to, from];
  if (from !== null) out.set('priceFrom', String(from));
  if (to !== null) out.set('priceTo', String(to));

  if (![...out.keys()].length) return null;
  for (const [k, v] of p) if (/^utm_(source|medium|campaign|content|term)$/.test(k) || k === 'gclid' || k === 'fbclid') out.set(k, v.slice(0, 200));
  return out.toString();
}

const word = z.string().trim().min(1).max(100);

/** What the browser says about its arrival. Words only; the server adds nothing to it but the time. */
export const firstTouchSchema = z
  .object({
    source: word.optional(),
    medium: word.optional(),
    campaign: word.optional(),
    content: word.optional(),
    term: word.optional(),
    clickId: z.enum(['gclid', 'fbclid']).optional(),
    landing: z.string().trim().startsWith('/').max(200).optional(),
    referrerHost: z.string().trim().toLowerCase().regex(/^[a-z0-9.-]{1,253}$/).optional(),
  })
  .strip();

export type FirstTouch = z.infer<typeof firstTouchSchema>;

/** From the page's own URL and `document.referrer`: null when it carries nothing an ad would. */
export function firstTouchFrom(url: URL, referrer: string | null): FirstTouch | null {
  const p = url.searchParams;
  const touch: FirstTouch = {};
  for (const k of ['source', 'medium', 'campaign', 'content', 'term'] as const) {
    const v = p.get(`utm_${k}`)?.trim().slice(0, 100);
    if (v) touch[k] = v;
  }
  if (p.get('gclid')) touch.clickId = 'gclid';
  else if (p.get('fbclid')) touch.clickId = 'fbclid';
  if (!Object.keys(touch).length) return null;
  touch.landing = url.pathname.slice(0, 200);
  try {
    const host = referrer ? new URL(referrer).hostname.toLowerCase() : '';
    if (host && host !== url.hostname.toLowerCase()) touch.referrerHost = host;
  } catch {
    // Not a URL: no referrer.
  }
  return firstTouchSchema.parse(touch);
}
