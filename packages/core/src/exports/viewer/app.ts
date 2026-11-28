import { customerTimeline, label, listingAddress, loadBackup, mimeOf, money, search, tally, ViewerError, when, type Backup, type Entry, type Row, type TimelineItem } from './data';

/**
 * The offline viewer's screens (ADR 0108). Plain DOM: every value from the backup is set as text (never as HTML),
 * and links in the data are shown, not followed. The page's CSP allows no network at all, so nothing here could
 * send a byte anywhere even if it tried.
 */

type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string | boolean | ((e: Event) => void)> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false) el.setAttribute(k, v);
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}
const clear = (el: Element) => el.replaceChildren();
const app = () => document.getElementById('app')!;

let backup: Backup | null = null;
let tz: string | undefined;
const urls = new Map<string, string>();
/** A photo or document in the backup as a `blob:` URL, the only kind of image the page may show. */
function blobUrl(path: string): string | null {
  if (!backup?.files.has(path)) return null;
  let u = urls.get(path);
  if (!u) {
    u = URL.createObjectURL(new Blob([backup.files.get(path)! as BlobPart], { type: mimeOf(path) }));
    urls.set(path, u);
  }
  return u;
}

// ── Choosing the backup ──────────────────────────────────────────────────────

async function readFiles(list: { file: File; path: string }[]): Promise<Entry[]> {
  return Promise.all(list.map(async ({ file, path }) => ({ path, bytes: new Uint8Array(await file.arrayBuffer()) })));
}

/** A dropped folder, walked (Chrome, Edge, Firefox and Safari all give dropped folders as entries). */
async function walk(entry: FileSystemEntry, out: { file: File; path: string }[]): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
    out.push({ file, path: entry.fullPath.replace(/^\//, '') });
  } else if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      for (const e of batch) await walk(e, out);
    }
  }
}

function startScreen(error?: string) {
  const status = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });
  const err = h('p', { class: 'error', role: 'alert' }, error ?? '');
  if (!error) err.hidden = true;
  const open = async (list: { file: File; path: string }[]) => {
    if (!list.length) return;
    err.hidden = true;
    status.textContent = `Opening ${list.length === 1 ? list[0]!.file.name : `${list.length} files`}…`;
    // Let the message paint before the (synchronous) unzip.
    await new Promise((r) => setTimeout(r, 30));
    try {
      const b = loadBackup(await readFiles(list));
      show(b);
    } catch (e) {
      status.textContent = '';
      err.textContent = e instanceof ViewerError ? e.message : `That could not be opened (${e instanceof Error ? e.message : String(e)}).`;
      err.hidden = false;
    }
  };
  const zips = h('input', { type: 'file', accept: '.zip,application/zip', multiple: true, class: 'sr', id: 'pick-zip' });
  zips.addEventListener('change', () => void open([...(zips.files ?? [])].map((file) => ({ file, path: file.name }))));
  const folder = h('input', { type: 'file', multiple: true, class: 'sr', id: 'pick-folder' });
  folder.setAttribute('webkitdirectory', '');
  folder.addEventListener('change', () => void open([...(folder.files ?? [])].map((file) => ({ file, path: file.webkitRelativePath || file.name }))));
  const drop = h(
    'div',
    { class: 'drop' },
    h('p', {}, h('strong', {}, 'Drop the backup here')),
    h('p', {}, 'The backup .zip, with its photos and documents zips if you want them, or the folder you extracted.'),
    h(
      'div',
      { class: 'pick' },
      h('button', { class: 'btn', type: 'button', onclick: () => zips.click() }, 'Choose zip files'),
      h('button', { class: 'btn btnGhost', type: 'button', onclick: () => folder.click() }, 'Choose a folder'),
    ),
  );
  drop.addEventListener('dragover', (e) => {
    e.preventDefault();
    drop.classList.add('over');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    const items = [...(e.dataTransfer?.items ?? [])];
    const entries = items.map((i) => i.webkitGetAsEntry?.()).filter((x): x is FileSystemEntry => Boolean(x));
    void (async () => {
      const list: { file: File; path: string }[] = [];
      if (entries.length) for (const en of entries) await walk(en, list);
      else for (const file of [...(e.dataTransfer?.files ?? [])]) list.push({ file, path: file.name });
      await open(list);
    })();
  });
  clear(app());
  app().append(
    h(
      'main',
      { class: 'start' },
      h(
        'div',
        { class: 'startCard' },
        h('div', { class: 'brand' }, 'LocalAgentHub · Offline backup'),
        h('h1', {}, 'Open your backup'),
        h('p', { class: 'lead' }, 'See your customers, listings, leads, deals and calendar without internet. Read-only.'),
        drop,
        zips,
        folder,
        status,
        err,
        h(
          'ul',
          { class: 'points' },
          h('li', {}, 'Nothing is uploaded: the backup is read here, in this browser, and nowhere else.'),
          h('li', {}, 'This page cannot go online at all, even by mistake.'),
          h('li', {}, 'On Windows, extract the backup first (right-click, Extract All), then open viewer.html from the folder.'),
        ),
      ),
    ),
  );
}

