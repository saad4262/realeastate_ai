import { unzipSync } from 'fflate';

/**
 * The offline viewer's data (ADR 0108), with no DOM and no network: files in, a backup out. A backup is the zip a
 * member downloaded (and its photos and documents parts), or the folder they extracted. Every value stays a string,
 * as the CSV holds it: the viewer shows what the export wrote and calculates nothing but counts and plain sums.
 */

/** The newest backup format this viewer reads (`BACKUP_FORMAT` in full.ts, which a test keeps equal). */
export const VIEWER_FORMAT = 1;

export type Row = Record<string, string>;
export type Entry = { path: string; bytes: Uint8Array };
export type Manifest = {
  format: number;
  kind: string;
  as_of: string;
  prepared_at: string;
  agency: { name: string; since: string };
  prepared_for: { name: string | null; email: string | null };
  scope: 'agency' | 'own';
  time_zone: string;
  files: Record<string, number>;
};
export type Backup = {
  /** Null for an ADR 0104 `data.zip`, which had none. */
  manifest: Manifest | null;
  /** The moment the backup holds data up to (from the manifest), or the day an old README names; null if unknown. */
  asOf: string | null;
  /** Each CSV by its name without `.csv`: `customers`, `listings`, … */
  tables: Record<string, Row[]>;
  /** Photos and documents, by their place in the backup folder (`photos/<listing>/<id>.jpg`, `documents/…`). */
  files: Map<string, Uint8Array>;
};

export class ViewerError extends Error {}

/** A cell the export guarded against spreadsheet formulas (`'=1+1`), shown as it was written (`=1+1`). */
export const unguard = (cell: string) => (/^'[=+\-@\t\r]/.test(cell) ? cell.slice(1) : cell);

/**
 * RFC 4180 CSV: quoted cells, doubled quotes, CR LF or LF, a byte-order mark. The first line is the header. Cells are
 * slices of the text, never built a character at a time: that made a rope of one node per character, and a 50,000-
 * customer backup took 750 MB of memory instead of a few times its size.
 */
export function parseCsv(text: string): Row[] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const n = src.length;
  const records: string[][] = [];
  let row: string[] = [];
  let i = 0;
  while (i <= n) {
    let cell: string;
    if (src[i] === '"') {
      cell = '';
      let j = i + 1;
      for (;;) {
        const k = src.indexOf('"', j);
        if (k < 0) {
          cell += src.slice(j);
          i = n;
          break;
        }
        if (src[k + 1] === '"') {
          cell += src.slice(j, k + 1);
          j = k + 2;
        } else {
          cell += src.slice(j, k);
          i = k + 1;
          break;
        }
      }
    } else {
      let j = i;
      while (j < n && src[j] !== ',' && src[j] !== '\n' && src[j] !== '\r') j += 1;
      cell = src.slice(i, j);
      i = j;
    }
    row.push(cell);
    if (src[i] === ',') {
      i += 1;
      continue;
    }
    records.push(row);
    row = [];
    i += src[i] === '\r' && src[i + 1] === '\n' ? 2 : 1;
    if (i >= n) break;
  }
  const [headers, ...body] = records.filter((r) => !(r.length === 1 && r[0] === ''));
  if (!headers) return [];
  return body.map((r) => {
    const o: Row = {};
    for (let c = 0; c < headers.length; c += 1) o[headers[c]!] = unguard(r[c] ?? '');
    return o;
  });
}

const decoder = new TextDecoder('utf-8');

/** A zip's files; folders, macOS resource forks and hidden files dropped. */
export function entriesFromZip(bytes: Uint8Array): Entry[] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => !f.name.endsWith('/') && !/(^|\/)(__MACOSX|\.)/.test(f.name) });
  } catch {
    throw new ViewerError('That file is not a zip the viewer can open. Choose the backup .zip you downloaded, or its extracted folder.');
  }
  return Object.entries(files).map(([path, b]) => ({ path, bytes: b }));
}

/**
 * Every file chosen (zips opened, folders walked by the caller) into one backup. Paths are read from the end, so
 * the top folder's name does not matter: `…/csv/customers.csv`, `…/manifest.json`, `…/photos/…`, `…/documents/…`.
 * An ADR 0104 `data.zip` kept its CSVs at the top, with a README and no manifest.
 */
