import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { BACKUP_FORMAT, backupRoot, CSV_STEPS } from '../full';
import { BOM, CONTACT_EXPORT_HEADERS, line } from '../quick';
import { buildViewerHtml, generatedSource } from './build-viewer';
import { customerTimeline, loadBackup, parseCsv, VIEWER_FORMAT, ViewerError, type Entry } from './data';
import { VIEWER_HTML } from './viewer.generated';

const csv = (headers: readonly string[], rows: (string | null)[][]) => BOM + line(headers) + rows.map((r) => line(r)).join('');

describe('viewer.html (ADR 0108)', () => {
  it('is what its sources build: run `pnpm --filter @repo/core build:viewer` after changing them', async () => {
    const built = await buildViewerHtml();
    expect(readFileSync(fileURLToPath(new URL('./viewer.generated.ts', import.meta.url)), 'utf8')).toBe(generatedSource(built));
    expect(VIEWER_HTML).toBe(built);
  }, 30_000);

  it('allows no network: default-src none, the one script and style by hash, images only from blob:', () => {
    const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(VIEWER_HTML)![1]!;
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("img-src blob:");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("form-action 'none'");
    expect(csp).not.toContain('unsafe');
    expect(csp).not.toMatch(/connect-src|https?:/);
    // The hashes are of the page's own script and style, so nothing else may run or style it.
    const script = /<script>([\s\S]*)<\/script>\s*<\/body>/.exec(VIEWER_HTML)![1]!;
    const style = /<style>([\s\S]*?)<\/style>/.exec(VIEWER_HTML)![1]!;
    const sha = (s: string) => `sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}`;
    expect(csp).toContain(`script-src '${sha(script)}'`);
    expect(csp).toContain(`style-src '${sha(style)}'`);
    // The CSP comes before anything that could load.
    expect(VIEWER_HTML.indexOf('Content-Security-Policy')).toBeLessThan(VIEWER_HTML.indexOf('<style>'));
    expect(VIEWER_HTML.match(/<script/g)).toHaveLength(1);
  });

  it('has no code that reaches out, and no way to write HTML from data', () => {
    for (const bad of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'EventSource', 'new Worker', 'importScripts', 'innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function']) {
      expect(VIEWER_HTML, bad).not.toContain(bad);
    }
    expect(VIEWER_HTML).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
    // WebKit draws a <select> with an internal stylesheet this CSP refuses (seen in the offline-viewer e2e): none.
    expect(VIEWER_HTML).not.toMatch(/["'`]select["'`]/);
  });

  it('reads the format the export writes', () => {
    expect(VIEWER_FORMAT).toBe(BACKUP_FORMAT);
  });
});

/** A backup in the export's own layout: one top folder, csv/, manifest.json, README.txt, and a photos part. */
function backupZips(): Entry[] {
  const root = backupRoot('Harbour Realty!', new Date('2026-11-28T09:00:00Z'), 'Australia/Melbourne');
  const files: Zippable = {
    [`${root}/manifest.json`]: strToU8(JSON.stringify({ format: 1, kind: 'localagenthub-backup', as_of: '2026-11-28T09:00:00.000Z', prepared_at: '2026-11-28T09:05:00.000Z', agency: { name: 'Harbour Realty', since: '2025-01-01T00:00:00.000Z' }, prepared_for: { name: 'Olga', email: 'olga@harbour.test' }, scope: 'agency', time_zone: 'Australia/Melbourne', files: {} })),
    [`${root}/README.txt`]: strToU8('LocalAgentHub backup'),
    [`${root}/viewer.html`]: strToU8(VIEWER_HTML),
    [`${root}/csv/customers.csv`]: strToU8(
      csv(CONTACT_EXPORT_HEADERS, [
        ['=1+1', 'zoe@x.test', '', '', '', '', '', 'buyer', '', '', '', 'c-1', 'manual', '', '2026-01-01T00:00:00.000Z', 'vip'],
        ['Zoë "Z" Müller', 'ZOE.M@x.test', '', '', '', '', '', '', '', '', '', 'c-2', 'manual', 'yes', '2026-02-01T00:00:00.000Z', ''],
      ]),
    ),
    [`${root}/csv/notes.csv`]: strToU8(csv(['contact_name', 'contact_email', 'body', 'private', 'author_email', 'created_at', 'updated_at', 'id', 'contact_id'], [['', '', 'Line one\r\nline "two", with a comma', '', 'sam@x', '2026-03-01T00:00:00.000Z', '', 'n-1', 'c-2']])),
    [`${root}/csv/emails.csv`]: strToU8(csv(['subject', 'direction', 'status', 'from_email', 'from_name', 'to_emails', 'text', 'contact_email', 'sent_by', 'created_at', 'id', 'thread_id', 'lead_id'], [['Hello', 'in', 'received', 'zoe.m@x.test', '', '', 'Hi', 'zoe.m@x.test', '', '2026-03-02T00:00:00.000Z', 'e-1', 't-1', '']])),
    [`${root}/csv/leads.csv`]: strToU8(csv(['kind', 'status', 'name', 'email', 'phone', 'message', 'offer_amount', 'address', 'suburb', 'state', 'postcode', 'listing_id', 'assigned_email', 'ai_intent', 'ai_urgency', 'id', 'contact_id', 'created_at'], [['offer', 'new', 'Zoë', '', '', 'Offer', '905000', '1 Test St', '', '', '', 'l-1', '', '', '', 'ld-1', 'c-2', '2026-03-03T00:00:00.000Z']])),
    [`${root}/csv/deals.csv`]: strToU8(csv(['address', 'stage', 'status', 'vendor_email', 'buyer_email', 'sale_price', 'id', 'listing_id', 'created_at', 'vendor_contact_id', 'buyer_contact_id'], [['1 Test St', 'contract', 'open', '', '', '900000', 'd-1', 'l-1', '2026-03-04T00:00:00.000Z', '', 'c-2']])),
    [`${root}/csv/sms.csv`]: strToU8(csv(['direction', 'counterpart', 'body', 'created_at', 'id', 'contact_id'], [['out', '+61400000000', 'See you at 10', '2026-03-05T00:00:00.000Z', 's-1', 'c-2']])),
  };
  const photos: Zippable = { [`${root}/photos/l-1/p-1.jpg`]: strToU8('JPEG') };
  return [
    { path: `${root}.zip`, bytes: zipSync(files) },
    { path: `${root}-photos-1.zip`, bytes: zipSync(photos) },
  ];
}

describe('reading a backup (ADR 0108)', () => {
  it('opens the zip and its photos part together, whatever the top folder is called', () => {
    const b = loadBackup(backupZips());
    expect(b.manifest?.agency.name).toBe('Harbour Realty');
    expect(b.asOf).toBe('2026-11-28T09:00:00.000Z');
    expect(b.tables.customers!.map((r) => r.id)).toEqual(['c-1', 'c-2']);
    expect(b.files.has('photos/l-1/p-1.jpg')).toBe(true);
    // The formula guard comes off for reading; quotes, accents and line breaks survive.
    expect(b.tables.customers![0]!.name).toBe('=1+1');
    expect(b.tables.customers![1]!.name).toBe('Zoë "Z" Müller');
    expect(b.tables.notes![0]!.body).toBe('Line one\r\nline "two", with a comma');
  });

  it('opens the extracted folder the same way', () => {
    const [zip] = backupZips();
    const folder = Object.entries(unzipSync(zip!.bytes)).map(([path, bytes]) => ({ path, bytes }));
    expect(loadBackup(folder).tables.customers).toHaveLength(2);
  });

  it('puts every record about a customer on their history: by id, by email, by their enquiry, as a deal’s buyer', () => {
    const b = loadBackup(backupZips());
    const kinds = customerTimeline(b, 'c-2').map((i) => i.kind);
    expect(kinds.sort()).toEqual(['deal', 'email', 'lead', 'note', 'sms']);
    expect(customerTimeline(b, 'c-2')[0]!.kind).toBe('sms'); // newest first
    expect(customerTimeline(b, 'c-1')).toEqual([]);
  });

  it('still opens an ADR 0104 data.zip (flat CSVs, no manifest), marked with the day its README names', () => {
    const old = zipSync({ 'README.txt': strToU8('Prepared for Olga on 2026-11-26. It holds'), 'customers.csv': strToU8(csv(['name', 'id'], [['Olga', 'c-9']])) });
    const b = loadBackup([{ path: 'data.zip', bytes: old }]);
    expect(b.manifest).toBeNull();
    expect(b.asOf).toBe('2026-11-26');
    expect(b.tables.customers![0]!.name).toBe('Olga');
  });

  it('says what is wrong: a newer format, a photos part alone, not a backup, not a zip', () => {
    const newer = zipSync({ 'b/manifest.json': strToU8(JSON.stringify({ format: VIEWER_FORMAT + 1, kind: 'localagenthub-backup' })), 'b/csv/customers.csv': strToU8('name\r\n') });
    expect(() => loadBackup([{ path: 'x.zip', bytes: newer }])).toThrow(/newer than this viewer/);
    expect(() => loadBackup([backupZips()[1]!])).toThrow(/only photos or documents/);
    expect(() => loadBackup([{ path: 'x.zip', bytes: zipSync({ 'a.txt': strToU8('x') }) }])).toThrow(ViewerError);
    expect(() => loadBackup([{ path: 'x.zip', bytes: strToU8('not a zip') }])).toThrow(/not a zip/);
  });

  it('parses an empty file and a header-only file as no rows', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv(`${BOM}"name","id"\r\n`)).toEqual([]);
  });

  it('every file the export writes is a name the viewer reads', () => {
    for (const s of CSV_STEPS) expect(s.file).toMatch(/^[a-z_]+\.csv$/);
  });
});

describe('the CSV reader', () => {
  it('reads every shape the export writes, and a file without a last line break', () => {
    const text = `${BOM}"a","b","c"\r\n"1","x, ""quoted""\r\nnext line",""\r\n2,plain,\r\n"3","",last`;
    expect(parseCsv(text)).toEqual([
      { a: '1', b: 'x, "quoted"\r\nnext line', c: '' },
      { a: '2', b: 'plain', c: '' },
      { a: '3', b: '', c: 'last' },
    ]);
    expect(parseCsv('a,b\nx,y\n')).toEqual([{ a: 'x', b: 'y' }]);
    expect(parseCsv('a\n"unclosed, to the end')).toEqual([{ a: 'unclosed, to the end' }]);
  });
});