// ── The app ──────────────────────────────────────────────────────────────────

type Col = { key: string; label: string; width: string; value?: (r: Row) => string };
type View = {
  id: string;
  label: string;
  table?: string;
  cols?: Col[];
  /** One select over the rows: its options from the data, and how a row matches. */
  filter?: { label: string; options: (b: Backup) => [string, string][]; match: (r: Row, v: string) => boolean };
  open?: (r: Row) => void;
};

const t = (r: Row, k: string) => r[k] ?? '';
const date = (k: string, dateOnly = false) => (r: Row) => when(r[k], tz, dateOnly);
const views = (): View[] => [
  { id: 'overview', label: 'Overview' },
  {
    id: 'customers', label: 'Customers', table: 'customers', open: (r) => openCustomer(r),
    cols: [
      { key: 'name', label: 'Name', width: '1.4fr' }, { key: 'email', label: 'Email', width: '1.4fr' }, { key: 'phone', label: 'Phone', width: '1fr' },
      { key: 'suburb', label: 'Suburb', width: '1fr' }, { key: 'roles', label: 'Roles', width: '1fr' }, { key: 'tags', label: 'Tags', width: '1fr' },
      { key: 'assigned_email', label: 'Assigned', width: '1.2fr' },
    ],
    filter: { label: 'Show', options: () => [['active', 'Active'], ['archived', 'Archived'], ['', 'All']], match: (r, v) => (v === 'archived' ? r.archived === 'yes' : r.archived !== 'yes') },
  },
  {
    id: 'listings', label: 'Listings', table: 'listings', open: (r) => openListing(r),
    cols: [
      { key: 'address', label: 'Address', width: '2fr', value: listingAddress }, { key: 'status', label: 'Status', width: '0.8fr', value: (r) => label(r.status) },
      { key: 'channel', label: 'For', width: '0.6fr', value: (r) => label(r.channel) }, { key: 'price_display', label: 'Price', width: '1.2fr' },
      { key: 'bedrooms', label: 'Beds', width: '0.5fr' }, { key: 'agent_emails', label: 'Agents', width: '1.4fr' }, { key: 'created_at', label: 'Added', width: '1fr', value: date('created_at', true) },
    ],
    filter: { label: 'Status', options: (b) => tally(b, 'listings', 'status').map(([v]) => [v, label(v)]), match: (r, v) => r.status === v },
  },
  {
    id: 'leads', label: 'Leads & enquiries', table: 'leads', open: (r) => openRow('leads', r, `${label(r.kind)} from ${r.name || r.email || 'someone'}`),
    cols: [
      { key: 'created_at', label: 'When', width: '1fr', value: date('created_at') }, { key: 'kind', label: 'Kind', width: '0.7fr', value: (r) => label(r.kind) },
      { key: 'name', label: 'Name', width: '1.1fr' }, { key: 'email', label: 'Email', width: '1.3fr' }, { key: 'address', label: 'Property', width: '1.6fr' },
      { key: 'status', label: 'Status', width: '0.7fr', value: (r) => label(r.status) }, { key: 'message', label: 'Message', width: '2fr' },
    ],
    filter: { label: 'Kind', options: (b) => tally(b, 'leads', 'kind').map(([v]) => [v, label(v)]), match: (r, v) => r.kind === v },
  },
  {
    id: 'deals', label: 'Deals', table: 'deals', open: (r) => openDeal(r),
    cols: [
      { key: 'address', label: 'Property', width: '1.8fr' }, { key: 'stage', label: 'Stage', width: '0.9fr', value: (r) => label(r.stage) },
      { key: 'status', label: 'Status', width: '0.7fr', value: (r) => label(r.status) }, { key: 'agent_email', label: 'Agent', width: '1.2fr' },
      { key: 'vendor_name', label: 'Vendor', width: '1fr' }, { key: 'buyer_name', label: 'Buyer', width: '1fr' },
      { key: 'sale_price', label: 'Sale price', width: '0.9fr', value: (r) => (r.sale_price ? `$${money(r.sale_price)}` : '') }, { key: 'settlement_date', label: 'Settles', width: '0.9fr' },
    ],
    filter: { label: 'Status', options: (b) => tally(b, 'deals', 'status').map(([v]) => [v, label(v)]), match: (r, v) => r.status === v },
  },
  {
    id: 'calendar', label: 'Calendar', table: 'appointments', open: (r) => openRow('appointments', r, r.title || label(r.type)),
    cols: [
      { key: 'starts_at', label: 'Starts', width: '1.1fr' }, { key: 'title', label: 'Title', width: '1.6fr' }, { key: 'type', label: 'Type', width: '0.8fr', value: (r) => label(r.type) },
      { key: 'status', label: 'Status', width: '0.8fr', value: (r) => label(r.status) }, { key: 'contact_name', label: 'With', width: '1.1fr' },
      { key: 'address', label: 'Where', width: '1.5fr', value: (r) => t(r, 'address') || t(r, 'location') }, { key: 'agent_email', label: 'Agent', width: '1.2fr' },
    ],
    filter: {
      label: 'Show',
      options: () => [['upcoming', 'Upcoming'], ['past', 'Past'], ['', 'All']],
      // Wall-clock times on each appointment's own clock against the as-of day: right to the day, which is what a list needs.
      match: (r, v) => (v === 'upcoming' ? t(r, 'starts_at') >= asOfDay() : t(r, 'starts_at') < asOfDay()),
    },
  },
  {
    id: 'emails', label: 'Emails', table: 'emails', open: (r) => openRow('emails', r, r.subject || '(no subject)', r.text),
    cols: [
      { key: 'created_at', label: 'When', width: '1fr', value: date('created_at') }, { key: 'direction', label: '', width: '0.5fr', value: (r) => (r.direction === 'in' ? 'In' : 'Out') },
      { key: 'subject', label: 'Subject', width: '2fr' }, { key: 'from_email', label: 'From', width: '1.3fr' }, { key: 'to_emails', label: 'To', width: '1.3fr' }, { key: 'status', label: 'Status', width: '0.7fr' },
    ],
  },
  {
    id: 'texts', label: 'Texts', table: 'sms', open: (r) => openRow('sms', r, `Text ${r.direction === 'in' ? 'from' : 'to'} ${r.contact_name || r.counterpart}`, r.body),
    cols: [
      { key: 'created_at', label: 'When', width: '1fr', value: date('created_at') }, { key: 'direction', label: '', width: '0.5fr', value: (r) => (r.direction === 'in' ? 'In' : 'Out') },
      { key: 'contact_name', label: 'Customer', width: '1.2fr', value: (r) => t(r, 'contact_name') || t(r, 'counterpart') }, { key: 'body', label: 'Message', width: '3fr' }, { key: 'status', label: 'Status', width: '0.7fr' },
    ],
  },
  {
    id: 'calls', label: 'Calls', table: 'calls', open: (r) => openRow('calls', r, `Call ${r.contact_name ? `with ${r.contact_name}` : `from ${r.from}`}`, r.ai_transcript),
    cols: [
      { key: 'created_at', label: 'When', width: '1fr', value: date('created_at') }, { key: 'contact_name', label: 'Customer', width: '1.2fr', value: (r) => t(r, 'contact_name') || t(r, 'from') },
      { key: 'kind', label: 'Kind', width: '0.8fr', value: (r) => label(r.kind) }, { key: 'status', label: 'Status', width: '0.8fr', value: (r) => label(r.status) },
      { key: 'outcome', label: 'Outcome', width: '1.2fr' }, { key: 'ai_transcript', label: 'Transcript', width: '2fr' },
    ],
  },
  {
    id: 'team', label: 'Team', table: 'team', open: (r) => openRow('team', r, t(r, 'name') || t(r, 'email')),
    cols: [{ key: 'name', label: 'Name', width: '1.2fr' }, { key: 'email', label: 'Email', width: '1.5fr' }, { key: 'role', label: 'Role', width: '0.8fr', value: (r) => label(r.role) }, { key: 'status', label: 'Status', width: '0.8fr', value: (r) => label(r.status) }, { key: 'joined_at', label: 'Joined', width: '1fr', value: date('joined_at', true) }],
  },
  { id: 'files', label: 'All files' },
];

