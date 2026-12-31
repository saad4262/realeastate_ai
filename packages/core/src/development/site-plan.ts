import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@repo/db';

/**
 * The site plan (ADR 0149): the lot boundary from the state's cadastre, asked live by map point (a network call —
 * callers make it before any transaction, and the web keeps the answer 30 days per point), and the house outline from
 * `building_footprint`. What the state sends is checked against the shape it publishes before it is drawn; anything
 * else is "unavailable", never a guess. Every number is PostGIS's. Where no state source is open for reuse (WA's is
 * non-commercial; SA, TAS, ACT, NT unchecked) or no lot is under the point, the building outline alone is drawn.
 */

export type SitePlanState = 'NSW' | 'VIC' | 'QLD';
export type SitePlanSource = { name: string; licence: string; url: string };

export const LOT_SOURCES: Record<SitePlanState, SitePlanSource> = {
  NSW: { name: 'NSW Spatial Services — NSW Cadastre', licence: 'CC BY', url: 'https://data.nsw.gov.au/data/dataset/nsw-cadastre-web-service' },
  VIC: { name: 'Vicmap Property (Department of Transport and Planning)', licence: 'CC BY 4.0', url: 'https://discover.data.vic.gov.au/dataset/vicmap-property-parcel-polygon-with-parcel-detail' },
  QLD: { name: 'Queensland Government — Cadastral data', licence: 'CC BY 4.0', url: 'https://www.data.qld.gov.au/dataset/cadastral-data-queensland-series' },
};

export const FOOTPRINT_SOURCE: SitePlanSource = {
  name: 'Microsoft Global ML Building Footprints',
  licence: 'ODbL',
  url: 'https://github.com/microsoft/GlobalMLBuildingFootprints',
};

export function hasSitePlanSource(state: string): state is SitePlanState {
  return Object.hasOwn(LOT_SOURCES, state);
}

type Ring = [number, number][];
/** A lot as GeoJSON: one polygon, or several when the lot is in parts. */
export type LotGeometry = { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };
export type Lot = { ref: string | null; geometry: LotGeometry };

export type LotAnswer =
  | { status: 'found'; lot: Lot }
  | { status: 'none_here' }
  | { status: 'no_source' }
  | { status: 'no_point' }
  | { status: 'unavailable' };

export type LotFetch = (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<Response>;

const TIMEOUT_MS = 8_000;
/** A house lot has tens of points; a big rural one a few thousand. More is not a lot we can draw. */
const MAX_POINTS = 5_000;

function point(lat: number, lng: number): { lat: string; lng: string } | null {
  // Australia and its islands, generously: a point outside is not a property we hold.
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -44.5 || lat > -9 || lng < 112 || lng > 154.5) return null;
  return { lat: lat.toFixed(6), lng: lng.toFixed(6) };
}

/** NSW Cadastre, layer 9 "Lot": the lot under the point, as GeoJSON in WGS84. Fixed host; only the point varies. */
export function nswLotUrl(lat: number, lng: number): string | null {
  const p = point(lat, lng);
  if (!p) return null;
  const q = new URLSearchParams({
    geometry: `${p.lng},${p.lat}`,
    geometryType: 'esriGeometryPoint',
    inSR: '4326',
    outSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: 'lotidstring',
    returnGeometry: 'true',
    f: 'geojson',
  });
  return `https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Cadastre/MapServer/9/query?${q}`;
}

/** Vicmap Property's parcel polygon with its lot/plan, the one under the point. */
export function vicLotUrl(lat: number, lng: number): string | null {
  const p = point(lat, lng);
  if (!p) return null;
  const q = new URLSearchParams({
    service: 'WFS',
    version: '2.0.0',
    request: 'GetFeature',
    typeNames: 'open-data-platform:v_parcel_mp',
    outputFormat: 'application/json',
    srsName: 'EPSG:4326',
    propertyName: 'geom,parcel_lot_number,parcel_plan_number',
    cql_filter: `INTERSECTS(geom,SRID=4326;POINT(${p.lng} ${p.lat}))`,
    count: '2',
  });
  return `https://opendata.maps.vic.gov.au/geoserver/wfs?${q}`;
}

