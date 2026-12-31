import { describe, expect, it } from 'vitest';
import { drawSitePlan, hasSitePlanSource, lotAt, lotGeometry, nswLotRef, nswLotUrl, parseLot, qldLotUrl, vicLotUrl, type LotFetch } from './site-plan';

// The shapes the two services sent on 2026-12-30 (5 Kawana Court, Bella Vista NSW; Glen Waverley VIC), trimmed.
const NSW_RING = [[150.95629124, -33.75201214], [150.95617512, -33.75184905], [150.95588746, -33.75199006], [150.95596084, -33.75217327], [150.95629124, -33.75201214]];
const NSW = { type: 'FeatureCollection', crs: { type: 'name', properties: { name: 'EPSG:4326' } }, features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [NSW_RING] }, properties: { lotidstring: '15//DP1016300' } }] };
const VIC_RING = [[145.159821, -37.879979], [145.159633, -37.879956], [145.159445, -37.879933], [145.159476, -37.87977], [145.160041, -37.87984], [145.160027, -37.879911], [145.160009, -37.880002], [145.159821, -37.879979]];
const VIC = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [[VIC_RING]] }, properties: { parcel_plan_number: 'LP13459', parcel_lot_number: '75' } }], totalFeatures: 1 };

// West End QLD, Lot 31 RP11166, as Queensland's layer 4 sent it on 2026-12-31 (outFields lot,plan).
const QLD_RING = [[153.00886622, -27.48150337], [153.00913262, -27.4815429], [153.00914933, -27.48145319], [153.00888297, -27.48141368], [153.00886622, -27.48150337]];
const QLD = { type: 'FeatureCollection', features: [{ type: 'Feature', id: 652434, geometry: { type: 'Polygon', coordinates: [QLD_RING] }, properties: { lot: '31', plan: 'RP11166' } }] };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const BELLA_VISTA = { lat: -33.752, lng: 150.956 };

describe('Site plan: what the states send, read strictly (ADR 0149)', () => {
  it('NSW: the lot polygon and "Lot 15 DP1016300"', () => {
    expect(parseLot('NSW', NSW)).toEqual({ ref: 'Lot 15 DP1016300', geometry: { type: 'Polygon', coordinates: [NSW_RING] } });
  });
  it('VIC: the parcel multipolygon and its lot/plan', () => {
    expect(parseLot('VIC', VIC)).toEqual({ ref: 'Lot 75 LP13459', geometry: { type: 'MultiPolygon', coordinates: [[VIC_RING]] } });
    expect(parseLot('VIC', { ...VIC, features: [{ ...VIC.features[0], properties: { parcel_plan_number: 'PC366537', parcel_lot_number: null } }] })?.ref).toBe('PC366537');
  });
  it('QLD: the base lot and "Lot 31 RP11166"', () => {
    expect(parseLot('QLD', QLD)).toEqual({ ref: 'Lot 31 RP11166', geometry: { type: 'Polygon', coordinates: [QLD_RING] } });
  });
  it('NSW lot ids: lot, section and plan; a strata plan alone; anything odd is no label', () => {
    expect(nswLotRef('3/2/DP123')).toBe('Lot 3 Section 2 DP123');
    expect(nswLotRef('//SP94346')).toBe('SP94346');
    expect(nswLotRef('1//<b>')).toBeNull();
    expect(nswLotRef(7)).toBeNull();
  });
  it('no feature under the point is "none here"; an error or an unknown shape is "not understood"', () => {
    expect(parseLot('NSW', { ...NSW, features: [] })).toBeNull();
    expect(parseLot('NSW', { error: { code: 400 } })).toBeUndefined();
    expect(parseLot('VIC', { features: [] })).toBeUndefined();
    expect(parseLot('NSW', { ...NSW, features: [{ geometry: { type: 'Point', coordinates: [150.9, -33.7] }, properties: {} }] })).toBeUndefined();
  });
  it('a ring that is open, too short, outside Australia, or too big to draw is refused', () => {
    expect(lotGeometry({ type: 'Polygon', coordinates: [NSW_RING.slice(0, 4)] })).toBeNull();
    expect(lotGeometry({ type: 'Polygon', coordinates: [NSW_RING.slice(0, 3)] })).toBeNull();
    expect(lotGeometry({ type: 'Polygon', coordinates: [[[2.35, 48.85], [2.36, 48.85], [2.36, 48.86], [2.35, 48.85]]] })).toBeNull();
    const huge = Array.from({ length: 5001 }, (_, i) => [150.9 + i * 1e-7, -33.7]);
    expect(lotGeometry({ type: 'Polygon', coordinates: [[...huge, huge[0]]] })).toBeNull();
    expect(lotGeometry({ type: 'Polygon', coordinates: [NSW_RING] })).not.toBeNull();
  });
  it('the URLs: a fixed host and only the point varies; a point outside Australia asks nothing', () => {
    expect(nswLotUrl(-33.752, 150.956)).toMatch(/^https:\/\/maps\.six\.nsw\.gov\.au\/arcgis\/rest\/services\/public\/NSW_Cadastre\/MapServer\/9\/query\?geometry=150\.956000%2C-33\.752000&/);
    expect(vicLotUrl(-37.88, 145.16)).toContain('POINT%28145.160000+-37.880000%29');
    // QLD asks only for a base lot: a road or an easement under the pin is "none here", never drawn as the lot.
    expect(decodeURIComponent(qldLotUrl(-27.4815, 153.009)!.replace(/\+/g, ' '))).toContain("where=parcel_typ='Lot Type Parcel' AND cover_typ='Base'");
    expect(qldLotUrl(-27.4815, 153.009)).toMatch(/^https:\/\/spatial-gis\.information\.qld\.gov\.au\/arcgis\/rest\/services\/PlanningCadastre\/LandParcelPropertyFramework\/MapServer\/4\/query\?/);
    expect(nswLotUrl(48.85, 2.35)).toBeNull();
    expect(vicLotUrl(Number.NaN, 145)).toBeNull();
  });
});