let current = 'overview';
let main: HTMLElement;
let nav: HTMLElement;
const state: Record<string, { q: string; filter: string; sort?: { key: string; dir: 1 | -1 }; file?: string }> = {};
/** What a list shows first: today's customers, the calendar from the backup's day on. */
const DEFAULT_FILTER: Record<string, string> = { customers: 'active', calendar: 'upcoming' };
const asOfDay = () => (backup?.asOf ?? '').slice(0, 10) || new Date().toISOString().slice(0, 10);

function show(b: Backup) {
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
  backup = b;
  tz = b.manifest?.time_zone;
  const m = b.manifest;
  const asOf = b.asOf ? (m ? when(b.asOf, tz) : `${b.asOf} (an older backup: time not recorded)`) : 'unknown';
  nav = h('nav', { class: 'nav', 'aria-label': 'Sections' });
  main = h('main', { class: 'main' });
  clear(app());
  app().append(
    h(
      'div',
      { class: 'shell' },
      h(
        'header',
        { class: 'top' },
        h('span', { class: 'brand' }, 'LocalAgentHub'),
        h('span', { class: 'agency' }, m?.agency.name ?? 'Your backup'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn btnGhost', type: 'button', onclick: () => startScreen() }, 'Open another backup'),
      ),
      h(
        'div',
        { class: 'banner', role: 'note' },
        h('strong', {}, 'OFFLINE COPY · READ-ONLY'),
        h('span', {}, `Data as of ${asOf}`),
        m ? h('span', {}, m.scope === 'agency' ? 'Whole agency' : `Own book of ${m.prepared_for.name || m.prepared_for.email || 'one member'}`) : null,
        h('span', {}, 'Changes made since are not here.'),
      ),
      h('div', { class: 'body' }, nav, main),
    ),
  );
  current = 'overview';
  render();
}

function render() {
  closeDrawer();
  clear(nav);
  for (const v of views()) {
    if (v.table && !backup!.tables[v.table]) continue;
    const n = v.table ? backup!.tables[v.table]!.length : null;
    const btn = h('button', { class: 'navItem', type: 'button', onclick: () => go(v.id) }, h('span', {}, v.label), n !== null ? h('span', { class: 'count' }, n.toLocaleString('en-AU')) : null);
    if (v.id === current) btn.setAttribute('aria-current', 'page');
    nav.append(btn);
  }
  clear(main);
  const v = views().find((x) => x.id === current)!;
  if (v.id === 'overview') return overview();
  if (v.id === 'files') return allFiles();
  tableView(v);
}

const go = (id: string) => {
  current = id;
  render();
};

function overview() {
  const b = backup!;
  const n = (k: string) => (b.tables[k] ?? []).length;
  const stats = h('div', { class: 'stats' });
  for (const [id, table, text] of [
    ['customers', 'customers', 'Customers'], ['listings', 'listings', 'Listings'], ['leads', 'leads', 'Leads & enquiries'], ['deals', 'deals', 'Deals'],
    ['calendar', 'appointments', 'Appointments'], ['emails', 'emails', 'Emails'], ['texts', 'sms', 'Texts'], ['calls', 'calls', 'Calls'],
  ] as const) {
    if (!b.tables[table]) continue;
    stats.append(h('button', { class: 'stat', type: 'button', onclick: () => go(id) }, h('div', { class: 'statNum' }, n(table).toLocaleString('en-AU')), h('div', { class: 'statLabel' }, text)));
  }
  const bars = (title: string, pairs: [string, number][]) => {
    const max = Math.max(1, ...pairs.map((p) => p[1]));
    return h(
      'section',
      { class: 'card' },
      h('h3', {}, title),
      pairs.length
        ? h(
            'div',
            { class: 'bars' },
            ...pairs.slice(0, 8).map(([k, v]) => {
              const fill = h('div', { class: 'barFill' });
              fill.style.width = `${Math.round((v / max) * 100)}%`;
              return h('div', { class: 'bar' }, h('span', {}, label(k)), h('div', { class: 'barTrack' }, fill), h('span', { class: 'count' }, String(v)));
            }),
          )
        : h('p', { class: 'note' }, 'None.'),
    );
  };
  const upcoming = (b.tables.appointments ?? []).filter((r) => t(r, 'starts_at') >= asOfDay() && r.status !== 'cancelled').sort((x, y) => (t(x, 'starts_at') < t(y, 'starts_at') ? -1 : 1)).slice(0, 8);
  const recentLeads = [...(b.tables.leads ?? [])].sort((x, y) => (t(x, 'created_at') < t(y, 'created_at') ? 1 : -1)).slice(0, 8);
  const settled = (b.tables.deals ?? []).filter((r) => r.status === 'settled' && r.sale_price);
  const settledSum = settled.reduce((a, r) => a + Number(r.sale_price), 0);
  main.append(
    h('div', { class: 'viewHead' }, h('h2', {}, 'Overview')),
    h(
      'div',
      { class: 'over' },
      stats,
      h(
        'div',
        { class: 'cards' },
        bars('Listings by status', tally(b, 'listings', 'status')),
        bars('Deals by stage', tally(b, 'deals', 'stage')),
        bars('Leads by kind', tally(b, 'leads', 'kind')),
        h(
          'section',
          { class: 'card' },
          h('h3', {}, `Coming up from ${asOfDay()}`),
          upcoming.length
            ? h('div', { class: 'list' }, ...upcoming.map((r) => h('button', { class: 'listItem', type: 'button', onclick: () => openRow('appointments', r, r.title || label(r.type)) }, h('span', {}, r.title || label(r.type)), h('span', {}, r.starts_at))))
            : h('p', { class: 'note' }, 'Nothing booked.'),
        ),
        h(
          'section',
          { class: 'card' },
          h('h3', {}, 'Latest leads'),
          recentLeads.length
            ? h('div', { class: 'list' }, ...recentLeads.map((r) => h('button', { class: 'listItem', type: 'button', onclick: () => openRow('leads', r, `${label(r.kind)} from ${r.name || r.email}`) }, h('span', {}, `${r.name || r.email} · ${label(r.kind)}`), h('span', {}, when(r.created_at, tz, true)))))
            : h('p', { class: 'note' }, 'None.'),
        ),
        settled.length
          ? h(
              'section',
              { class: 'card' },
              h('h3', {}, 'Settled sales'),
              h('div', { class: 'statNum' }, `$${money(String(settledSum))}`),
              h('p', { class: 'note' }, `The sum of the sale prices of ${settled.length} settled deal${settled.length === 1 ? '' : 's'}, as recorded.`),
            )
          : null,
      ),
    ),
  );
}

/**
 * One choice among a few, as buttons. Not a <select>: WebKit styles its own select with an internal stylesheet that
 * this page's CSP refuses, so in Safari a select would break, and a console fills with refusals.
 */
function chips(name: string, options: [string, string][], get: () => string, set: (k: string) => void): HTMLElement {
  const group = h('div', { class: 'filters', role: 'group', 'aria-label': name });
  const draw = () =>
    group.replaceChildren(
      ...options.map(([k, text]) => {
        const on = get() === k;
        return h('button', { class: `chip${on ? ' chipOn' : ''}`, type: 'button', 'aria-pressed': String(on), onclick: () => (set(k), draw()) }, text);
      }),
    );
  draw();
  return group;
}

/** A sortable, searchable, virtual table: only the rows in view are in the page, so 100,000 rows scroll smoothly. */
function grid(all: Col[], rows: Row[], onOpen: (r: Row) => void, sort: { key: string; dir: 1 | -1 } | undefined, onSort: (key: string) => void): HTMLElement {
  // A narrow window gets the first three columns; every field is still one tap away in the row's drawer.
  const cols = matchMedia('(max-width: 760px)').matches ? all.slice(0, 3) : all;
  const template = cols.map((c) => `minmax(0, ${c.width})`).join(' ');
  const head = h('div', { class: 'thead', role: 'row' });
  head.style.gridTemplateColumns = template;
  for (const c of cols) {
    const th = h('button', { class: 'th', type: 'button', role: 'columnheader', onclick: () => onSort(c.key) }, c.label);
    if (sort?.key === c.key) th.setAttribute('aria-sort', sort.dir === 1 ? 'ascending' : 'descending');
    head.append(th);
  }
  const scroll = h('div', { class: 'scroll', role: 'rowgroup', tabindex: '0' });
  const spacer = h('div');
  const ROW = 40;
  spacer.style.height = `${rows.length * ROW}px`;
  scroll.append(spacer);
  if (!rows.length) scroll.append(h('div', { class: 'empty' }, 'Nothing here.'));
  let drawn = '';
  const paint = () => {
    const from = Math.max(0, Math.floor(scroll.scrollTop / ROW) - 10);
    const to = Math.min(rows.length, Math.ceil((scroll.scrollTop + scroll.clientHeight) / ROW) + 10);
    if (drawn === `${from}:${to}`) return;
    drawn = `${from}:${to}`;
    for (const el of [...scroll.querySelectorAll('.tr')]) el.remove();
    for (let i = from; i < to; i += 1) {
      const r = rows[i]!;
      const tr = h('div', { class: 'tr', role: 'row', tabindex: '0', onclick: () => onOpen(r), onkeydown: (e) => (e as KeyboardEvent).key === 'Enter' && onOpen(r) });
      tr.style.top = `${i * ROW}px`;
      tr.style.gridTemplateColumns = template;
      for (const c of cols) {
        const v = c.value ? c.value(r) : t(r, c.key);
        tr.append(h('div', { class: 'td', role: 'cell', title: v.length > 40 ? v.slice(0, 500) : '' }, v));
      }
      scroll.append(tr);
    }
  };
  scroll.addEventListener('scroll', () => requestAnimationFrame(paint));
  new ResizeObserver(() => {
    drawn = '';
    paint();
  }).observe(scroll);
  return h('div', { class: 'grid', role: 'table' }, head, scroll);
}

function sorted(rows: Row[], cols: Col[], sort?: { key: string; dir: 1 | -1 }): Row[] {
  if (!sort) return rows;
  const col = cols.find((c) => c.key === sort.key);
  const val = (r: Row) => (col?.value ? col.value(r) : t(r, sort.key));
  const num = (s: string) => (/^-?\$?[\d,]+(\.\d+)?$/.test(s) ? Number(s.replace(/[$,]/g, '')) : null);
  return [...rows].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    const nx = num(x);
    const ny = num(y);
    const c = nx !== null && ny !== null ? nx - ny : x.localeCompare(y, 'en-AU', { numeric: true });
    return c * sort.dir;
  });
}

