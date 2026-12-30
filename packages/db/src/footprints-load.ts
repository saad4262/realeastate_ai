import { assertNotProduction } from './production-guard';
import { config } from 'dotenv';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { resolve } from 'node:path';
import { sql } from 'drizzle-orm';
import { getDb } from './client';

config({ path: resolve(process.cwd(), '../../.env.local') });
config({ path: resolve(process.cwd(), '../../.env') });

/**
 * Loads the site plan's house outlines (ADR 0149) into `building_footprint`: Microsoft's Global ML Building Footprints
 * (ODbL), only the buildings within ~100 m of a property's map point.
 *
 *   pnpm --filter @repo/db db:footprints            # every property whose point has not been looked around
 *   pnpm --filter @repo/db db:footprints --dry-run  # download and count, write nothing
 *
 * Microsoft publishes one gzipped file per 9-level quadkey (~70 MB around Sydney); each file a property needs is
 * streamed once and only the nearby outlines kept, so the table stays small. Every outline is checked (a polygon,
 * inside Australia) before anything is written. Downloads happen before the transaction; one transaction per run
 * writes the outlines and marks the properties looked at (`footprint_check`), so a re-run skips them.
 * shortcut: run by hand after new listings arrive; a cron when there are enough new properties to matter.
 */

const LINKS_URL = 'https://minedbuildings.z5.web.core.windows.net/global-buildings/dataset-links.csv';
const FILE_HOST = 'minedbuildings.z5.web.core.windows.net';
const SOURCE = 'ms_global_ml';
const LEVEL = 9;
/** About 100 m each way at Australian latitudes: a big suburban block and its neighbours. */
const HALF_LAT = 0.0009;
const HALF_LNG = 0.0011;
const BATCH = 2_000;

export type Box = { w: number; s: number; e: number; n: number };
export type Footprint = { key: string; geometry: string };

/** Bing Maps tile quadkey of a point. Pure. */
export function quadkey(lat: number, lng: number, level = LEVEL): string {
  const n = 2 ** level;
  const x = Math.min(n - 1, Math.floor(((lng + 180) / 360) * n));
  const r = (lat * Math.PI) / 180;
  const y = Math.min(n - 1, Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n));
  let key = '';
  for (let i = level; i > 0; i--) key += String(((x >> (i - 1)) & 1) + 2 * ((y >> (i - 1)) & 1));
  return key;
}

export function boxAround(lat: number, lng: number): Box {
  return { w: lng - HALF_LNG, s: lat - HALF_LAT, e: lng + HALF_LNG, n: lat + HALF_LAT };
}

/** Every quadkey a box touches (a point near a tile edge needs the neighbour's file too). Pure. */
export function quadkeysOf(b: Box): string[] {
  return [...new Set([quadkey(b.s, b.w), quadkey(b.s, b.e), quadkey(b.n, b.w), quadkey(b.n, b.e)])];
}

/** dataset-links.csv → Australia's file URLs by quadkey, only on Microsoft's own host. Pure. */
export function australiaLinks(csv: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const line of csv.split('\n')) {
    const [region, qk, url] = line.split(',');
    if (region !== 'Australia' || !qk || !/^[0-3]{9}$/.test(qk) || !url) continue;
    let host: string;
    try {
      host = new URL(url).host;
    } catch {
      continue;
    }
    if (host !== FILE_HOST) continue;
    out.set(qk, [...(out.get(qk) ?? []), url]);
  }
  return out;
}

/** One line of a file → the outline when it is a sound polygon inside Australia near one of the boxes; else null. Pure. */
export function footprintFrom(line: string, boxes: Box[]): Footprint | null {
  let g: { type?: unknown; coordinates?: unknown };
  try {
    g = (JSON.parse(line) as { geometry?: typeof g }).geometry ?? {};
  } catch {
    return null;
  }
  if (g.type !== 'Polygon' || !Array.isArray(g.coordinates) || !g.coordinates.length) return null;
  let near = false;
  for (const ring of g.coordinates as unknown[]) {
    if (!Array.isArray(ring) || ring.length < 4) return null;
    for (const p of ring as unknown[]) {
      if (!Array.isArray(p) || typeof p[0] !== 'number' || typeof p[1] !== 'number') return null;
      const [lng, lat] = p as [number, number];
      if (lat < -44.5 || lat > -9 || lng < 112 || lng > 154.5) return null;
      if (!near && boxes.some((b) => lng >= b.w && lng <= b.e && lat >= b.s && lat <= b.n)) near = true;
    }
  }
  if (!near) return null;
  const geometry = JSON.stringify({ type: 'Polygon', coordinates: g.coordinates });
  return { key: createHash('sha1').update(geometry).digest('hex'), geometry };
}

