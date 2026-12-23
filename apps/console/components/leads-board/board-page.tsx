import Link from 'next/link';
import {
  BOARD_ROLES,
  BOARD_SINCE,
  BOARD_SOURCE_LABELS,
  BOARD_SOURCES,
  BOARD_STAGE_LABELS,
  BOARD_STAGES,
  BOARD_TEMPS,
  listLeadBoard,
  type BoardFilters,
  type BoardRow,
  type BoardStage,
  type BoardTemp,
  type LeadBoard,
} from '@repo/core/leads';
import { ExportLink } from '@/components/exports/export-link';
import hub from '@/components/live-hub/live-hub.module.css';
import { getConsoleDb } from '@/lib/db';
import { loadListingActor } from '@/lib/load-actor';
import { requireConsoleAccess } from '@/lib/require-console-access';
import s from './leads.module.css';
import { SelectAll } from './select-all';
import { homeHref, surfacePaths, tabPath, type LeadsSurface } from './paths';

/**
 * The leads board (ADR 0134; mock docs/mocks/leads/leads-list-1.html): every enquiry, inspection, appraisal, offer,
 * auction lead, email, text, missed call, meeting and social message in one table. Filters live in the URL, so Back
 * works and a filtered board can be sent to a colleague; nothing here needs JavaScript.
 */

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const oneOf = <T extends string>(list: readonly T[], v: string | undefined): T | undefined => (list as readonly string[]).includes(v ?? '') ? (v as T) : undefined;

/** The board's filters plus `more`: whether the More filters panel is open. */
type UiFilters = BoardFilters & { more?: 1 };
const MIN_SCORES = [80, 50] as const;

function parseFilters(sp: Params): UiFilters {
  const min = Number(first(sp.min));
  return {
    minScore: (MIN_SCORES as readonly number[]).includes(min) ? min : undefined,
    more: first(sp.more) === '1' ? 1 : undefined,
    stage: oneOf(BOARD_STAGES, first(sp.stage)),
    // `kind` is the old leads inbox's tab (offer, enquiry…): kept so its links still land on the same rows.
    source: oneOf(BOARD_SOURCES, first(sp.type) ?? first(sp.kind)),
    temp: oneOf(BOARD_TEMPS, first(sp.temp)),
    role: oneOf(BOARD_ROLES, first(sp.role)),
    agent: first(sp.agent)?.slice(0, 120),
    since: oneOf(BOARD_SINCE, first(sp.since)),
    q: first(sp.q)?.slice(0, 120),
    page: Number(first(sp.page)) || 1,
  };
}

const KEYS = { stage: 'stage', source: 'type', temp: 'temp', role: 'role', agent: 'agent', since: 'since', minScore: 'min', more: 'more', q: 'q', page: 'page' } as const;

function hrefWith(base: string, f: UiFilters, change: Partial<UiFilters>): string {
  const next: UiFilters = { ...f, page: undefined, ...change };
  const qs = new URLSearchParams();
  for (const [k, param] of Object.entries(KEYS) as [keyof UiFilters, string][]) {
    const v = next[k];
    if (v !== undefined && v !== '' && !(k === 'page' && v === 1)) qs.set(param, String(v));
  }
  const str = qs.toString();
  return str ? `${base}?${str}` : base;
}

const WHEN = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Australia/Sydney' });
const DAY = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Sydney' });
const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });

export const ROLE_LABEL: Record<(typeof BOARD_ROLES)[number], string> = { buyer: 'Buyer', seller: 'Seller', investor: 'Investor', landlord: 'Landlord', renter: 'Renter' };
const TEMP_LABEL: Record<BoardTemp, string> = { hot: 'Hot', warm: 'Warm', cold: 'Cold' };
const TEMP_TONE: Record<BoardTemp, string> = { hot: s.red!, warm: s.amber!, cold: s.grey! };
const STAGE_TONE: Record<BoardStage, string> = { new: s.blue!, contacted: s.amber!, qualified: s.green!, active: s.blue!, converted: s.green!, lost: s.grey!, closed: s.grey! };
const SINCE_LABEL = { today: 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days' } as const;
const CHANNEL_ICON: Record<string, string> = {
  Website: 'language',
  Email: 'mail',
  SMS: 'sms',
  'Phone call': 'call',
  Facebook: 'thumb_up',
  Instagram: 'photo_camera',
  Meeting: 'event',
  Zoom: 'videocam',
  'Added by agent': 'person_add',
  Portal: 'apartment',
  Import: 'upload_file',
};

export function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase();
}