function tableView(v: View) {
  const all = backup!.tables[v.table!] ?? [];
  const s = (state[v.id] ??= { q: '', filter: DEFAULT_FILTER[v.id] ?? '' });
  const input = h('input', { class: 'search', type: 'search', placeholder: `Search ${v.label.toLowerCase()}`, 'aria-label': `Search ${v.label.toLowerCase()}`, value: s.q });
  const shown = h('span', { class: 'shown' });
  const holder = h('div');
  holder.style.display = 'contents';
  const draw = () => {
    let rows = search(all, s.q);
    if (v.filter && s.filter) rows = rows.filter((r) => v.filter!.match(r, s.filter));
    rows = sorted(rows, v.cols!, s.sort);
    shown.textContent = `${rows.length.toLocaleString('en-AU')} of ${all.length.toLocaleString('en-AU')}`;
    holder.replaceChildren(
      grid(v.cols!, rows, v.open ?? ((r) => openRow(v.table!, r, v.label)), s.sort, (key) => {
        s.sort = s.sort?.key === key ? { key, dir: s.sort.dir === 1 ? -1 : 1 } : { key, dir: 1 };
        draw();
      }),
    );
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      s.q = input.value;
      draw();
    }, 120);
  });
  const head = h('div', { class: 'viewHead' }, h('h2', {}, v.label), input);
  if (v.filter) {
    const opts = v.filter.options(backup!);
    if (!opts.some(([k]) => k === '')) opts.push(['', 'All']);
    head.append(chips(v.filter.label, opts, () => s.filter, (k) => ((s.filter = k), draw())));
  }
  head.append(shown);
  main.append(head, holder);
  draw();
}