describe('lotAt: the live ask', () => {
  const answering = (body: unknown, status = 200): LotFetch => async () => json(body, status);
  it('found, none here, and every failure is "unavailable" (never kept)', async () => {
    expect((await lotAt('NSW', BELLA_VISTA, { fetch: answering(NSW) })).status).toBe('found');
    expect(await lotAt('NSW', BELLA_VISTA, { fetch: answering({ ...NSW, features: [] }) })).toEqual({ status: 'none_here' });
    expect(await lotAt('NSW', BELLA_VISTA, { fetch: answering(NSW, 500) })).toEqual({ status: 'unavailable' });
    expect(await lotAt('NSW', BELLA_VISTA, { fetch: answering({ error: { code: 400 } }) })).toEqual({ status: 'unavailable' });
    expect(await lotAt('NSW', BELLA_VISTA, { fetch: async () => { throw new Error('timeout'); } })).toEqual({ status: 'unavailable' });
  });
  it('a state with no source, or no point, asks nothing', async () => {
    const never: LotFetch = async () => { throw new Error('must not be called'); };
    // WA's cadastre is licensed for non-commercial use only: no source, the building is drawn alone (ADR 0149).
    expect(await lotAt('WA', BELLA_VISTA, { fetch: never })).toEqual({ status: 'no_source' });
    expect(await lotAt('NSW', null, { fetch: never })).toEqual({ status: 'no_point' });
    expect(hasSitePlanSource('VIC')).toBe(true);
    expect(hasSitePlanSource('QLD')).toBe(true);
    expect(hasSitePlanSource('WA')).toBe(false);
  });
});

describe('drawSitePlan: north up, inside the frame, labels outside their side', () => {
  const plan = {
    geometry: { type: 'Polygon' as const, coordinates: [NSW_RING as [number, number][]] },
    buildings: [{ type: 'Polygon' as const, coordinates: [[[150.9561, -33.7520], [150.95605, -33.7520], [150.95605, -33.75195], [150.9561, -33.7520]] as [number, number][]] }],
    sides: [{ lng: 150.9562332, lat: -33.7519306, metres: 21.1 }],
  };
  const d = drawSitePlan(plan, 600, 64);
  const nums = (p: string) => p.match(/-?\d+(\.\d+)?/g)!.map(Number);
  it('every lot point is within the margin', () => {
    for (const n of nums(d.lot)) expect(n >= 64 - 0.1 && n <= 536 + 0.1).toBe(true);
  });
  it('north is up: the northernmost point has the smallest y', () => {
    const pts = d.lot.slice(1, -1).split('L').map((s) => s.split(',').map(Number));
    const north = NSW_RING.reduce((a, b) => (b[1]! > a[1]! ? b : a));
    const i = NSW_RING.indexOf(north);
    expect(pts[i]![1]).toBe(Math.min(...pts.map((p) => p[1]!)));
  });
  it('labels never sit on each other: the longer side keeps its label', () => {
    const crowded = drawSitePlan({ ...plan, sides: [{ lng: 150.9562332, lat: -33.7519306, metres: 3.2 }, { lng: 150.9562335, lat: -33.7519308, metres: 21.1 }] }, 600, 64);
    expect(crowded.labels).toEqual([expect.objectContaining({ text: '21.1 m' })]);
  });
  it('one path per building and a label with the metres', () => {
    expect(d.buildings).toHaveLength(1);
    expect(d.labels).toEqual([expect.objectContaining({ text: '21.1 m' })]);
  });
});
