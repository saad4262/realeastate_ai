import Link from 'next/link';
import { PickContact, PickedBar } from './pick-contact';
import {
  CONTACT_ROLE_LABELS,
  CONTACT_ROLES,
  CONTACT_SOURCE_LABELS,
  CONTACT_SOURCES,
  contactCode,
  followUp,
  initials,
  percentChange,
  shortAgo,
  type ContactAssignee,
  type ContactDirectoryStats,
  type ContactListQuery,
  type ContactPage,
  type ContactRoleKind,
  type ContactRow,
} from '@repo/core/contacts';
import type { SavedFilter } from '@repo/core/template-email';
import { hubFontVars } from '@/components/live-hub/fonts';
import { SaveFilterForm } from '@/components/bulk-email/islands';
import { ExportLink } from '../exports/export-link';
import { FilterSelect } from './crm-islands';
import s from './crm.module.css';

/**
 * CRM & Contacts (ADR 0018; Stitch "Remix of CRM and Contacts", mocks docs/mocks/crm-contacts) — the agency's
 * `/customers` and the agent's `/my-contacts`, one component. A server component: search, segments, filters, view and
 * page all live in the URL (a GET form), so Back works and a filtered list can be sent to a colleague. Opening a person
 * is a page of its own (`/customers/<id>`), not the design's popup.
 *
 * What is IN the list was decided by can() and its SQL twin in packages/core; this only draws it. Every figure is SQL's.
 */

type View = 'list' | 'grid';

const ROLE_TONE: Record<ContactRoleKind, string | undefined> = {
  buyer: s.tBlue,
  seller: s.tPlain,
  landlord: s.tOk,
  tenant: s.tWarn,
  investor: s.tBlue,
  prospect: s.tQuiet,
  past_client: s.tOk,
  referral_partner: s.tQuiet,
};

const ROLE_PLURAL: Record<ContactRoleKind, string> = {
  buyer: 'Buyers',
  seller: 'Sellers',
  landlord: 'Landlords',
  tenant: 'Tenants',
  investor: 'Investors',
  prospect: 'Prospects',
  past_client: 'Past clients',
  referral_partner: 'Partners',
};

/** A lead's stage, as the Relationship column says it. */
export const STAGE: Record<string, { label: string; tone: string | undefined }> = {
  new: { label: 'New lead', tone: s.tBlue },
  contacted: { label: 'Contacted', tone: s.tQuiet },
  qualified: { label: 'Qualified', tone: s.tOk },
  nurture: { label: 'Nurture', tone: s.tWarn },
  closed: { label: 'Closed', tone: s.tQuiet },
};

const ADDED = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Sydney' });
const N = new Intl.NumberFormat('en-AU');

/** The URL for this directory with these filters — what every link and the pager use. */
function hrefFor(basePath: string, query: Partial<ContactListQuery>, page: number, view: View = 'list'): string {
  const p = new URLSearchParams();
  if (query.q) p.set('q', query.q);
  if (query.role) p.set('role', query.role);
  if (query.tag) p.set('tag', query.tag);
  if (query.source) p.set('source', query.source);
  if (query.assigned) p.set('assigned', query.assigned);
  if (query.archived) p.set('archived', query.archived);
  if (view === 'grid') p.set('view', 'grid');
  if (page > 1) p.set('page', String(page));
  const q = p.toString();
  return q ? `${basePath}?${q}` : basePath;
}

export function Icon({ name, size }: { name: string; size?: number }) {
  return (
    <span className={s.ic} style={size ? { fontSize: size } : undefined} aria-hidden="true">
      {name}
    </span>
  );
}