/** Every file of the backup, every column: nothing the export wrote is out of reach. */
function allFiles() {
  const names = Object.keys(backup!.tables).sort();
  const s = (state.files ??= { q: '', filter: '', file: names.includes('customers') ? 'customers' : names[0] });
  const input = h('input', { class: 'search', type: 'search', placeholder: 'Search this file', 'aria-label': 'Search this file', value: s.q });
  const shown = h('span', { class: 'shown' });
  const holder = h('div');
  holder.style.display = 'contents';
  const draw = () => {
    const all = backup!.tables[s.file!] ?? [];
    const keys = all[0] ? Object.keys(all[0]) : [];
    const cols: Col[] = keys.slice(0, 8).map((k) => ({ key: k, label: k, width: '1fr' }));
    const rows = sorted(search(all, s.q), cols, s.sort);
    shown.textContent = `${rows.length.toLocaleString('en-AU')} of ${all.length.toLocaleString('en-AU')} · ${keys.length} columns (open a row for all)`;
    holder.replaceChildren(
      grid(cols, rows, (r) => openRow(s.file!, r, `${s.file}.csv`), s.sort, (key) => {
        s.sort = s.sort?.key === key ? { key, dir: s.sort.dir === 1 ? -1 : 1 } : { key, dir: 1 };
        draw();
      }),
    );
  };
  input.addEventListener('input', () => {
    s.q = input.value;
    draw();
  });
  const pick = chips('File', names.map((n) => [n, `${n}.csv · ${backup!.tables[n]!.length.toLocaleString('en-AU')}`]), () => s.file ?? '', (k) => {
    s.file = k;
    s.sort = undefined;
    draw();
  });
  main.append(h('div', { class: 'viewHead' }, h('h2', {}, 'All files'), input, shown), h('div', { class: 'fileChips' }, pick), holder);
  draw();
}