/** Queensland's cadastral parcels (layer 4): only a base lot under the point — a road or easement parcel is not a lot. */
export function qldLotUrl(lat: number, lng: number): string | null {
  const p = point(lat, lng);
  if (!p) return null;
  const q = new URLSearchParams({
    where: "parcel_typ='Lot Type Parcel' AND cover_typ='Base'",
    geometry: `${p.lng},${p.lat}`,
    geometryType: 'esriGeometryPoint',
    inSR: '4326',
    outSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: 'lot,plan',
    returnGeometry: 'true',
    f: 'geojson',
  });
  return `https://spatial-gis.information.qld.gov.au/arcgis/rest/services/PlanningCadastre/LandParcelPropertyFramework/MapServer/4/query?${q}`;
}

const LOT_URL: Record<SitePlanState, (lat: number, lng: number) => string | null> = { NSW: nswLotUrl, VIC: vicLotUrl, QLD: qldLotUrl };

/** A ring of [lng, lat] pairs inside Australia, closed, with at least 4 points; else null. */
function ring(v: unknown, budget: { left: number }): Ring | null {
  if (!Array.isArray(v) || v.length < 4) return null;
  budget.left -= v.length;
  if (budget.left < 0) return null;
  const out: Ring = [];
  for (const p of v) {
    if (!Array.isArray(p) || p.length < 2 || typeof p[0] !== 'number' || typeof p[1] !== 'number' || !point(p[1], p[0])) return null;
    out.push([p[0], p[1]]);
  }
  const [a, z] = [out[0]!, out.at(-1)!];
  return a[0] === z[0] && a[1] === z[1] ? out : null;
}

/** A GeoJSON polygon or multipolygon, every point checked; else null. Pure. */
export function lotGeometry(g: unknown): LotGeometry | null {
  const geo = g as { type?: unknown; coordinates?: unknown } | null;
  const budget = { left: MAX_POINTS };
  const polygon = (v: unknown): Ring[] | null => {
    if (!Array.isArray(v) || !v.length) return null;
    const rings = v.map((r) => ring(r, budget));
    return rings.every((r): r is Ring => r !== null) ? rings : null;
  };
  if (geo?.type === 'Polygon') {
    const p = polygon(geo.coordinates);
    return p ? { type: 'Polygon', coordinates: p } : null;
  }
  if (geo?.type === 'MultiPolygon' && Array.isArray(geo.coordinates) && geo.coordinates.length) {
    const ps = geo.coordinates.map(polygon);
    return ps.every((p): p is Ring[] => p !== null) ? { type: 'MultiPolygon', coordinates: ps } : null;
  }
  return null;
}

const PART = /^[A-Za-z0-9]{1,12}$/;

/** "15//DP1016300" → "Lot 15 DP1016300"; "3/2/DP123" → "Lot 3 Section 2 DP123"; "//SP94346" → "SP94346". */
export function nswLotRef(id: unknown): string | null {
  if (typeof id !== 'string') return null;
  const [lot = '', section = '', plan = ''] = id.split('/');
  if (!PART.test(plan) || (lot && !PART.test(lot)) || (section && !PART.test(section))) return null;
  return [lot && `Lot ${lot}`, section && `Section ${section}`, plan].filter(Boolean).join(' ');
}

function lotPlanRef(lot: unknown, plan: unknown): string | null {
  if (typeof plan !== 'string' || !PART.test(plan)) return null;
  return typeof lot === 'string' && PART.test(lot) ? `Lot ${lot} ${plan}` : plan;
}

/** The state's answer → the lot, null for none here, or undefined when it is not the shape the state sends. Pure. */
export function parseLot(state: SitePlanState, json: unknown): Lot | null | undefined {
  const doc = json as { type?: unknown; error?: unknown; features?: unknown } | null;
  if (!doc || doc.error || doc.type !== 'FeatureCollection' || !Array.isArray(doc.features)) return undefined;
  const f = doc.features[0] as { geometry?: unknown; properties?: Record<string, unknown> } | undefined;
  if (!f) return null;
  const geometry = lotGeometry(f.geometry);
  if (!geometry) return undefined;
  const p = f.properties ?? {};
  const ref = state === 'NSW' ? nswLotRef(p.lotidstring) : state === 'VIC' ? lotPlanRef(p.parcel_lot_number, p.parcel_plan_number) : lotPlanRef(p.lot, p.plan);
  return { ref, geometry };
}