/** The cards' little trend line: people added in each of the last six months, drawn to the card's own scale. */
function Spark({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => `${(i * 60) / Math.max(values.length - 1, 1) + 2},${28 - (v / max) * 24}`).join(' ');
  return (
    <svg className={s.spark} viewBox="0 0 64 32" fill="none" aria-hidden="true">
      <polyline points={pts} stroke={color} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Kpi({ icon, tone, label, value, note, spark, sparkColor }: { icon: string; tone: string | undefined; label: string; value: number; note: React.ReactNode; spark: number[]; sparkColor: string }) {
  return (
    <div className={s.kpi}>
      <div className={s.kpiMain}>
        <div className={`${s.kpiIcon} ${tone ?? ''}`}>
          <Icon name={icon} size={19} />
        </div>
        <div style={{ minWidth: 0 }}>
          <p className={s.kpiLabel}>{label}</p>
          <p className={s.kpiValue}>{N.format(value)}</p>
          {note}
        </div>
      </div>
      <Spark values={spark} color={sparkColor} />
    </div>
  );
}

function Trend({ change }: { change: number | null }) {
  if (change === null) return <p className={s.kpiNote}>Nothing to compare yet</p>;
  return (
    <p className={`${s.kpiNote} ${change >= 0 ? s.kpiUp : s.kpiDown}`}>
      <Icon name={change >= 0 ? 'arrow_upward' : 'arrow_downward'} size={14} />
      <span>
        {change >= 0 ? '+' : ''}
        {change}% this month
      </span>
    </p>
  );
}

function FollowUpChip({ at, now }: { at: Date | null; now: Date }) {
  if (!at) return <span className={s.muted}>—</span>;
  const f = followUp(at, now);
  const tone = f.tone === 'overdue' ? s.tBad : f.tone === 'soon' ? s.tBlue : s.tPlain;
  return (
    <span className={`${s.pillSq} ${tone} ${s.tight}`} style={{ textAlign: 'center' }}>
      {f.day}
      {f.time ? (
        <>
          <br />
          {f.time}
        </>
      ) : null}
    </span>
  );
}

function Roles({ row }: { row: ContactRow }) {
  // The design's one role pill; tags stay on the Tag filter and the contact's page.
  if (!row.roles.length) return <span className={s.muted}>—</span>;
  return <span className={`${s.pill} ${ROLE_TONE[row.roles[0]!] ?? ''}`}>{row.roles.map((r) => CONTACT_ROLE_LABELS[r]).join(' + ')}</span>;
}

export function Stage({ stage }: { stage: string | null }) {
  const st = stage ? STAGE[stage] : null;
  return st ? <span className={`${s.pill} ${st.tone ?? ''}`}>{st.label}</span> : <span className={s.muted}>—</span>;
}

function Assignee({ name }: { name: string | null }) {
  if (!name) {
    return (
      <span className={s.who} style={{ gap: 8 }}>
        <span className={s.avatarNone}>
          <Icon name="person" size={14} />
        </span>
        <span className={`${s.small} ${s.muted}`}>Unassigned</span>
      </span>
    );
  }
  const [firstName, ...rest] = name.split(' ');
  return (
    <span className={s.who} style={{ gap: 8 }}>
      <span className={s.avatarSm}>{initials(name)}</span>
      <span className={`${s.small} ${s.tight}`}>
        {firstName}
        {rest.length ? (
          <>
            <br />
            {rest.join(' ')}
          </>
        ) : null}
      </span>
    </span>
  );
}

function Activity({ row, now }: { row: ContactRow; now: Date }) {
  if (!row.lastActivity) return <span className={s.muted}>—</span>;
  return (
    <span className={`${s.small} ${s.variant} ${s.tight}`}>
      {shortAgo(row.lastActivity.at, now)}
      <br />
      <span className={s.muted}>({row.lastActivity.channel === 'email' ? 'Email' : 'Enquiry'})</span>
    </span>
  );
}

/** Up to five page numbers around this one, like the design's pager. */
function pageNumbers(page: number, last: number): number[] {
  const start = Math.max(1, Math.min(page - 2, last - 4));
  return Array.from({ length: Math.min(5, last) }, (_, i) => start + i);
}

export function ContactDirectory({
  page,
  query,
  view,
  basePath,
  title,
  subtitle,
  assignees,
  tags,
  stats,
  savedViews,
}: {
  page: ContactPage;
  query: Partial<ContactListQuery>;
  view: View;
  basePath: string;
  title: string;
  subtitle: string;
  /** Members to filter by. Empty unless this actor may assign (can()). */
  assignees: ContactAssignee[];
  /** ADR 0107: every tag on the people this actor sees, for the filter. */
  tags: string[];
  stats: ContactDirectoryStats;
  /** The person's own saved filters (the same ones Bulk email sends to). */
  savedViews: SavedFilter[];
}) {
  const now = new Date();
  const filtered = Boolean(query.q || query.role || query.tag || query.source || query.assigned || query.archived);
  const first = (page.page - 1) * page.pageSize + 1;
  const last = first + page.rows.length - 1;
  const lastPage = Math.max(1, Math.ceil(page.total / page.pageSize));
  const withRole = (role: ContactRoleKind | undefined) => hrefFor(basePath, { ...query, role }, 1, view);
  const monthly = stats.monthly;
  // The total's line is the running count, so it climbs as the book grows.
  const running = monthly.map((_, i) => stats.total - monthly.slice(i + 1).reduce((a, b) => a + b, 0));

  return (
    <div data-full-bleed className={`${s.root} ${hubFontVars}`}>
      <header className={s.topbar}>
        <span className={s.topTab} aria-current="page">
          <Icon name="contacts" size={16} />
          <span>{title}</span>
        </span>
        <span className={s.synced} title="Every figure here is read from the database when the page loads">
          <span className={s.syncedDot} />
          CRM Synced
        </span>
      </header>

      <div className={s.page}>
        <div className={s.head}>
          <div className={s.headLeft}>
            <div className={s.headIcon}>
              <Icon name="group" size={22} />
            </div>
            <div>
              <h1 className={s.h1}>{title}</h1>
              <p className={s.sub}>{subtitle}</p>
            </div>
          </div>
          {page.mayCreate ? (
            <div className={s.headActions}>
              {/* Whoever may add a contact may import them (contact_import:create, the same rule). */}
              <Link href={`${basePath}/import`} className={s.btn}>
                <Icon name="cloud_upload" size={17} />
                <span>Import Contacts</span>
              </Link>
              <Link href={`${basePath}/new`} className={s.btnBlue}>
                <Icon name="add" size={17} />
                <span>Add Contact</span>
              </Link>
            </div>
          ) : null}
        </div>

        <section aria-label="Contact database metrics" className={s.kpis}>
          <Kpi icon="groups" tone={s.kpiIconBlue} label="Total Contacts" value={stats.total} note={<Trend change={percentChange(stats.total, stats.total - stats.newThisMonth)} />} spark={running} sparkColor="#1D4ED8" />
          <Kpi icon="check_circle" tone={s.kpiIconOk} label="Active Clients" value={stats.active} note={<p className={s.kpiNote}>With an open lead</p>} spark={monthly} sparkColor="#1E5631" />
          <Kpi icon="person_add" tone={s.kpiIconQuiet} label="New Contacts" value={stats.newThisMonth} note={<Trend change={percentChange(stats.newThisMonth, stats.newLastMonth)} />} spark={monthly} sparkColor="#5F5E5E" />
          <Kpi
            icon="event_upcoming"
            tone={s.kpiIconWarn}
            label="Follow-ups Due"
            value={stats.followUpsDue}
            note={<p className={`${s.kpiNote} ${stats.followUpsDue ? s.kpiWarn : ''}`}>{stats.followUpsDue ? 'Requires attention' : 'Nothing due'}</p>}
            spark={monthly}
            sparkColor="#B45309"
          />
        </section>

        <nav aria-label="Contact segments" className={s.segments}>
          <Link href={withRole(undefined)} className={`${s.seg} ${!query.role ? s.segOn : ''}`} aria-current={!query.role ? 'page' : undefined}>
            All contacts ({N.format(stats.total)})
          </Link>
          {CONTACT_ROLES.map((r) => (
            <Link key={r} href={withRole(r)} className={`${s.seg} ${query.role === r ? s.segOn : ''}`} aria-current={query.role === r ? 'page' : undefined}>
              {ROLE_PLURAL[r]} ({N.format(stats.byRole[r] ?? 0)})
            </Link>
          ))}
        </nav>

        <form className={s.controls} method="get" action={basePath} role="search" aria-label="Search and filter contacts">
          {view === 'grid' ? <input type="hidden" name="view" value="grid" /> : null}
          <div className={s.searchRow}>
            <div className={s.searchBox}>
              <span className={`${s.ic} ${s.searchIcon}`} aria-hidden="true">
                search
              </span>
              <input className={s.searchInput} type="search" name="q" defaultValue={query.q ?? ''} placeholder="Search contacts by name, phone, email or suburb..." aria-label="Search contacts" />
            </div>
            <details className={s.menu}>
              <summary className={s.ctl}>
                <span>More Filters</span>
                <Icon name="expand_more" size={16} />
              </summary>
              <div className={s.menuList}>
                {/* ADR 0104: the rows these filters select, every page; the server scopes it, as it scopes this list. */}
                <ExportLink href={hrefFor('/api/exports/contacts', query, 1)} className={s.menuItem}>
                  <Icon name="download" /> Export CSV
                </ExportLink>
                <ExportLink href="/api/exports/notes" className={s.menuItem}>
                  <Icon name="sticky_note_2" /> Export notes
                </ExportLink>
                {filtered && page.mayCreate ? (
                  <div className={s.menuNote}>
                    <SaveFilterForm
                      query={{
                        ...(query.q ? { q: query.q } : {}),
                        ...(query.role ? { role: query.role } : {}),
                        ...(query.source ? { source: query.source } : {}),
                        ...(query.assigned ? { assigned: query.assigned } : {}),
                        ...(query.archived ? { archived: query.archived } : {}),
                      }}
                    />
                  </div>
                ) : null}
              </div>
            </details>
            <details className={s.menu}>
              <summary className={s.ctl}>
                <span>Saved Views</span>
                <Icon name="expand_more" size={16} />
              </summary>
              <div className={s.menuList}>
                {savedViews.length ? (
                  savedViews.map((v) => (
                    <Link key={v.id} href={hrefFor(basePath, v.query, 1, view)} className={s.menuItem}>
                      <Icon name="bookmark" /> {v.name}
                    </Link>
                  ))
                ) : (
                  <p className={s.menuNote}>No saved views yet. Filter the list, then More Filters → Save this filter.</p>
                )}
              </div>
            </details>
            <div className={s.viewToggle}>
              <Link href={hrefFor(basePath, query, page.page)} aria-label="Table view" aria-current={view === 'list' ? 'true' : undefined} className={`${s.viewBtn} ${view === 'list' ? s.viewBtnOn : ''}`}>
                <Icon name="view_list" size={18} />
              </Link>
              <Link href={hrefFor(basePath, query, page.page, 'grid')} aria-label="Grid view" aria-current={view === 'grid' ? 'true' : undefined} className={`${s.viewBtn} ${view === 'grid' ? s.viewBtnOn : ''}`}>
                <Icon name="grid_view" size={18} />
              </Link>
            </div>
          </div>
          <div className={s.filterRow}>
            <FilterSelect name="role" value={query.role ?? ''} label="Contact Role" className={s.filterSelect ?? ''}>
              <option value="">Contact Role</option>
              {CONTACT_ROLES.map((r) => (
                <option key={r} value={r}>
                  {CONTACT_ROLE_LABELS[r]}
                </option>
              ))}
            </FilterSelect>
            {tags.length || query.tag ? (
              <FilterSelect name="tag" value={query.tag ?? ''} label="Tag" className={s.filterSelect ?? ''}>
                <option value="">Tag</option>
                {[...new Set([...tags, ...(query.tag ? [query.tag] : [])])].map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </FilterSelect>
            ) : null}
            <FilterSelect name="assigned" value={query.assigned ?? ''} label="Assigned Agent" className={s.filterSelect ?? ''}>
              <option value="">Assigned Agent</option>
              <option value="me">Assigned to me</option>
              {page.seesAll ? <option value="none">Unassigned</option> : null}
              {page.seesAll
                ? assignees.map((a) => (
                    <option key={a.userId} value={a.userId}>
                      {a.name}
                    </option>
                  ))
                : null}
            </FilterSelect>
            <FilterSelect name="source" value={query.source ?? ''} label="Source" className={s.filterSelect ?? ''}>
              <option value="">Source</option>
              {CONTACT_SOURCES.map((x) => (
                <option key={x} value={x}>
                  {CONTACT_SOURCE_LABELS[x]}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect name="archived" value={query.archived ?? ''} label="Status" className={s.filterSelect ?? ''}>
              <option value="">Current contacts</option>
              <option value="archived">Archived only</option>
              <option value="all">Current and archived</option>
            </FilterSelect>
            {filtered ? (
              <Link href={view === 'grid' ? `${basePath}?view=grid` : basePath} className={s.resetLink}>
                Reset
              </Link>
            ) : null}
          </div>
        </form>

        {page.rows.length === 0 ? (
          <div className={s.empty}>
            <p className={s.emptyTitle}>{filtered ? 'No contacts match your current filters' : 'No contacts yet'}</p>
            <p className={s.emptyHint}>
              {filtered ? 'Try clearing your search or resetting the segment and dropdown filters.' : 'Everyone who enquires, makes an offer or emails the agency appears here automatically.'}
            </p>
          </div>
        ) : view === 'grid' ? (
          <section aria-label="Contacts grid" className={s.cards}>
            {page.rows.map((c) => (
              <Link key={c.id} href={`${basePath}/${c.id}`} className={s.card}>
                <div className={s.cardTop}>
                  <div className={s.who}>
                    <div className={s.avatar} style={{ width: 36, height: 36 }}>
                      {initials(c.name)}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <p className={s.name}>{c.name}</p>
                      <p className={s.mono}>{contactCode(c.id)}</p>
                    </div>
                  </div>
                  <Stage stage={c.stage} />
                </div>
                <div className={s.chips} style={{ gap: 6 }}>
                  {c.roles.length ? <span className={`${s.pill} ${s.tBlue}`}>{c.roles.map((r) => CONTACT_ROLE_LABELS[r]).join(' + ')}</span> : null}
                  <span className={`${s.pillSq} ${s.tWhite}`} style={{ background: 'var(--surface-panel)' }}>
                    Assigned: {c.assigneeName ?? 'Unassigned'}
                  </span>
                  {c.archived ? <span className={`${s.pill} ${s.tQuiet}`}>Archived</span> : null}
                </div>
                <div className={`${s.small} ${s.variant}`} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span>{[c.phone, c.email].filter(Boolean).join(' · ') || 'No phone or email yet'}</span>
                  <span>
                    {c.properties} Properties · {c.openLeads} Opportunities{c.lastActivity ? ` · ${shortAgo(c.lastActivity.at, now)}` : ''}
                  </span>
                </div>
              </Link>
            ))}
          </section>
        ) : (
          <section aria-label="Contacts table" className={s.tableWrap}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">Pick for the assistant</span>
                  </th>
                  <th>Contact</th>
                  <th>Roles</th>
                  <th>Relationship</th>
                  <th>Phone / Email</th>
                  <th>Assigned</th>
                  <th className={s.center}>Properties</th>
                  <th className={s.center}>Opportunities</th>
                  <th>Last Activity</th>
                  <th>Next Follow-up</th>
                  <th>Added</th>
                  <th>Analyse</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <PickContact id={c.id} name={c.name} />
                    </td>
                    <td>
                      <div className={s.who}>
                        <div className={s.avatar}>{initials(c.name)}</div>
                        <div style={{ minWidth: 0 }}>
                          <Link href={`${basePath}/${c.id}`} className={s.name}>
                            {c.name}
                          </Link>
                          <p className={s.mono}>
                            {contactCode(c.id)}
                            {c.archived ? ' · Archived' : ''}
                            {c.missing.length ? (
                              <span className={s.missingMark} title={`${c.missing.map((m) => m[0]!.toUpperCase() + m.slice(1)).join(', ')} missing`}>
                                <Icon name="error" size={13} />
                                <span className={s.srOnly}>{c.missing.join(', ')} missing</span>
                              </span>
                            ) : null}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Roles row={c} />
                    </td>
                    <td>
                      <Stage stage={c.stage} />
                    </td>
                    <td>
                      <div className={s.reach}>
                        {c.phone ? (
                          <a href={`tel:${c.phone}`} className={s.reachLine}>
                            <Icon name="call" />
                            <span>{c.phone}</span>
                          </a>
                        ) : null}
                        {c.email ? (
                          <a href={`mailto:${c.email}`} className={`${s.reachLine} ${s.variant}`}>
                            <Icon name="mail" />
                            <span>{c.email}</span>
                          </a>
                        ) : null}
                        {!c.phone && !c.email ? <span className={s.muted}>—</span> : null}
                      </div>
                    </td>
                    <td>
                      <Assignee name={c.assigneeName} />
                    </td>
                    <td className={`${s.center} ${s.num}`}>
                      {c.properties ? (
                        <Link href={`${basePath}/${c.id}?tab=properties`} className={s.blueNum}>
                          {c.properties}
                        </Link>
                      ) : (
                        0
                      )}
                    </td>
                    <td className={`${s.center} ${s.num}`}>{c.openLeads}</td>
                    <td>
                      <Activity row={c} now={now} />
                    </td>
                    <td>
                      <FollowUpChip at={c.nextActionAt} now={now} />
                    </td>
                    <td className={`${s.added} ${s.variant}`}>
                      {ADDED.format(c.createdAt)}
                    </td>
                    <td>
                      <Link href={`${basePath}/${c.id}`} aria-label={`View ${c.name}`} className={s.eye}>
                        <Icon name="visibility" size={18} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        <PickedBar />

        {page.total > 0 ? (
          <footer className={s.footer}>
            <p className={s.footLeft}>
              Showing {N.format(first)}–{N.format(last)} of {N.format(page.total)} contacts
            </p>
            <nav aria-label="Pagination" className={s.pager}>
              <Link href={hrefFor(basePath, query, page.page - 1, view)} aria-label="Previous page" className={`${s.pg} ${page.page <= 1 ? s.pgOff : ''}`} aria-disabled={page.page <= 1}>
                <Icon name="chevron_left" size={16} />
              </Link>
              {pageNumbers(page.page, lastPage).map((n) => (
                <Link key={n} href={hrefFor(basePath, query, n, view)} aria-current={n === page.page ? 'page' : undefined} className={`${s.pg} ${n === page.page ? s.pgOn : ''}`}>
                  {n}
                </Link>
              ))}
              <Link href={hrefFor(basePath, query, page.page + 1, view)} aria-label="Next page" className={`${s.pg} ${page.page >= lastPage ? s.pgOff : ''}`} aria-disabled={page.page >= lastPage}>
                <Icon name="chevron_right" size={16} />
              </Link>
              <span className={`${s.pg} ${s.muted}`} style={{ pointerEvents: 'none' }}>
                {page.pageSize} / page
              </span>
            </nav>
          </footer>
        ) : null}
      </div>
    </div>
  );
}