// ── The drawer ───────────────────────────────────────────────────────────────

let drawer: HTMLElement | null = null;
let scrim: HTMLElement | null = null;
let returnFocus: HTMLElement | null = null;

function closeDrawer() {
  drawer?.remove();
  scrim?.remove();
  drawer = scrim = null;
  returnFocus?.focus();
  returnFocus = null;
}

function openDrawer(title: string, sub: string, ...sections: Child[]) {
  const keepFocus = (document.activeElement as HTMLElement | null) ?? null;
  closeDrawer();
  returnFocus = keepFocus;
  scrim = h('div', { class: 'scrim', onclick: () => closeDrawer() });
  const close = h('button', { class: 'btn btnGhost close', type: 'button', onclick: () => closeDrawer() }, 'Close');
  drawer = h(
    'aside',
    { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'drawerHead' }, h('div', {}, h('h2', {}, title), sub ? h('div', { class: 'drawerSub' }, sub) : null), close),
    h('div', { class: 'drawerBody' }, ...sections),
  );
  document.body.append(scrim, drawer);
  close.focus();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && drawer) closeDrawer();
});

const section = (title: string, ...children: Child[]) => h('section', { class: 'section' }, h('h3', {}, title), ...children);
/** Every field of a row, empty ones left out; times in the agency's clock. */
function facts(r: Row, skip: string[] = []): HTMLElement {
  const dl = h('dl', { class: 'facts' });
  for (const [k, v] of Object.entries(r)) {
    if (!v || skip.includes(k)) continue;
    dl.append(h('dt', {}, label(k)), h('dd', {}, /_at$/.test(k) ? when(v, tz) : v));
  }
  return dl;
}
const body = (text: string | undefined) => {
  if (!text) return null;
  const p = h('p', { class: 'eventBody' }, text);
  const more = h('button', { class: 'more', type: 'button' }, 'Show all');
  more.addEventListener('click', () => {
    p.classList.toggle('open');
    more.textContent = p.classList.contains('open') ? 'Show less' : 'Show all';
  });
  return text.length > 400 || text.split('\n').length > 6 ? h('div', {}, p, more) : p;
};

