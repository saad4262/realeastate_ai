import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CsvError, csvCell, MAX_IMPORT_ROWS, parseCsv } from './csv';
import { autoMap, IMPORT_FIELDS, normalizeRow, parseMoney } from './columns';

const TEMPLATE = readFileSync(join(__dirname, '..', '..', '..', '..', 'docs', 'import', 'listings-template.csv'), 'utf8');

describe('the CSV reader', () => {
  it('reads quotes, doubled quotes, commas and line breaks inside quotes, CRLF and a BOM', () => {
    const { headers, rows } = parseCsv('﻿a,b,c\r\n1,"x, y","he said ""hi"""\r\n2,"line one\nline two",\n');
    expect(headers).toEqual(['a', 'b', 'c']);
    expect(rows).toEqual([
      ['1', 'x, y', 'he said "hi"'],
      ['2', 'line one\nline two', ''],
    ]);
  });
  it('refuses an unclosed quote, an empty file, no data rows, and more than 5,000 rows', () => {
    expect(() => parseCsv('a,b\n1,"oops\n')).toThrow(CsvError);
    expect(() => parseCsv('')).toThrow(/empty/);
    expect(() => parseCsv('a,b\n')).toThrow(/no listings/);
    const big = 'a\n' + Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => String(i)).join('\n');
    expect(() => parseCsv(big)).toThrow(/5,000/);
    expect(parseCsv('a\n' + Array.from({ length: MAX_IMPORT_ROWS }, (_, i) => String(i)).join('\n')).rows).toHaveLength(MAX_IMPORT_ROWS);
  });
});

describe('the report we hand back', () => {
  it('quotes every cell and never lets a spreadsheet run a cell from the uploaded file as a formula', () => {
    expect(csvCell('plain, "quoted"')).toBe('"plain, ""quoted"""');
    for (const evil of ['=HYPERLINK("http://x")', '+1+1', '-2+3', '@SUM(A1)', '\t=1', '\r=1']) {
      expect(csvCell(evil).startsWith(`"'`), evil).toBe(true);
    }
  });
});

describe('the template and its columns', () => {
  const { headers, rows } = parseCsv(TEMPLATE);
  const mapping = autoMap(headers);
  it('the template maps every column by its own name', () => {
    for (const f of IMPORT_FIELDS) expect(mapping[f], f).toBe(headers.indexOf(f));
  });
  it('the three example rows are valid as written', () => {
    for (const r of rows) {
      const out = normalizeRow(r, mapping, 'Australia/Melbourne');
      expect(out.errors, r[0]).toEqual([]);
    }
    const [sale, rent, sold] = rows.map((r) => normalizeRow(r, mapping, 'Australia/Melbourne').row!) as [NonNullable<ReturnType<typeof normalizeRow>['row']>, NonNullable<ReturnType<typeof normalizeRow>['row']>, NonNullable<ReturnType<typeof normalizeRow>['row']>];
    expect(sale.listing).toMatchObject({ priceDisplay: 'Offers over $780,000', priceFrom: 780000, priceTo: 820000 });
    expect(sale.photoUrls).toHaveLength(3);
    expect(sale.agentEmails).toEqual(['jane.citizen@example.com']);
    expect(rent.property).toMatchObject({ unit: '2', streetNumber: '6E' });
    expect(rent.agentEmails).toEqual(['sam.agent@example.com', 'jane.citizen@example.com']);
    expect(sold.status).toBe('sold');
    expect(sold.sold).toMatchObject({ soldPrice: 925000 });
  });
  it('ADR 0081: open homes are read on the property’s clock; a bad time is a warning, and the listing still imports', () => {
    const [sale] = rows.map((r) => normalizeRow(r, mapping, 'UTC'));
    expect(sale!.row!.openHomes).toEqual([
      { startsAt: '2027-02-12T23:00:00.000Z', endsAt: '2027-02-12T23:30:00.000Z' },
      { startsAt: '2027-02-19T23:00:00.000Z', endsAt: '2027-02-19T23:30:00.000Z' },
    ]);
    expect(sale!.row!.listing.auctionDate).toBe('2026-11-14T00:00:00.000Z');
    const bad = [...rows[0]!];
    bad[mapping.open_homes!] = '14/11 10am';
    const out = normalizeRow(bad, mapping, 'UTC');
    expect(out.errors).toEqual([]);
    expect(out.row!.openHomes).toEqual([]);
    expect(out.warnings[0]).toMatchObject({ column: 'Open homes', message: expect.stringMatching(/expected format/) });
  });
  it('C9: floorplans are fetched like photos; video and tour links only from the allowlist, each in its own column', () => {
    const [sale, rent] = rows.map((r) => normalizeRow(r, mapping, 'Australia/Melbourne').row!);
    expect(sale!.floorplanUrls).toEqual(['https://photos.example.com/ag-1001/floorplan.png']);
    expect(sale!.mediaLinks).toEqual(['https://youtu.be/dQw4w9WgXcQ']);
    expect(rent!.floorplanUrls).toEqual([]);
    const bad = [...rows[0]!];
    bad[headers.indexOf('video_url')] = 'https://my.matterport.com/show/?m=SxQL3iGyoDo';
    bad[headers.indexOf('tour_url')] = 'https://evil.test/tour';
    bad[headers.indexOf('floorplan_urls')] = Array.from({ length: 5 }, (_, i) => `https://x.test/${i}.png`).join('|');
    const out = normalizeRow(bad, mapping, 'Australia/Melbourne');
    expect(out.errors.map((e) => e.column).sort()).toEqual(['3D tour link', 'Floorplan links', 'Video link']);
  });
  it('maps common other names', () => {
    const m = autoMap(['ID', 'Beds', 'Photos', 'Agents', 'Weekly Rent', 'Floor plan', 'Virtual tour', 'Video link']);
    expect(m).toMatchObject({ external_id: 0, bedrooms: 1, photo_urls: 2, agent_emails: 3, rent_pw: 4, floorplan_urls: 5, tour_url: 6, video_url: 7 });
  });
});