export function loadBackup(entries: Entry[]): Backup {
  const all: Entry[] = [];
  for (const e of entries) {
    const path = e.path.replace(/\\/g, '/');
    if (/\.zip$/i.test(path)) all.push(...entriesFromZip(e.bytes));
    else all.push({ path, bytes: e.bytes });
  }
  let manifest: Manifest | null = null;
  let readme: string | null = null;
  const tables: Record<string, Row[]> = {};
  const files = new Map<string, Uint8Array>();
  for (const { path, bytes } of all) {
    const name = path.slice(path.lastIndexOf('/') + 1);
    const media = /(?:^|\/)((?:photos|documents)\/.+)$/.exec(path);
    if (media) files.set(media[1]!, bytes);
    else if (name === 'manifest.json') {
      try {
        manifest = JSON.parse(decoder.decode(bytes)) as Manifest;
      } catch {
        throw new ViewerError('The backup’s manifest.json is damaged. Download the backup again.');
      }
    } else if (name === 'README.txt') readme = decoder.decode(bytes);
    else if (/^[a-z_]+\.csv$/.test(name)) tables[name.slice(0, -4)] = parseCsv(decoder.decode(bytes));
  }
  const m = manifest as Manifest | null;
  if (m) {
    if (m.kind !== 'localagenthub-backup') throw new ViewerError('This is not a LocalAgentHub backup.');
    if (typeof m.format !== 'number' || m.format > VIEWER_FORMAT) {
      throw new ViewerError('This backup is newer than this viewer. Download the viewer again from the Download your data page, or use the viewer.html inside the backup.');
    }
  }
  if (!tables.customers && !tables.listings) {
    if (files.size) throw new ViewerError('These are only photos or documents. Choose the main backup .zip too (the one without "photos" or "documents" in its name).');
    throw new ViewerError('No backup was found in what you chose. Choose the backup .zip you downloaded, or the folder you extracted it into.');
  }
  const oldDay = readme ? /on (\d{4}-\d{2}-\d{2})\./.exec(readme)?.[1] ?? null : null;
  return { manifest: m, asOf: m?.as_of ?? oldDay, tables, files };
}

// ── What the screens read ────────────────────────────────────────────────────

export type TimelineItem = { at: string; kind: string; title: string; body: string; meta: string; ref?: { table: string; row: Row } };

const lc = (s: string | undefined) => (s ?? '').trim().toLowerCase();
const rows = (b: Backup, t: string) => b.tables[t] ?? [];

/**
 * Everything about one customer, newest first: notes, activity, texts, calls, emails, enquiries, appointments,
 * deals and documents. Emails are theirs by the customer's address or by one of their enquiries; deals by the
 * vendor or buyer named on them (an older backup without contact ids: by email).
 */