/** The lot under a map point, from its state's cadastre. `unavailable` must not be kept by a cache. */
export async function lotAt(state: string, at: { lat: number; lng: number } | null, deps: { fetch?: LotFetch } = {}): Promise<LotAnswer> {
  if (!hasSitePlanSource(state)) return { status: 'no_source' };
  if (!at) return { status: 'no_point' };
  const url = LOT_URL[state](at.lat, at.lng);
  if (!url) return { status: 'no_point' };
  const fetchImpl = deps.fetch ?? ((u, init) => fetch(u, init));
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
    if (!res.ok) return { status: 'unavailable' };
    const lot = parseLot(state, await res.json());
    if (lot === undefined) return { status: 'unavailable' };
    return lot ? { status: 'found', lot } : { status: 'none_here' };
  } catch {
    return { status: 'unavailable' };
  }
}

export type SiteSide = { lat: number; lng: number; metres: number };
export type SiteFigures = {
  landSqm: number;
  /** Null when no outline is loaded for this lot. */
  buildingSqm: number | null;
  coveragePct: number | null;
  /** The outer boundary's sides of 3 m or more, each at its midpoint. */
  sides: SiteSide[];
  /** The house outlines clipped to the lot (a terrace row drawn as one building keeps only this lot's part). */
  buildings: LotGeometry[];
};

/**
 * The lot's numbers and the outlines inside it, in one query: areas on the geography (square metres on the
 * ellipsoid), sides from the largest part's outer ring simplified to ~0.5 m so a straight fence drawn in many
 * points reads as one side. An outline counts for the part of it inside the lot, when that part is 10 m² or more —
 * a neighbour's roof drawn a metre over the fence is a sliver, not a building on this lot.
 */
export async function siteFigures(db: DbOrTx, lot: Lot): Promise<SiteFigures> {
  const rows = (await db.execute<{ land: number; building: number | null; coverage: number | null; sides: SiteSide[]; buildings: SiteFigures['buildings'] }>(sql`
    with lot as (select ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(lot.geometry)}), 4326)) as g),
    outer_ring as (
      select ST_SimplifyPreserveTopology(ST_ExteriorRing(d.geom), 0.000005) as r
      from lot, ST_Dump(lot.g) d order by ST_Area(d.geom) desc limit 1),
    side as (select (ST_DumpSegments(r)).geom as s from outer_ring),
    part as (
      select ST_CollectionExtract(ST_Intersection(ST_MakeValid(b.geom), lot.g), 3) as geom
      from building_footprint b, lot where b.geom && lot.g and ST_Intersects(b.geom, lot.g)),
    house as (select geom from part where not ST_IsEmpty(geom) and ST_Area(geom::geography) >= 10)
    select round(ST_Area(lot.g::geography))::int as land,
           (select round(sum(ST_Area(geom::geography)))::int from house) as building,
           (select round(100 * sum(ST_Area(geom::geography)) / nullif(ST_Area(lot.g::geography), 0))::int from house) as coverage,
           coalesce((select json_agg(json_build_object(
                       'lng', ST_X(ST_LineInterpolatePoint(s, 0.5)), 'lat', ST_Y(ST_LineInterpolatePoint(s, 0.5)),
                       'metres', round(ST_Length(s::geography)::numeric, 1)))
                     from side where ST_Length(s::geography) >= 3), '[]') as sides,
           coalesce((select json_agg(ST_AsGeoJSON(geom, 7)::json) from house), '[]') as buildings
    from lot`)) as unknown as { land: number; building: number | null; coverage: number | null; sides: SiteSide[]; buildings: SiteFigures['buildings'] }[];
  const r = rows[0]!;
  return { landSqm: r.land, buildingSqm: r.building, coveragePct: r.coverage, sides: r.sides.map((s) => ({ ...s, metres: Number(s.metres) })), buildings: r.buildings };
}

/**
 * The building outline alone, for a point with no lot to draw: the outline under the point, else the nearest within
 * 25 m (a map pin often sits on the driveway). Null when there is none. One query, numbers from PostGIS.
 */