function Icon({ name, size = 16, className = '' }: { name: string; size?: 15 | 16 | 17 | 18 | 20; className?: string }) {
  return <span className={`${hub.i} ${hub[`i${size}`]} ${className}`} aria-hidden="true">{name}</span>;
}

function Menu({ label, set, options, base, f, field }: { label: string; set: string | undefined; options: { value: string | undefined; label: string }[]; base: string; f: UiFilters; field: keyof BoardFilters }) {
  return (
    <details className={`${s.menu} ${set ? s.menuSet : ''}`}>
      <summary>
        <span>{set ? `${label}: ${set}` : label}</span>
        <Icon name="south" size={15} className={s.muted} />
      </summary>
      <div className={s.menuList}>
        {options.map((o) => (
          <Link key={o.label} href={hrefWith(base, f, { [field]: o.value })} className={`${s.menuItem} ${(o.value ?? undefined) === f[field] ? s.menuItemOn : ''}`}>
            {o.label}
          </Link>
        ))}
      </div>
    </details>
  );
}

/** The mock's bar colours: green from 80, blue from 70, amber from 40, grey below. */
export function scoreFill(n: number): string {
  return n >= 80 ? s.fillGreen! : n >= 70 ? s.fillBlue! : n >= 40 ? s.fillAmber! : s.fillGrey!;
}

export const SCORE_HELP = 'Lead score: worked out from the stage, the temperature, whether an agent has it, whether we know who it is, and its age. Never by AI.';

function Row({ r, surface, board }: { r: BoardRow; surface: LeadsSurface; board: string }) {
  const href = r.contactId ? tabPath(board, r.contactId, 'overview') : homeHref(r.home, surface);
  const contactLine = [r.phone, r.email].filter(Boolean).join(' · ');
  const under = r.offerAmount !== null ? `Offer ${AUD.format(r.offerAmount)}` : r.auctionAt ? `Auction ${DAY.format(r.auctionAt)}` : r.detail;
  return (
    <tr>
      <td className={s.checkCell}>
        <input type="checkbox" aria-label={`Select ${r.name}`} />
      </td>
      <td>
        <div className={s.who}>
          <div className={s.avatar}>{initials(r.name)}</div>
          <div style={{ minWidth: 0 }}>
            <div className={s.nameRow}>
              <Link href={href} className={s.name} title={r.name}>{r.name}</Link>
              <span className={s.tag}>#LD-{r.shortId}</span>
            </div>
            {contactLine ? <span className={s.contactLine} title={contactLine}>{contactLine}</span> : null}
          </div>
        </div>
      </td>
      <td>{r.role ? <span className={`${s.badge} ${s.grey}`} style={{ color: 'var(--on-surface)' }}>{ROLE_LABEL[r.role]}</span> : <span className={s.muted}>—</span>}</td>
      <td>
        {r.temp ? (
          <span className={`${s.badge} ${TEMP_TONE[r.temp]}`} title={r.tempByAi ? 'Rated by AI from what they wrote or said' : undefined}>
            <span className={s.dot} />
            {TEMP_LABEL[r.temp]}
          </span>
        ) : (
          <span className={s.muted}>—</span>
        )}
      </td>
      <td>
        {r.property ? <span className={s.addr}>{r.property}</span> : null}
        {under ? <span className={s.detail} title={under}>{under}</span> : r.property ? null : <span className={s.muted}>—</span>}
      </td>
      <td>
        <span className={s.source}>
          <Icon name={CHANNEL_ICON[r.channel] ?? 'inbox'} size={15} className={s.muted} />
          {r.channel}
        </span>
        <span className={`${s.tag}`} style={{ display: 'block', marginTop: 2 }}>{BOARD_SOURCE_LABELS[r.source]}</span>
      </td>
      <td className={`${s.small} ${s.agentCell}`}>{r.assigneeName ?? <span className={s.muted}>Unassigned</span>}</td>
      <td><span className={`${s.badge} ${STAGE_TONE[r.stage]}`}>{BOARD_STAGE_LABELS[r.stage]}</span></td>
      <td>
        {r.score !== null ? (
          <span className={s.likely} title={SCORE_HELP}>
            <span className={s.bar}><span className={`${s.barFill} ${scoreFill(r.score)}`} style={{ width: `${r.score}%` }} /></span>
            <span className={`${s.mono} ${r.score < 40 ? s.muted : ''}`}>{r.score}%</span>
          </span>
        ) : (
          <span className={s.muted}>—</span>
        )}
      </td>
      <td className={`${s.small} ${s.muted} ${s.nowrap}`}>{WHEN.format(r.at)}</td>
      <td>
        <Link href={href} className={s.view} title={r.contactId ? 'Open the lead workspace' : 'Not matched to a contact yet: opens where it lives'}>
          {r.contactId ? 'View' : 'Open'}
        </Link>
      </td>
    </tr>
  );
}