export function customerTimeline(b: Backup, contactId: string): TimelineItem[] {
  const c = rows(b, 'customers').find((r) => r.id === contactId);
  const email = lc(c?.email);
  const leads = rows(b, 'leads').filter((r) => r.contact_id === contactId);
  const leadIds = new Set(leads.map((r) => r.id));
  const out: TimelineItem[] = [];
  const add = (table: string, row: Row, at: string | undefined, kind: string, title: string, body = '', meta = '') =>
    out.push({ at: at ?? '', kind, title, body, meta, ref: { table, row } });
  for (const r of rows(b, 'notes')) if (r.contact_id === contactId) add('notes', r, r.created_at, 'note', r.private === 'yes' ? 'Private note' : 'Note', r.body, r.author_email);
  for (const r of rows(b, 'activity')) if (r.contact_id === contactId) add('activity', r, r.occurred_at, 'activity', label(r.kind), detailText(r.detail), r.by_email);
  for (const r of rows(b, 'sms')) if (r.contact_id === contactId) add('sms', r, r.created_at, 'sms', r.direction === 'in' ? 'Text received' : 'Text sent', r.body, [r.counterpart, r.status].filter(Boolean).join(' · '));
  for (const r of rows(b, 'calls')) {
    if (r.contact_id === contactId) add('calls', r, r.created_at, 'call', `Call${r.status ? `: ${label(r.status)}` : ''}`, r.ai_transcript || r.outcome, [r.from, r.number_of].filter(Boolean).join(' → '));
  }
  for (const r of rows(b, 'emails')) {
    if ((email && lc(r.contact_email) === email) || (r.lead_id && leadIds.has(r.lead_id))) {
      add('emails', r, r.created_at, 'email', `${r.direction === 'in' ? 'Email received' : 'Email sent'}: ${r.subject || '(no subject)'}`, r.text, r.from_email);
    }
  }
  for (const r of leads) add('leads', r, r.created_at, 'lead', `${label(r.kind)}${r.address ? ` · ${r.address}` : ''}`, r.message, [r.status, r.offer_amount && `$${money(r.offer_amount)}`].filter(Boolean).join(' · '));
  for (const r of rows(b, 'appointments')) if (r.contact_id === contactId) add('appointments', r, r.starts_at, 'appointment', r.title || label(r.type), r.notes || r.outcome, [label(r.status), r.address].filter(Boolean).join(' · '));
  for (const r of rows(b, 'deals')) {
    const side = r.vendor_contact_id === contactId || (r.vendor_contact_id === undefined && email && lc(r.vendor_email) === email) ? 'Vendor' : r.buyer_contact_id === contactId || (r.buyer_contact_id === undefined && email && lc(r.buyer_email) === email) ? 'Buyer' : null;
    if (side) add('deals', r, r.created_at, 'deal', `Deal (${side.toLowerCase()}): ${r.address}`, '', [label(r.stage), label(r.status), r.sale_price && `$${money(r.sale_price)}`].filter(Boolean).join(' · '));
  }
  for (const r of rows(b, 'documents')) if (r.contact_id === contactId) add('documents', r, r.created_at, 'document', `Document: ${r.title}`, '', label(r.kind));
  return out.sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));
}

/** `under_offer` → "Under offer". */
export const label = (s: string | undefined) => {
  const t = (s ?? '').replace(/_/g, ' ').trim();
  return t ? t[0]!.toUpperCase() + t.slice(1) : '';
};

/** `780000` → `780,000`; anything not a plain number as it is. */
export const money = (s: string) => (/^-?\d+(\.\d+)?$/.test(s) ? Number(s).toLocaleString('en-AU', { maximumFractionDigits: 2 }) : s);

/** An activity's JSON detail as short text: `field: value` pairs, nested values left as JSON. */
export function detailText(json: string | undefined): string {
  if (!json || json === '{}') return '';
  try {
    const d = JSON.parse(json) as Record<string, unknown>;
    return Object.entries(d)
      .filter(([, v]) => v !== null && v !== '' && v !== undefined)
      .map(([k, v]) => `${label(k)}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
      .join('\n');
  } catch {
    return json;
  }
}

/** A listing's address from the import's columns: `2/14 Henry Street, Pakenham VIC 3810`. */
export const listingAddress = (r: Row) =>
  [[r.unit ? `${r.unit}/` : '', [r.street_number, r.street].filter(Boolean).join(' ')].join('').trim(), [r.suburb, r.state, r.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ');

/** Counts for the overview: each value of `column` in `table`, most first. */
export function tally(b: Backup, table: string, column: string): [string, number][] {
  const n = new Map<string, number>();
  for (const r of rows(b, table)) n.set(r[column] || '—', (n.get(r[column] || '—') ?? 0) + 1);
  return [...n.entries()].sort((a, c) => c[1] - a[1]);
}

/** Rows whose any cell contains every word of the query, case-insensitive. */
export function search(list: Row[], query: string): Row[] {
  const words = lc(query).split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  return list.filter((r) => {
    const hay = Object.values(r).join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** A time as the backup wrote it, for a person: UTC instants on the agency's clock, wall-clock times as they are. */
export function when(value: string | undefined, timeZone: string | undefined, dateOnly = false): string {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value)) {
    const opts: Intl.DateTimeFormatOptions = dateOnly ? { dateStyle: 'medium' } : { dateStyle: 'medium', timeStyle: 'short' };
    try {
      return new Intl.DateTimeFormat('en-AU', { ...opts, ...(timeZone ? { timeZone } : {}) }).format(new Date(value));
    } catch {
      return value;
    }
  }
  return value;
}

/** The mime type a photo or document should open as, from its name; plain bytes otherwise. */
export function mimeOf(path: string): string {
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase();
  const types: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf' };
  return (ext && types[ext]) || 'application/octet-stream';
}
