import { describe, expect, it } from 'vitest';
import { australiaLinks, boxAround, footprintFrom, quadkey, quadkeysOf } from './footprints-load';

// A line as Microsoft's file has it (Bella Vista NSW, 2026-12-30), trimmed to one small outline.
const RING = [[150.95605, -33.7520], [150.9561, -33.7520], [150.9561, -33.75195], [150.95605, -33.7520]];
const LINE = JSON.stringify({ type: 'Feature', properties: { height: -1, confidence: -1 }, geometry: { type: 'Polygon', coordinates: [RING] } });
const HERE = boxAround(-33.752, 150.956);

describe('db:footprints (ADR 0149)', () => {
  it('the quadkey of Bella Vista is the file Microsoft lists for it', () => {
    expect(quadkey(-33.752, 150.956)).toBe('311230132');
    expect(quadkeysOf(HERE)).toEqual(['311230132']);
  });
  it('a box on a tile edge asks for both tiles', () => {
    expect(quadkeysOf(boxAround(-33.752, 151.171875)).length).toBe(2);
  });
  it('keeps an outline near a property, with a stable key; drops one far away', () => {
    const f = footprintFrom(LINE, [HERE]);
    expect(f?.key).toMatch(/^[0-9a-f]{40}$/);
    expect(footprintFrom(LINE, [HERE])?.key).toBe(f?.key);
    expect(footprintFrom(LINE, [boxAround(-37.88, 145.16)])).toBeNull();
  });
  it('refuses anything that is not a sound polygon in Australia', () => {
    expect(footprintFrom('not json', [HERE])).toBeNull();
    expect(footprintFrom(JSON.stringify({ geometry: { type: 'Point', coordinates: [150.956, -33.752] } }), [HERE])).toBeNull();
    expect(footprintFrom(JSON.stringify({ geometry: { type: 'Polygon', coordinates: [RING.slice(0, 3)] } }), [HERE])).toBeNull();
    expect(footprintFrom(JSON.stringify({ geometry: { type: 'Polygon', coordinates: [[...RING.slice(0, 3), [2.35, 48.85]]] } }), [HERE])).toBeNull();
  });
  it('dataset links: Australia only, on Microsoft\'s host only', () => {
    const csv = [
      'Location,QuadKey,Url,Size,UploadDate',
      'Australia,311230132,https://minedbuildings.z5.web.core.windows.net/a.csv.gz,72.5MB,2026-02-23',
      'Australia,311230132,https://minedbuildings.z5.web.core.windows.net/b.csv.gz,1MB,2026-02-23',
      'Australia,311230133,https://evil.example/c.csv.gz,1MB,2026-02-23',
      'Abyei,122320113,https://minedbuildings.z5.web.core.windows.net/d.csv.gz,74KB,2026-02-23',
    ].join('\n');
    expect([...australiaLinks(csv)]).toEqual([['311230132', ['https://minedbuildings.z5.web.core.windows.net/a.csv.gz', 'https://minedbuildings.z5.web.core.windows.net/b.csv.gz']]]);
  });
});