export async function LeadsBoardPage({ surface, searchParams }: { surface: LeadsSurface; searchParams: Promise<Params> }) {
  const session = await requireConsoleAccess(surface);
  const sp = await searchParams;
  const f = parseFilters(sp);
  const p = surfacePaths(surface);
  const base = p.board;
  // With listing links: an agent sees the leads that came through a listing they are named on.
  const actor = (await loadListingActor(session.actor.userId)) ?? session.actor;

  let board: LeadBoard | null = null;
  let error: string | null = null;
  try {
    board = await listLeadBoard(getConsoleDb(), actor, f);
  } catch (err) {
    error = err instanceof Error ? err.message : 'Failed to load leads';
  }

  const filtered = Boolean(f.stage || f.source || f.temp || f.role || f.agent || f.since || f.minScore || f.q);
  const moreOpen = Boolean(f.more || f.minScore);
  const c = board?.counts ?? { total: 0, week: 0, new: 0, unassigned: 0, qualified: 0, hot: 0, closed: 0 };
  const rate = c.total ? Math.round((c.qualified / c.total) * 100) : 0;
  const leadKind = f.source === 'enquiry' || f.source === 'inspection' || f.source === 'appraisal' || f.source === 'offer' ? f.source : undefined;

  return (
    <>
      <header className={s.topbar}>
        <nav aria-label="Workspace views" style={{ height: '100%', display: 'flex' }}>
          <Link href={base} aria-current="page" className={s.topTab}>
            <Icon name="person_search" />
            Leads &amp; Opportunities
          </Link>
        </nav>
        <span className={s.livePill}><span className={s.dot} />Live pipeline</span>
      </header>

      <div className={s.page}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--g-lg)' }}>
          <div className={s.headRow}>
            <div>
              <h1 className={s.h1}>{surface === 'agency' ? 'Leads' : 'My leads'}</h1>
              <p className={s.sub}>
                {surface === 'agency'
                  ? 'Every enquiry, inspection, auction, offer, email, text, call and meeting, in one place.'
                  : 'Your enquiries, texts, calls and meetings, and anyone who asked about a listing you are named on.'}
              </p>
            </div>
            <div className={s.actions}>
              {/* Portal enquiries arrive through the connected mailboxes and feeds: this is where they are connected. */}
              <Link href={p.integrations} className={s.btn}>
                <Icon name="sync" className={s.btnIcon} />
                Sync portals
              </Link>
              <Link href={p.newContact} className={s.btnDark}>
                <Icon name="add" className={s.btnIcon} />
                Add lead
              </Link>
            </div>
          </div>

          <section aria-label="Lead pipeline metrics" className={s.kpis}>
            <div className={s.kpi}>
              <div><span className={s.kpiNum}>{c.total}</span><span className={s.kpiLabel}>Total leads</span></div>
              <span className={`${s.mono} ${s.chip} ${s.grey}`}>+{c.week} week</span>
            </div>
            <div className={s.kpi}>
              <div><span className={s.kpiNum}>{c.new}</span><span className={s.kpiLabel}>New leads</span></div>
              <span className={`${s.mono} ${s.chip} ${s.blue}`}>{c.unassigned} unassigned</span>
            </div>
            <div className={s.kpi}>
              <div><span className={s.kpiNum}>{c.qualified}</span><span className={s.kpiLabel}>Qualified</span></div>
              <span className={`${s.mono} ${s.chip} ${s.green}`}>{rate}% rate</span>
            </div>
            <div className={s.kpi}>
              <div><span className={s.kpiNum}>{c.hot}</span><span className={s.kpiLabel}>Hot leads</span></div>
              <span className={`${s.mono} ${s.chip} ${s.red}`}>AI urgency</span>
            </div>
          </section>
        </div>

        <section aria-label="Lead management" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--g-md)' }}>
          <div className={s.sectionHead}>
            <h2 className={s.h2}>Lead management</h2>
            <div className={s.actions}>
              {filtered ? (
                <Link href={base} className={s.reset}>
                  <Icon name="close" size={15} />
                  Reset filters
                </Link>
              ) : null}
              <span className={`${s.mono} ${s.records}`}>{board?.matching ?? 0} records</span>
            </div>
          </div>

          <div className={s.filters}>
            <nav aria-label="Lead stage filters" className={s.pills}>
              <Link href={hrefWith(base, f, { stage: undefined })} className={f.stage ? s.pill : s.pillOn} aria-current={f.stage ? undefined : 'page'}>All leads</Link>
              {/* The design's seven pills; Closed joins them only while rows ended with no outcome exist (ADR 0134). */}
              {BOARD_STAGES.filter((st) => st !== 'closed' || c.closed > 0 || f.stage === 'closed').map((st) => (
                <Link key={st} href={hrefWith(base, f, { stage: st })} className={f.stage === st ? s.pillOn : s.pill} aria-current={f.stage === st ? 'page' : undefined}>
                  {BOARD_STAGE_LABELS[st]}
                </Link>
              ))}
            </nav>

            <form action={base} method="get" className={s.search} role="search">
              <Icon name="search" size={18} className={s.searchIcon} />
              {(Object.entries(KEYS) as [keyof UiFilters, string][])
                .filter(([k]) => k !== 'q' && k !== 'page' && f[k] !== undefined)
                .map(([k, param]) => <input key={param} type="hidden" name={param} value={String(f[k])} />)}
              <input className={s.searchInput} type="search" name="q" defaultValue={f.q ?? ''} placeholder="Search name, phone, email, property or lead ID…" aria-label="Search leads" />
            </form>

            <div className={s.pills}>
              <Menu label="Lead type" field="role" set={f.role ? ROLE_LABEL[f.role] : undefined} base={base} f={f}
                options={[{ value: undefined, label: 'All types' }, ...BOARD_ROLES.map((v) => ({ value: v, label: ROLE_LABEL[v] }))]} />
              <Menu label="Temperature" field="temp" set={f.temp ? TEMP_LABEL[f.temp] : undefined} base={base} f={f}
                options={[{ value: undefined, label: 'All temperatures' }, ...BOARD_TEMPS.map((v) => ({ value: v, label: TEMP_LABEL[v] }))]} />
              <Menu label="Source" field="source" set={f.source ? BOARD_SOURCE_LABELS[f.source] : undefined} base={base} f={f}
                options={[{ value: undefined, label: 'All sources' }, ...BOARD_SOURCES.map((v) => ({ value: v, label: BOARD_SOURCE_LABELS[v] }))]} />
              <Menu label="Assigned agent" field="agent" set={f.agent} base={base} f={f}
                options={[{ value: undefined, label: 'All agents' }, ...(board?.agents ?? []).map((a) => ({ value: a, label: a }))]} />
              <Menu label="Created date" field="since" set={f.since ? SINCE_LABEL[f.since] : undefined} base={base} f={f}
                options={[{ value: undefined, label: 'Any time' }, ...BOARD_SINCE.map((v) => ({ value: v, label: SINCE_LABEL[v] }))]} />
              <Link href={hrefWith(base, f, moreOpen ? { more: undefined, minScore: undefined } : { more: 1 })} className={`${s.pill} ${moreOpen ? s.moreOpen : ''}`} aria-expanded={moreOpen}>
                <Icon name="tune" size={15} className={s.muted} />
                More filters
              </Link>
            </div>

            {moreOpen ? (
              <div className={s.morePanel}>
                <div className={s.pills}>
                  <span className={`${s.small} ${s.muted}`}>Action likelihood:</span>
                  <Link href={hrefWith(base, f, { minScore: undefined, more: 1 })} className={f.minScore ? s.morePill : s.morePillOn}>Any</Link>
                  <Link href={hrefWith(base, f, { minScore: 80 })} className={f.minScore === 80 ? s.morePillOn : s.morePill}>80%+ High intent</Link>
                  <Link href={hrefWith(base, f, { minScore: 50 })} className={f.minScore === 50 ? s.morePillOn : s.morePill}>50%+ Moderate</Link>
                </div>
                {/* ADR 0104: the lead records of this filter, as the server scopes them. */}
                <ExportLink href={`/api/exports/leads?${new URLSearchParams(leadKind ? { kind: leadKind } : {})}`} className={s.reset}>
                  <Icon name="download" size={15} />
                  Export CSV
                </ExportLink>
              </div>
            ) : null}
          </div>

          {error ? (
            <p role="alert" className={s.alert}>{error}</p>
          ) : (
            <div className={s.tableCard}>
              {board && board.rows.length > 0 ? (
                <div className={s.tableScroll}>
                  <table className={s.table}>
                    <thead>
                      <tr>
                        <th className={s.checkCell}><SelectAll /></th>
                        <th>Lead</th>
                        <th>Role</th>
                        <th>Temp</th>
                        <th>Property interest</th>
                        <th>Source</th>
                        <th>Assigned agent</th>
                        <th>Stage</th>
                        <th>Likelihood</th>
                        <th className={s.thNowrap}>Date created</th>
                        <th>Analyses</th>
                      </tr>
                    </thead>
                    <tbody>
                      {board.rows.map((r) => <Row key={r.ref} r={r} surface={surface} board={base} />)}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className={s.empty}>
                  <p className={s.emptyTitle}>{filtered ? 'No leads match' : 'No leads yet'}</p>
                  <p className={s.emptyHint}>
                    {filtered ? 'Try another filter, or reset them.' : 'Enquiries, emails, texts, calls and meetings land here as soon as they arrive.'}
                  </p>
                </div>
              )}
              {board && board.matching > 0 ? (
                <div className={s.tableFoot}>
                  <span className={`${s.small} ${s.muted}`}>
                    Showing {board.rows.length} of {board.matching} records
                  </span>
                  <nav className={s.pager} aria-label="Pages">
                    <Link href={hrefWith(base, f, { page: board.page - 1 })} className={`${s.pageBtn} ${board.page <= 1 ? s.pageOff : ''}`} aria-disabled={board.page <= 1}>Previous</Link>
                    {pageList(board.page, board.pages).map((n, i) =>
                      n === null ? (
                        <span key={`gap-${i}`} className={s.muted}>…</span>
                      ) : (
                        <Link key={n} href={hrefWith(base, f, { page: n })} className={n === board!.page ? s.pageOn : s.pageBtn} aria-current={n === board!.page ? 'page' : undefined}>{n}</Link>
                      ),
                    )}
                    <Link href={hrefWith(base, f, { page: board.page + 1 })} className={`${s.pageBtn} ${board.page >= board.pages ? s.pageOff : ''}`} aria-disabled={board.page >= board.pages}>Next</Link>
                  </nav>
                </div>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

/** 1 … 4 5 6 … 9: the first, the last, and the pages next to this one. */
function pageList(page: number, pages: number): (number | null)[] {
  const keep = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out: (number | null)[] = [];
  keep.forEach((n, i) => {
    if (i > 0 && n - keep[i - 1]! > 1) out.push(null);
    out.push(n);
  });
  return out;
}
