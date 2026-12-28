import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CsvError, csvCell, MAX_IMPORT_ROWS, parseCsv } from './csv';
import { autoMap, headlineFromAddress, IMPORT_FIELDS, normalizeRow, parseImportDate, parseLandArea, parseMoney, REQUIRED_FIELDS } from './columns';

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
  it('dates are YYYY-MM-DD or day-first as Australian exports write them; 03/04/2026 is 3 April, never March 4', () => {
    expect(normalizeRow(row({ listed_on: '03/04/2026' }), mapping, 'UTC').row?.listedOn).toBe('2026-04-03');
    expect(normalizeRow(row({ listed_on: '2026-04-03' }), mapping, 'UTC').row?.listedOn).toBe('2026-04-03');
    expect(normalizeRow(row({ listed_on: '04/13/2026' }), mapping, 'UTC').errors[0]!.message).toMatch(/DD\/MM\/YYYY/);
    expect(normalizeRow(row({ listed_on: 'April 2026' }), mapping, 'UTC').row).toBeNull();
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
    expect(normalizeRow(row({ status: 'Pending approval' }), mapping, 'UTC').row).toBeNull();
    expect(normalizeRow(row({ status: 'Leased' }), mapping, 'UTC').errors[0]!.message).toMatch(/finished lease cannot be imported/);
    expect(normalizeRow(row({ property_type: 'castle' }), mapping, 'UTC').row).toBeNull();
    expect(normalizeRow(row({ state: 'XYZ' }), mapping, 'UTC').row).toBeNull();
  });
  it('photo links must be web links; agent emails must be emails; all errors reported together', () => {
    const out = normalizeRow(row({ photo_urls: 'file:///etc/passwd|https://ok.example/a.jpg', agent_emails: 'not-an-email', bedrooms: 'three' }), mapping, 'UTC');
    expect(out.row).toBeNull();
    expect(out.errors.map((e) => e.column)).toEqual(expect.arrayContaining(['Bedrooms', 'Photo links', 'Agent emails']));
  });
});