export async function buildingAt(db: DbOrTx, at: { lat: number; lng: number }): Promise<(Omit<SiteFigures, 'landSqm' | 'coveragePct' | 'buildingSqm'> & { geometry: LotGeometry; buildingSqm: number }) | null> {
  const rows = (await db.execute<{ geometry: LotGeometry; building: number; sides: SiteSide[] }>(sql`
    with pt as (select ST_SetSRID(ST_MakePoint(${at.lng}, ${at.lat}), 4326) as g),
    b as (
      select ST_MakeValid(f.geom) as geom from building_footprint f, pt
      -- the box (about 30-45 m) lets the GiST index answer; the geography distance then decides.
      where f.geom && ST_Expand(pt.g, 0.0004) and ST_DWithin(f.geom::geography, pt.g::geography, 25)
      order by ST_Distance(f.geom::geography, pt.g::geography), ST_Area(f.geom::geography) desc limit 1),
    outer_ring as (select ST_SimplifyPreserveTopology(ST_ExteriorRing(d.geom), 0.000005) as r from b, ST_Dump(b.geom) d order by ST_Area(d.geom) desc limit 1),
    side as (select (ST_DumpSegments(r)).geom as s from outer_ring)
    select ST_AsGeoJSON(b.geom, 7)::json as geometry,
           round(ST_Area(b.geom::geography))::int as building,
           coalesce((select json_agg(json_build_object(
                       'lng', ST_X(ST_LineInterpolatePoint(s, 0.5)), 'lat', ST_Y(ST_LineInterpolatePoint(s, 0.5)),
                       'metres', round(ST_Length(s::geography)::numeric, 1)))
                     from side where ST_Length(s::geography) >= 3), '[]') as sides
    from b`)) as unknown as { geometry: LotGeometry; building: number; sides: SiteSide[] }[];
  const r = rows[0];
  if (!r) return null;
  return { geometry: r.geometry, buildingSqm: r.building, sides: r.sides.map((s) => ({ ...s, metres: Number(s.metres) })), buildings: [r.geometry] };
}

/**
 * What the page draws. With a lot: `geometry` is the lot and every figure is there. Building only (`source` null):
 * `geometry` is the building's outline, which frames the drawing; land and coverage are null.
 */
export type SitePlan = Omit<Lot, 'ref'> &
  Omit<SiteFigures, 'landSqm'> & { ref: string | null; landSqm: number | null; state: string; source: SitePlanSource | null; footprintSource: SitePlanSource };

/** Longest sides first; a label that would sit on one already placed (a 60 × 22 chip) is left out. Pure. */
function placeLabels(all: { x: number; y: number; text: string; metres: number }[]) {
  const kept: { x: number; y: number; text: string }[] = [];
  for (const l of [...all].sort((p, q) => q.metres - p.metres)) {
    if (kept.every((k) => Math.abs(k.x - l.x) >= 62 || Math.abs(k.y - l.y) >= 24)) kept.push({ x: l.x, y: l.y, text: l.text });
  }
  return kept;
}

/** The SVG the Plan view draws, in a square of `size` units: north up, the lot fitted inside a margin for labels. Pure. */
export function drawSitePlan(plan: Pick<SitePlan, 'geometry' | 'buildings' | 'sides'>, size = 600, margin = 64) {
  const polys = plan.geometry.type === 'Polygon' ? [plan.geometry.coordinates] : plan.geometry.coordinates;
  const all = polys.flat(2);
  const lat0 = (Math.min(...all.map((p) => p[1])) + Math.max(...all.map((p) => p[1]))) / 2;
  const k = Math.cos((lat0 * Math.PI) / 180);
  // Equirectangular around the lot: true to well under a centimetre across a house block.
  const xs = all.map((p) => p[0] * k);
  const ys = all.map((p) => -p[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const span = Math.max(Math.max(...xs) - x0, Math.max(...ys) - y0) || 1;
  const scale = (size - 2 * margin) / span;
  const ox = margin + (size - 2 * margin - (Math.max(...xs) - x0) * scale) / 2;
  const oy = margin + (size - 2 * margin - (Math.max(...ys) - y0) * scale) / 2;
  const at = ([lng, lat]: [number, number]): [number, number] => [ox + (lng * k - x0) * scale, oy + (-lat - y0) * scale];
  const path = (rings: Ring[]) => rings.map((r) => `M${r.map((p) => at(p).map((n) => n.toFixed(1)).join(',')).join('L')}Z`).join('');
  const [cx, cy] = at([all.reduce((s, p) => s + p[0], 0) / all.length, all.reduce((s, p) => s + p[1], 0) / all.length]);
  return {
    lot: polys.map(path).join(''),
    buildings: plan.buildings.map((b) => (b.type === 'Polygon' ? path(b.coordinates) : b.coordinates.map(path).join(''))),
    labels: placeLabels(
      plan.sides.map((s) => {
        const [mx, my] = at([s.lng, s.lat]);
        const d = Math.hypot(mx - cx, my - cy) || 1;
        // Pushed out from the lot's middle, so the label sits outside the line it measures.
        return { x: mx + ((mx - cx) / d) * 22, y: my + ((my - cy) / d) * 22, text: `${s.metres.toFixed(1)} m`, metres: s.metres };
      }),
    ),
  };
}