function openRow(table: string, r: Row, title: string, text?: string) {
  const doc = table === 'documents' && r.file ? r.file : null;
  const url = doc ? blobUrl(doc) : null;
  openDrawer(
    title,
    `${table}.csv`,
    text ? section('Text', body(text)) : null,
    doc ? section('File', url ? h('a', { href: url, download: doc.slice(doc.lastIndexOf('/') + 1), class: 'btn btnGhost' }, 'Save a copy') : h('p', { class: 'note' }, 'Choose the documents zip too, to open this file.')) : null,
    section('All fields', facts(r)),
  );
}

/** The history's filter names. */
const KIND: Record<string, string> = { note: 'Notes', activity: 'Activity', sms: 'Texts', call: 'Calls', email: 'Emails', lead: 'Leads', appointment: 'Appointments', deal: 'Deals', document: 'Documents' };

function timelineList(items: TimelineItem[]): HTMLElement {
  const kinds = [...new Set(items.map((i) => i.kind))];
  let on = '';
  const list = h('div', { class: 'timeline' });
  const chips = h('div', { class: 'filters' });
  const draw = () => {
    chips.replaceChildren(
      ...['', ...kinds].map((k) => {
        const n = k ? items.filter((i) => i.kind === k).length : items.length;
        return h('button', { class: `chip${on === k ? ' chipOn' : ''}`, type: 'button', 'aria-pressed': String(on === k), onclick: () => ((on = k), draw()) }, `${k ? (KIND[k] ?? label(k)) : 'Everything'} ${n}`);
      }),
    );
    const shown = items.filter((i) => !on || i.kind === on);
    list.replaceChildren(
      ...(shown.length
        ? shown.map((i) =>
            h(
              'article',
              { class: 'event' },
              h('div', { class: 'eventTop' }, h('span', { class: 'eventTitle' }, i.title), h('span', { class: 'eventWhen' }, when(i.at, tz))),
              i.meta ? h('div', { class: 'eventMeta' }, i.meta) : null,
              body(i.body),
              i.ref ? h('button', { class: 'more', type: 'button', onclick: () => openRow(i.ref!.table, i.ref!.row, i.title, i.body) }, 'Every field') : null,
            ),
          )
        : [h('p', { class: 'note' }, 'No history.')]),
    );
  };
  draw();
  return h('div', { class: 'section' }, chips, list);
}

function openCustomer(c: Row) {
  const b = backup!;
  const needs = (b.tables.buyer_requirements ?? []).filter((r) => r.contact_id === c.id);
  const props = (b.tables.customer_properties ?? []).filter((r) => r.contact_id === c.id);
  const tags = [...(c.roles ? c.roles.split(',') : []), ...(c.tags ? c.tags.split(',') : [])].map((x) => x.trim()).filter(Boolean);
  openDrawer(
    c.name || c.email || 'Customer',
    [c.email, c.phone].filter(Boolean).join(' · ') + (c.archived === 'yes' ? ' · Archived' : ''),
    tags.length ? h('div', {}, ...tags.map((x) => h('span', { class: 'chip' }, label(x)))) : null,
    section('Details', facts(c, ['name', 'roles', 'tags'])),
    needs.length ? section('Looking for', ...needs.map((r) => facts(r, ['id', 'contact_id', 'contact_name']))) : null,
    props.length ? section('Properties', ...props.map((r) => facts(r, ['id', 'contact_id', 'contact_name', 'property_id']))) : null,
    section('History', timelineList(customerTimeline(b, c.id ?? ''))),
  );
}