describe('every agency’s own export (2026-12-27): the address is the only column a file must have', () => {
  const PAST = readFileSync(join(__dirname, '..', '..', '..', '..', 'docs', 'import', 'past-sales-template.csv'), 'utf8');
  const past = parseCsv(PAST);
  const pastMap = autoMap(past.headers);
  const asAdmin = { pastSaleWithoutPrice: true };
  const headers = [...IMPORT_FIELDS];
  const mapping = autoMap(headers);
  const row = (over: Partial<Record<(typeof IMPORT_FIELDS)[number], string>>) => {
    const base: Record<string, string> = { suburb: 'Pakenham', state: 'VIC', postcode: '3810', street_number: '1', street: 'Main St', channel: 'sale', status: 'live', headline: 'Home', price_display: 'Contact agent' };
    const all = { ...base, ...over };
    return headers.map((h) => all[h] ?? '');
  };

  it('only suburb, state and postcode must be mapped', () => {
    expect([...REQUIRED_FIELDS]).toEqual(['suburb', 'state', 'postcode']);
  });

  it('the past-sales template imports on an admin’s import as written: sold, a sale, headed by its address', () => {
    const [a, b, c] = past.rows.map((r) => normalizeRow(r, pastMap, 'Australia/Melbourne', asAdmin));
    for (const out of [a, b, c]) expect(out!.errors).toEqual([]);
    expect(a!.row).toMatchObject({ status: 'sold', sold: { soldPrice: 925000 }, listing: { channel: 'sale', headline: '3 Golden Wattle Court, Berwick' } });
    expect(a!.row!.sold!.soldDate.slice(0, 10)).toBe('2026-01-18');
    expect(b!.row).toMatchObject({ status: 'sold', agentName: 'Sam Former' });
    expect(c!.row!.property).toMatchObject({ propertyType: 'land', landAreaSqm: 25_000 });
  });

  it('an agent’s past sale goes to approval as an ad, so it still needs an asking price', () => {
    const out = normalizeRow(past.rows[0]!, pastMap, 'Australia/Melbourne');
    expect(out.row).toBeNull();
    expect(out.errors.map((e) => e.message)).toEqual(expect.arrayContaining([expect.stringMatching(/needs a price/)]));
  });

  it('a past sale needs its street; a rental cannot be sold', () => {
    expect(normalizeRow(row({ status: 'sold', street: '', street_number: '', sold_price: '900000', sold_date: '01/02/2020' }), mapping, 'UTC', asAdmin).errors.map((e) => e.message)).toContain('is required for a past sale');
    expect(normalizeRow(row({ channel: 'rent', rent_pw: '500', status: 'sold', sold_price: '900000', sold_date: '01/02/2020' }), mapping, 'UTC', asAdmin).row).toBeNull();
  });

  it('reads the words exports use for channel and status, and refuses one it does not know', () => {
    const read = (channel: string, status: string) => normalizeRow(row({ channel, status, rent_pw: '500' }), mapping, 'UTC').row;
    expect(read('For Sale', 'Active')).toMatchObject({ status: 'live', listing: { channel: 'sale' } });
    expect(read('Buy', 'Under Contract')).toMatchObject({ status: 'under_offer', listing: { channel: 'sale' } });
    expect(read('Lease', 'Current')).toMatchObject({ status: 'live', listing: { channel: 'rent' } });
    expect(read('Rental', 'Off market')).toMatchObject({ status: 'withdrawn', listing: { channel: 'rent' } });
    expect(read('Commercial', 'live')).toBeNull();
  });

  it('a live row must say sale or rent; a blank status is a draft, never something public', () => {
    expect(normalizeRow(row({ channel: '' }), mapping, 'UTC').errors.map((e) => e.message)).toContain('is required — write sale or rent');
    expect(normalizeRow(row({ status: '' }), mapping, 'UTC').row?.status).toBe('draft');
  });

  it('a blank headline is the street address, or the type and suburb without one; never empty', () => {
    expect(normalizeRow(row({ headline: '', unit: '2', street_number: '6E', street: 'Main Street' }), mapping, 'UTC').row?.listing.headline).toBe('2/6E Main Street, Pakenham');
    expect(headlineFromAddress({ suburb: 'Pakenham', propertyType: 'land' })).toBe('Residential land in Pakenham');
    expect(headlineFromAddress({ suburb: 'Pakenham' })).toBe('Property in Pakenham');
  });

  it('money is still never guessed: 850k and $1.2m are refused', () => {
    for (const bad of ['850k', '$1.2m']) expect(normalizeRow(row({ price_from: bad }), mapping, 'UTC').row).toBeNull();
  });

  it('day-first dates: a day that does not exist is refused, not rolled into the next month', () => {
    expect(parseImportDate('2/3/2019')).toBe('2019-03-02');
    expect(parseImportDate('02.03.2019')).toBe('2019-03-02');
    expect(parseImportDate('31/02/2026')).toBeNull();
    expect(parseImportDate('2026-02-30')).toBeNull();
  });

  it('an auction takes a day-first date and a 24-hour time, on the property’s clock', () => {
    const out = normalizeRow(row({ auction_at: '14/11/2026 11:00' }), mapping, 'UTC');
    expect(out.row?.listing.auctionDate).toBe('2026-11-14T00:00:00.000Z');
    expect(normalizeRow(row({ auction_at: '14/11/2026 11am' }), mapping, 'UTC').row).toBeNull();
    // A rental is leased, not auctioned: the row is refused, naming the column, as the listing's tab refuses it.
    const rent = normalizeRow(row({ channel: 'rent', rent_pw: '500', auction_at: '14/11/2026 11:00' }), mapping, 'UTC');
    expect(rent.row).toBeNull();
    expect(rent.errors).toEqual(expect.arrayContaining([expect.objectContaining({ message: expect.stringMatching(/leased, not auctioned/) })]));
  });

  it('land in m², ha or acres, stored in m²; anything else is refused', () => {
    expect(parseLandArea('450')).toBe(450);
    expect(parseLandArea('450 m²')).toBe(450);
    expect(parseLandArea('2.5 ha')).toBe(25_000);
    expect(parseLandArea('1 acre')).toBe(4046.86);
    expect(parseLandArea('1,200sqm')).toBe(1200);
    expect(parseLandArea('big')).toBe('invalid');
    expect(parseLandArea('')).toBeUndefined();
  });
});