describe('row checks — the form’s own rules, every problem at once, never guessed', () => {
  const headers = [...IMPORT_FIELDS];
  const mapping = autoMap(headers);
  const row = (over: Partial<Record<(typeof IMPORT_FIELDS)[number], string>>) => {
    const base: Record<string, string> = { suburb: 'Pakenham', state: 'VIC', postcode: '3810', street_number: '1', street: 'Main St', channel: 'sale', status: 'live', headline: 'Home', price_display: 'Contact agent' };
    const all = { ...base, ...over };
    return headers.map((h) => all[h] ?? '');
  };
  it('money: whole dollars or $-and-commas only; ranges and shorthand are refused, not guessed', () => {
    expect(parseMoney('850000')).toBe(850000);
    expect(parseMoney('$850,000')).toBe(850000);
    for (const bad of ['$1.2m', '850k', 'Offers over', '1,2,3.456']) expect(parseMoney(bad)).toBe('invalid');
    const out = normalizeRow(row({ price_from: '$1.2m' }), mapping, 'UTC');
    expect(out.row).toBeNull();
    expect(out.errors[0]!.message).toMatch(/whole dollars/);
  });
  it('dates are YYYY-MM-DD; 03/04/2026 is never guessed', () => {
    expect(normalizeRow(row({ listed_on: '03/04/2026' }), mapping, 'UTC').errors[0]!.message).toMatch(/YYYY-MM-DD/);
  });
  it('ADR 0138: a past sale may name its agent; only a sold row may', () => {
    const sold = normalizeRow(row({ status: 'sold', sold_price: '100000', sold_date: '2015-12-01', agent_name: ' Saad Khan ' }), mapping, 'Australia/Melbourne');
    expect(sold.errors).toEqual([]);
    expect(sold.row?.agentName).toBe('Saad Khan');
    expect(normalizeRow(row({ agent_name: 'Saad Khan' }), mapping, 'UTC').errors[0]!.message).toMatch(/only belongs on a row whose status is sold/);
    expect(autoMap(['Sold by']).agent_name).toBe(0);
  });
  it('a sold row needs a price above 0 and a date not in the future; a live row may not carry them', () => {
    expect(normalizeRow(row({ status: 'sold' }), mapping, 'UTC').row).toBeNull();
    expect(normalizeRow(row({ status: 'sold', sold_price: '900000', sold_date: '2099-01-01' }), mapping, 'UTC').row).toBeNull();
    expect(normalizeRow(row({ status: 'sold', sold_price: '900000', sold_date: '2025-01-01' }), mapping, 'UTC').row?.sold?.soldPrice).toBe(900000);
    expect(normalizeRow(row({ sold_price: '900000' }), mapping, 'UTC').row).toBeNull();
  });
  it('rent needs weekly rent; sale needs some price statement; unknown status, type, state refused', () => {
    expect(normalizeRow(row({ channel: 'rent', price_display: '' }), mapping, 'UTC').row).toBeNull();
    expect(normalizeRow(row({ price_display: '' }), mapping, 'UTC').row).toBeNull();
    expect(normalizeRow(row({ status: 'Current' }), mapping, 'UTC').row).toBeNull();
    expect(normalizeRow(row({ property_type: 'castle' }), mapping, 'UTC').row).toBeNull();
    expect(normalizeRow(row({ state: 'XYZ' }), mapping, 'UTC').row).toBeNull();
  });
  it('photo links must be web links; agent emails must be emails; all errors reported together', () => {
    const out = normalizeRow(row({ photo_urls: 'file:///etc/passwd|https://ok.example/a.jpg', agent_emails: 'not-an-email', headline: '' }), mapping, 'UTC');
    expect(out.row).toBeNull();
    expect(out.errors.map((e) => e.column)).toEqual(expect.arrayContaining(['Headline', 'Photo links', 'Agent emails']));
  });
});