function openListing(l: Row) {
  const b = backup!;
  const photos = (b.tables.photos ?? []).filter((r) => r.listing_id === l.id).sort((x, y) => Number(x.order) - Number(y.order));
  const urlsFor = photos.map((p) => ({ p, url: blobUrl(p.file ?? '') }));
  const have = urlsFor.filter((x) => x.url);
  const prices = (b.tables.price_history ?? []).filter((r) => r.listing_id === l.id).sort((x, y) => (t(x, 'changed_at') < t(y, 'changed_at') ? 1 : -1));
  const leads = (b.tables.leads ?? []).filter((r) => r.listing_id === l.id);
  const deals = (b.tables.deals ?? []).filter((r) => r.listing_id === l.id);
  openDrawer(
    listingAddress(l) || 'Listing',
    [label(l.status), label(l.channel), l.price_display].filter(Boolean).join(' · '),
    photos.length
      ? section(
          'Photos',
          have.length ? h('div', { class: 'photos' }, ...have.map(({ p, url }) => h('img', { src: url!, alt: p.caption || `Photo of ${listingAddress(l)}`, loading: 'lazy' }))) : null,
          have.length < photos.length ? h('p', { class: 'note' }, `${photos.length - have.length} photo${photos.length - have.length === 1 ? '' : 's'} not loaded: choose the photos zips too.`) : null,
        )
      : null,
    l.headline || l.description ? section('Advertisement', l.headline ? h('strong', {}, l.headline) : null, body(l.description)) : null,
    prices.length ? section('Price history', ...prices.map((r) => h('div', { class: 'eventMeta' }, `${when(r.changed_at, tz, true)}: ${r.old_display || '—'} → ${r.new_display || '—'}`))) : null,
    leads.length ? section(`Leads (${leads.length})`, h('div', { class: 'list' }, ...leads.map((r) => h('button', { class: 'listItem', type: 'button', onclick: () => openRow('leads', r, `${label(r.kind)} from ${r.name || r.email}`) }, h('span', {}, `${r.name || r.email} · ${label(r.kind)}`), h('span', {}, when(r.created_at, tz, true)))))) : null,
    deals.length ? section('Deals', h('div', { class: 'list' }, ...deals.map((r) => h('button', { class: 'listItem', type: 'button', onclick: () => openDeal(r) }, h('span', {}, `${label(r.stage)} · ${label(r.status)}`), h('span', {}, r.sale_price ? `$${money(r.sale_price)}` : ''))))) : null,
    section('All fields', facts(l, ['description', 'photo_urls', 'floorplan_urls'])),
  );
}

function openDeal(d: Row) {
  const b = backup!;
  const conditions = (b.tables.deal_conditions ?? []).filter((r) => r.deal_id === d.id).sort((x, y) => Number(x.order) - Number(y.order));
  const history = (b.tables.deal_history ?? []).filter((r) => r.deal_id === d.id).sort((x, y) => (t(x, 'created_at') < t(y, 'created_at') ? 1 : -1));
  openDrawer(
    d.address || 'Deal',
    [label(d.stage), label(d.status), d.sale_price ? `$${money(d.sale_price)}` : ''].filter(Boolean).join(' · '),
    conditions.length ? section('Conditions', ...conditions.map((r) => h('div', { class: 'eventMeta' }, `${r.done_at ? '✓' : '○'} ${r.label}${r.due_on ? ` · due ${r.due_on}` : ''}${r.done_at ? ` · done ${when(r.done_at, tz, true)}` : ''}`))) : null,
    history.length ? section('History', ...history.map((r) => h('div', { class: 'eventMeta' }, `${when(r.created_at, tz)}: ${label(r.kind)}${r.by_email ? ` by ${r.by_email}` : ''}${r.note ? `: ${r.note}` : ''}`))) : null,
    section('Commission (as recorded)', facts({ basis: d.commission_basis ?? '', rate: d.commission_rate ?? '', fixed: d.commission_fixed ?? '', agent_split: d.agent_split ?? '', paid_on: d.commission_paid_on ?? '' })),
    section('All fields', facts(d)),
  );
}

startScreen();