async function nearbyOutlines(url: string, boxes: Box[], into: Map<string, Footprint>): Promise<void> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${res.status} from ${url}`);
  const lines = createInterface({ input: Readable.fromWeb(res.body as never).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of lines) {
    const f = footprintFrom(line, boxes);
    if (f) into.set(f.key, f);
  }
}

async function main() {
  const dry = process.argv.includes('--dry-run');
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  assertNotProduction(url);
  if (!url) throw new Error('DATABASE_URL is not set');
  const db = getDb(url);

  const todo = (await db.execute<{ id: string; lat: string; lng: string }>(sql`
    select p.id, p.latitude::text as lat, p.longitude::text as lng
    from property p left join footprint_check c on c.property_id = p.id
    where p.latitude is not null and p.longitude is not null
      -- Only addresses that have been on the public site: an outline near a draft must not hint that a draft exists
      -- (the unlisted-address page shows outlines for any point).
      and exists (select 1 from listing l where l.property_id = p.id and l.published_at is not null)
      and (c.property_id is null or c.latitude <> p.latitude or c.longitude <> p.longitude)`)) as unknown as { id: string; lat: string; lng: string }[];
  console.log(`[footprints] ${todo.length} properties to look around`);
  if (!todo.length) process.exit(0);

  const byTile = new Map<string, Box[]>();
  for (const p of todo) {
    const box = boxAround(Number(p.lat), Number(p.lng));
    for (const qk of quadkeysOf(box)) byTile.set(qk, [...(byTile.get(qk) ?? []), box]);
  }
  const linksRes = await fetch(LINKS_URL);
  if (!linksRes.ok) throw new Error(`${linksRes.status} from ${LINKS_URL}`);
  const links = australiaLinks(await linksRes.text());

  const found = new Map<string, Footprint>();
  for (const [i, [qk, boxes]] of [...byTile].entries()) {
    const files = links.get(qk) ?? [];
    for (const file of files) await nearbyOutlines(file, boxes, found);
    console.log(`[footprints] tile ${i + 1}/${byTile.size} (${qk}): ${files.length} file(s), ${found.size} outlines so far`);
  }
  if (dry) {
    console.log(`[footprints] dry run: ${found.size} outlines, nothing written`);
    process.exit(0);
  }

  const rows = [...found.values()];
  await db.transaction(async (tx) => {
    for (let i = 0; i < rows.length; i += BATCH) {
      await tx.execute(sql`
        insert into building_footprint (source, key, geom)
        select ${SOURCE}, r.key, ST_SetSRID(ST_GeomFromGeoJSON(r.geometry), 4326)
        from jsonb_to_recordset(${JSON.stringify(rows.slice(i, i + BATCH))}::jsonb) as r(key text, geometry text)
        on conflict (key) do nothing`);
    }
    const checked = todo.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng }));
    await tx.execute(sql`
      insert into footprint_check (property_id, latitude, longitude)
      select r.id, r.lat, r.lng from jsonb_to_recordset(${JSON.stringify(checked)}::jsonb) as r(id uuid, lat numeric, lng numeric)
      on conflict (property_id) do update set latitude = excluded.latitude, longitude = excluded.longitude, checked_at = now()`);
  });
  const [{ n, size }] = (await db.execute<{ n: number; size: string }>(sql`select count(*)::int as n, pg_size_pretty(pg_total_relation_size('building_footprint')) as size from building_footprint`)) as unknown as [{ n: number; size: string }];
  console.log(`[footprints] loaded; building_footprint now holds ${n} outlines (${size})`);
  process.exit(0);
}

if (process.argv[1]?.endsWith('footprints-load.ts')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
