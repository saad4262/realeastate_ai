import Link from 'next/link';
import { TabLink } from '@/components/tab-link';
import type { ReactNode } from 'react';
import { LocalTime } from '@repo/ui';
import {
  CONTACT_PROPERTY_RELATION_LABELS,
  CONTACT_ROLE_LABELS,
  CONTACT_SOURCE_LABELS,
  ENGAGEMENT_LABELS,
  contactCode,
  durationWords,
  formatContactAddress,
  initials,
  shortAgo,
  type ContactAssignee,
  type ContactCounts,
  type ContactLeadSummary,
  type ContactPropertyView,
  type ContactSignalFacts,
  type ContactSignals,
  type ContactTab,
  type ContactView,
  type MatchingListing,
  type TimelineItem,
} from '@repo/core/contacts';
import type { AppointmentView } from '@repo/core/appointments';
import type { LeadRow } from '@repo/core/leads';
import { hubFontVars } from '@/components/live-hub/fonts';
import { AdConsentControl } from './ad-consent';
import { ContactAssign } from './contact-assign';
import { ContactTags } from './contact-tags';
import { Icon, Stage } from './contact-directory';
import { SummaryButton } from './history-islands';
import { ArchiveButton, MergeButton, NextActionForm } from './islands';
import { tabHref, TimelineList } from './contact-profile';
import s from './crm.module.css';

/**
 * The contact workspace (Stitch "CRM and Contacts", its eight-tab popup; mocks docs/mocks/crm-contacts) drawn as a
 * page: `/customers/<id>?tab=…`. Every older tab key still opens, inside the workspace tab that holds it, so links
 * from the inbox, nudges and the assistant land. Server components; the islands are the existing ones. Every figure
 * is SQL's (#4); the summary is the one model-written text and carries its label (#7). Sections the design draws
 * for data this platform does not hold (employment, finance, household, referrals) are left out, not faked.
 */

export type WorkspaceTab =
  | 'overview'
  | 'details'
  | 'relationships'
  | 'properties'
  | 'communications'
  | 'timeline'
  | 'tasks'
  | 'documents';

export const WORKSPACE_TABS: { key: WorkspaceTab; label: string }[] = [
  { key: 'overview', label: '01. Overview' },
  { key: 'details', label: '02. Personal Details' },
  { key: 'relationships', label: '03. Relationships' },
  { key: 'properties', label: '04. Properties' },
  { key: 'communications', label: '05. Communications' },
  { key: 'timeline', label: '06. Timeline' },
  { key: 'tasks', label: '07. Tasks & Activities' },
  { key: 'documents', label: '08. Documents' },
];

/** Which workspace tab an older `?tab=` key opens inside. */
export function workspaceOf(tab: ContactTab): WorkspaceTab {
  switch (tab) {
    case 'emails':
    case 'sms':
    case 'calls':
    case 'messages':
      return 'communications';
    case 'requirements':
    case 'activity':
      return 'properties';
    case 'notes':
      return 'details';
    case 'enquiries':
      return 'relationships';
    case 'calendar':
      return 'tasks';
    case 'reviews':
      return 'overview';
    default:
      return tab;
  }
}

const WHEN = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Australia/Sydney',
});
// Formatted here, on Sydney time like LocalTime's server render: a client re-format of the long form differs by ICU build.
const FULL = new Intl.DateTimeFormat('en-AU', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Australia/Sydney',
});
const LONG = new Intl.DateTimeFormat('en-AU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Australia/Sydney',
});
const LEAD_WORD: Record<string, string> = {
  enquiry: 'Enquiry',
  inspection: 'Inspection request',
  appraisal: 'Appraisal request',
  offer: 'Private offer',
};
/** Existing panels set inside the design; `crm-embed` lets their own module restyle them (contacts.module.css). */
export const EMBED = `${s.embed} crm-embed`;
const LEGACY = `${s.legacy} crm-embed`;

const ENGAGEMENT_TONE = { hot: s.tOk, warm: s.tBlue, quiet: s.tQuiet, none: s.tQuiet } as const;

// ── Small pieces ───────────────────────────────────────────────────────────

export function Sec({
  title,
  note,
  action,
  tone,
  children,
  id,
}: {
  title: ReactNode;
  note?: ReactNode;
  action?: ReactNode;
  tone?: 'panel' | 'blue';
  children: ReactNode;
  id?: string;
}) {
  return (
    <section
      id={id}
      className={tone === 'panel' ? s.secPanel : tone === 'blue' ? s.secBlue : s.sec}
    >
      <div className={s.secHead}>
        <h3 className={s.secTitle}>{title}</h3>
        {note ? <span className={s.secNote}>{note}</span> : null}
        {action}
      </div>
      {children}
    </section>
  );
}

export function Tiles({ children }: { children: ReactNode }) {
  return <div className={s.tiles}>{children}</div>;
}

export function Tile({
  label,
  value,
  tone,
  href,
}: {
  label: string;
  value: ReactNode;
  tone?: 'blue' | 'ok' | 'warn' | 'bad';
  href?: string;
}) {
  const cls = `${s.tile} ${tone === 'blue' ? s.tileBlue : tone === 'ok' ? s.tileOk : tone === 'warn' ? s.tileWarn : tone === 'bad' ? s.tileBad : ''}`;
  const inner = (
    <>
      <p className={s.tileLabel}>{label}</p>
      <p className={s.tileValue}>{value}</p>
    </>
  );
  return href ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className={s.factLabel}>{label}</p>
      <div className={s.factValue}>{children}</div>
    </div>
  );
}

const None = ({ children = 'Not recorded' }: { children?: ReactNode }) => (
  <span className={s.muted} style={{ fontWeight: 400 }}>
    {children}
  </span>
);

/** Chips that switch a list's view, each a link (the URL is the state). */
export function Chips({
  items,
}: {
  items: { label: string; href: string; on: boolean; count?: number }[];
}) {
  return (
    <nav className={s.chipRow} aria-label="Show">
      {items.map((i) => (
        <TabLink
          key={i.label}
          href={i.href}
          className={`${s.fchip} ${i.on ? s.fchipOn : ''}`}
          aria-current={i.on ? 'true' : undefined}
        >
          {i.label}
          {i.count ? <span className={s.fchipCount}>{i.count}</span> : null}
        </TabLink>
      ))}
    </nav>
  );
}

export function lastTouch(f: ContactSignalFacts): Date | null {
  return (
    [f.lastFromThemAt, f.lastFromUsAt]
      .filter((d): d is Date => Boolean(d))
      .sort((a, b) => b.getTime() - a.getTime())[0] ?? null
  );
}

// ── The frame ──────────────────────────────────────────────────────────────

export function Workspace({
  contact: c,
  basePath,
  tab,
  counts,
  signals,
  facts,
  askHref,
  composeHref,
  children,
}: {
  contact: ContactView;
  basePath: string;
  tab: WorkspaceTab;
  counts: ContactCounts;
  signals: ContactSignals;
  facts: ContactSignalFacts;
  /** The console's assistant home, told which contact. */
  askHref: string;
  /** A new email to them, when `mail:compose` allows it. */
  composeHref: string | null;
  children: ReactNode;
}) {
  const now = new Date();
  const touched = lastTouch(facts);
  const vip = c.tags.find((t) => t.toLowerCase() === 'vip');
  const access = c.mayUpdate ? 'Full edit' : c.mayNote ? 'View + notes' : 'View only';
  return (
    <div data-full-bleed className={`${s.root} ${hubFontVars}`}>
      <article className={s.ws} aria-labelledby="contact-name">
        <div className={s.wsHead}>
          <div className={s.wsTop}>
            <div className={s.wsWho}>
              <div className={s.avatarLg}>{initials(c.name)}</div>
              <div style={{ minWidth: 0 }}>
                <div className={s.wsNameRow}>
                  <h1 id="contact-name" className={s.wsName}>
                    {c.name}
                  </h1>
                  {signals.engagement !== 'none' ? (
                    <span className={`${s.pill} ${ENGAGEMENT_TONE[signals.engagement]}`}>
                      {ENGAGEMENT_LABELS[signals.engagement]}
                    </span>
                  ) : null}
                  {vip ? (
                    <span className={`${s.pill} ${s.tWarn}`}>
                      <Icon name="star" size={13} />
                      <span>{vip}</span>
                    </span>
                  ) : null}
                  {c.roles.length ? (
                    <span className={`${s.pill} ${s.tBlue}`}>
                      {c.roles.map((r) => CONTACT_ROLE_LABELS[r]).join(' · ')}
                    </span>
                  ) : null}
                  {c.archivedAt ? <span className={`${s.pill} ${s.tQuiet}`}>Archived</span> : null}
                </div>
                <div className={s.wsMeta}>
                  <span className={s.mono}>Contact ID: {contactCode(c.id)}</span>
                  {c.phone ? (
                    <>
                      <span>·</span>
                      <a href={`tel:${c.phone}`} className={s.wsMetaItem}>
                        <Icon name="call" />
                        <span>{c.phone}</span>
                      </a>
                    </>
                  ) : null}
                  {c.email ? (
                    <>
                      <span>·</span>
                      <a href={`mailto:${c.email}`} className={s.wsMetaItem}>
                        <Icon name="mail" />
                        <span>{c.email}</span>
                      </a>
                    </>
                  ) : null}
                  <span>·</span>
                  <span className={`${s.wsMetaItem} ${s.muted}`} style={{ fontSize: 11 }}>
                    <Icon name="lock" />
                    <span>Access: {access}</span>
                  </span>
                </div>
              </div>
            </div>
            <div className={s.wsRight}>
              <div className={s.wsStats}>
                <div className={s.wsStat}>
                  <p className={s.wsStatLabel}>Opportunities</p>
                  <p className={s.wsStatValue}>{counts.enquiries}</p>
                </div>
                <div className={s.wsStat}>
                  <p className={s.wsStatLabel}>Properties</p>
                  <p className={s.wsStatValue}>{counts.properties}</p>
                </div>
                <div className={s.wsStat}>
                  <p className={s.wsStatLabel}>Last contact</p>
                  <p className={s.wsStatValue}>{touched ? shortAgo(touched, now) : '—'}</p>
                </div>
              </div>
              <details className={s.menu}>
                <summary className={`${s.btnBlue} ${s.btnSm}`}>
                  <Icon name="add" size={16} />
                  <span>Quick Add</span>
                  <Icon name="expand_more" size={15} />
                </summary>
                <div className={s.menuList}>
                  {c.mayNote ? (
                    <Link href={tabHref(basePath, c.id, 'notes')} className={s.menuItem}>
                      <Icon name="sticky_note_2" /> Note
                    </Link>
                  ) : null}
                  {c.mayUpdate ? (
                    <Link href={tabHref(basePath, c.id, 'tasks')} className={s.menuItem}>
                      <Icon name="task_alt" /> Task (next action)
                    </Link>
                  ) : null}
                  <Link href={tabHref(basePath, c.id, 'calls')} className={s.menuItem}>
                    <Icon name="call" /> Call log
                  </Link>
                  <Link href={tabHref(basePath, c.id, 'calendar')} className={s.menuItem}>
                    <Icon name="event" /> Meeting
                  </Link>
                  {c.mayUpdate ? (
                    <Link href={tabHref(basePath, c.id, 'properties')} className={s.menuItem}>
                      <Icon name="home_work" /> Property relationship
                    </Link>
                  ) : null}
                  {c.mayUpdate ? (
                    <Link href={tabHref(basePath, c.id, 'requirements')} className={s.menuItem}>
                      <Icon name="travel_explore" /> Requirement
                    </Link>
                  ) : null}
                  {composeHref ? (
                    <Link href={composeHref} className={s.menuItem}>
                      <Icon name="chat" /> Communication (email)
                    </Link>
                  ) : null}
                  <Link href={tabHref(basePath, c.id, 'documents')} className={s.menuItem}>
                    <Icon name="upload_file" /> Document
                  </Link>
                </div>
              </details>
              {c.mayUpdate ? (
                <Link
                  href={tabHref(basePath, c.id, 'overview', { edit: '1' })}
                  className={`${s.btn} ${s.btnSm}`}
                >
                  <Icon name="edit" size={16} />
                  <span>Edit contact</span>
                </Link>
              ) : null}
              <Link href={basePath} aria-label="Back to all contacts" className={s.closeBtn}>
                <Icon name="close" size={20} />
              </Link>
            </div>
          </div>
          <div className={s.wsTabsBar}>
            <nav aria-label="Contact profile tabs" className={s.wsTabs}>
              {WORKSPACE_TABS.map((t) => (
                <TabLink
                  key={t.key}
                  href={tabHref(basePath, c.id, t.key)}
                  aria-current={tab === t.key ? 'page' : undefined}
                  className={`${s.wsTab} ${tab === t.key ? s.wsTabOn : ''}`}
                >
                  {t.label}
                </TabLink>
              ))}
            </nav>
            <form className={s.wsSearch} method="get" action={basePath} role="search">
              <span className={`${s.ic} ${s.searchIcon}`} aria-hidden="true">
                search
              </span>
              <input
                type="search"
                name="q"
                className={s.smallInput}
                placeholder="Search contacts (name, phone, suburb)..."
                aria-label="Search contacts"
              />
            </form>
          </div>
          {c.archivedAt ? (
            <p className={s.bannerWarn} role="note">
              Archived {WHEN.format(c.archivedAt)} — hidden from the contact list. Nothing was
              deleted; new enquiries from them still arrive here.
            </p>
          ) : null}
        </div>
        <div className={s.wsBody}>
          <div className={s.wsMain}>{children}</div>
          <Rail contact={c} basePath={basePath} signals={signals} askHref={askHref} />
        </div>
      </article>
    </div>
  );
}

// ── The AI rail ────────────────────────────────────────────────────────────

function Rail({
  contact: c,
  basePath,
  signals,
  askHref,
}: {
  contact: ContactView;
  basePath: string;
  signals: ContactSignals;
  askHref: string;
}) {
  const [top, ...rest] = signals.nudges;
  const firstName = c.name.split(' ')[0] ?? c.name;
  const [askPath, askQuery] = askHref.split('?');
  const askContact = new URLSearchParams(askQuery).get('contact') ?? c.id;
  return (
    <aside aria-label="AI Relationship Assistant" className={s.wsRail}>
      <div className={s.rail}>
        <div className={s.railHead}>
          <h3 className={s.secTitle}>
            <Icon name="auto_awesome" size={17} />
            <span>AI Relationship Assistant</span>
          </h3>
          <span className={`${s.pill} ${s.tWhite}`}>On request</span>
        </div>
        <div>
          <p className={s.railKicker}>1. AI Summary</p>
          {c.mayNote ? (
            <div className={s.railSummary}>
              <SummaryButton contactId={c.id} />
            </div>
          ) : (
            <p className={`${s.small} ${s.variant}`}>
              You can view this contact but not ask for a summary.
            </p>
          )}
        </div>
        <div className={s.railSplit}>
          <p className={s.railKicker}>2. Insights</p>
          <ul className={s.railList}>
            <li>• {signals.why}</li>
            {rest.map((n) => (
              <li key={n.key}>
                • {n.text} (<Link href={tabHref(basePath, c.id, n.tab)}>open</Link>).
              </li>
            ))}
          </ul>
        </div>
        {top ? (
          <div className={s.reco}>
            <div className={s.recoHead}>
              <span className={s.blueText}>3. Recommendation</span>
              <span className={s.muted}>From fixed rules</span>
            </div>
            <p className={s.small}>{top.text}</p>
            <div className={s.recoBtns}>
              <Link
                href={tabHref(basePath, c.id, top.tab)}
                className={`${s.btnBlue} ${s.btnSm}`}
                style={{ fontSize: 11, padding: '6px 10px' }}
              >
                Open
              </Link>
              {c.mayUpdate ? (
                <Link
                  href={tabHref(basePath, c.id, 'tasks')}
                  className={s.btnXs}
                  style={{ padding: '6px 10px' }}
                >
                  Set next action
                </Link>
              ) : null}
            </div>
          </div>
        ) : (
          <div className={s.reco}>
            <div className={s.recoHead}>
              <span className={s.blueText}>3. Recommendation</span>
            </div>
            <p className={s.variant}>Nothing is waiting on you here.</p>
          </div>
        )}
        <div className={s.railSplit}>
          <p className={s.railKicker}>4. AI Assistant</p>
          {/* Typed into the assistant's box, never sent: the person reads it and presses Send (the `ask` param). */}
          <form className={s.askForm} method="get" action={askPath}>
            <input type="hidden" name="contact" value={askContact} />
            <input
              name="ask"
              className={s.askInput}
              placeholder={`Ask about ${firstName}'s relationship...`}
              aria-label={`Ask the assistant about ${c.name}`}
              maxLength={1000}
              required
            />
            <button type="submit" className={s.askBtn}>
              Ask
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}

// ── 01. Overview ───────────────────────────────────────────────────────────

export function OverviewBody({
  contact: c,
  basePath,
  counts,
  signals,
  facts,
  openLeads,
  leads,
  properties,
  recent,
  upcoming,
  assignees,
  composeHref,
}: {
  contact: ContactView;
  basePath: string;
  counts: ContactCounts;
  signals: ContactSignals;
  facts: ContactSignalFacts;
  openLeads: number;
  leads: LeadRow[];
  properties: ContactPropertyView[];
  recent: TimelineItem[];
  upcoming: AppointmentView[];
  assignees: ContactAssignee[];
  composeHref: string | null;
}) {
  const now = new Date();
  const touched = lastTouch(facts);
  const address = formatContactAddress({
    addressLine: c.address.line,
    addressSuburb: c.address.suburb,
    addressState: c.address.state,
    addressPostcode: c.address.postcode,
  });
  const overdue = c.nextActionAt && c.nextActionAt < now;
  return (
    <>
      <section className={s.quick} aria-label="Quick actions">
        <span className={s.quickLabel}>Quick Actions</span>
        <div className={s.quickBtns}>
          {c.phone ? (
            <a href={`tel:${c.phone}`} className={s.btnXs}>
              <Icon name="call" /> Call
            </a>
          ) : null}
          <Link href={tabHref(basePath, c.id, 'sms')} className={s.btnXs}>
            <Icon name="sms" /> SMS
          </Link>
          {composeHref ? (
            <Link href={composeHref} className={s.btnXs}>
              <Icon name="mail" /> Email
            </Link>
          ) : null}
          {c.mayNote ? (
            <Link href={tabHref(basePath, c.id, 'notes')} className={s.btnXs}>
              <Icon name="sticky_note_2" /> Add Note
            </Link>
          ) : null}
          {c.mayUpdate ? (
            <Link href={tabHref(basePath, c.id, 'tasks')} className={s.btnXs}>
              <Icon name="task_alt" /> Create Task
            </Link>
          ) : null}
          <Link href={tabHref(basePath, c.id, 'calls')} className={s.btnXs}>
            <Icon name="phone_in_talk" /> Log Call
          </Link>
          <Link href={tabHref(basePath, c.id, 'calendar')} className={s.btnXs}>
            <Icon name="home" /> Book Inspection
          </Link>
        </div>
      </section>

      {signals.nudges.length ? (
        <section className={s.alerts} aria-label="Important alerts">
          <div className={s.alertsHead}>
            <h3 className={s.alertsTitle}>
              <Icon name="warning" />
              Important Alerts ({signals.nudges.length})
            </h3>
            <span className={s.secNote} style={{ color: 'inherit' }}>
              Action required
            </span>
          </div>
          <div className={s.alertItems}>
            {signals.nudges.map((n) => (
              <div key={n.key} className={s.alertItem}>
                <span>{n.text}</span>
                <Link href={tabHref(basePath, c.id, n.tab)} className={s.link}>
                  View
                </Link>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section aria-label="Relationship KPIs">
        <div className={s.secHead} style={{ marginBottom: 8 }}>
          <h3 className={s.secTitle}>Relationship KPIs</h3>
          <span className={s.secNote}>
            Every figure is counted from the records, never estimated
          </span>
        </div>
        <Tiles>
          <Tile
            label="Open Opportunities"
            value={openLeads}
            href={tabHref(basePath, c.id, 'enquiries')}
          />
          <Tile
            label="Listing Views (30d)"
            value={facts.views30}
            tone="blue"
            href={tabHref(basePath, c.id, 'activity')}
          />
          <Tile
            label="Matching Listings"
            value={facts.matchingListings}
            tone="ok"
            href={tabHref(basePath, c.id, 'properties')}
          />
          <Tile
            label="Linked Properties"
            value={counts.properties}
            href={tabHref(basePath, c.id, 'properties')}
          />
          <Tile
            label="Emails"
            value={counts.conversations}
            href={tabHref(basePath, c.id, 'emails')}
          />
          <Tile
            label="Texts & Calls"
            value={counts.sms + counts.calls}
            href={tabHref(basePath, c.id, 'sms')}
          />
          <Tile label="Last Interaction" value={touched ? shortAgo(touched, now) : '—'} />
          <Tile
            label="Relationship Health"
            value={
              <span
                className={
                  signals.engagement === 'hot'
                    ? s.okText
                    : signals.engagement === 'warm'
                      ? s.blueText
                      : ''
                }
              >
                {ENGAGEMENT_LABELS[signals.engagement]}
              </span>
            }
          />
        </Tiles>
      </section>

      <div className={s.grid3}>
        <div className={s.span2}>
          <Sec
            title="Relationship Summary"
            note={
              c.roles.length ? c.roles.map((r) => CONTACT_ROLE_LABELS[r]).join(' · ') : undefined
            }
          >
            <div className={s.facts}>
              <Fact label="Assigned agent">
                {c.mayAssign ? (
                  <span className={s.inlineSelect}>
                    <ContactAssign
                      contactId={c.id}
                      assignedTo={c.assignedTo}
                      assignees={assignees}
                    />
                  </span>
                ) : (
                  (c.assigneeName ?? <None>Unassigned</None>)
                )}
              </Fact>
              <Fact label="Source">{CONTACT_SOURCE_LABELS[c.source]}</Fact>
              <Fact label="Next action">
                {c.nextAction ? (
                  <span className={overdue ? s.badText : undefined}>
                    {c.nextAction}
                    {c.nextActionAt ? (
                      <span className={s.factSub} style={{ display: 'block', fontWeight: 400 }}>
                        {overdue ? 'Overdue · ' : 'Due '}
                        <LocalTime iso={c.nextActionAt.toISOString()} style="short" />
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <None>None set</None>
                )}
              </Fact>
              <Fact label="Contact since">{LONG.format(c.createdAt)}</Fact>
              <Fact label="Tags">{c.tags.length ? c.tags.join(', ') : <None>None</None>}</Fact>
              <Fact label="Created / Updated">
                {WHEN.format(c.createdAt)} · {shortAgo(c.updatedAt, now)}
              </Fact>
            </div>
          </Sec>
        </div>
        <section className={`${s.sec} ${s.healthCard}`}>
          <div>
            <div className={s.secHead} style={{ marginBottom: 8 }}>
              <h3 className={s.secTitle}>Relationship Health</h3>
              <span className={`${s.pill} ${ENGAGEMENT_TONE[signals.engagement]}`}>
                {ENGAGEMENT_LABELS[signals.engagement]}
              </span>
            </div>
            <p className={s.body}>{signals.why}</p>
          </div>
          <div className={s.healthFoot}>
            <span>Heard from them</span>
            <span className={s.okText} style={{ fontWeight: 500 }}>
              {facts.lastFromThemAt ? shortAgo(facts.lastFromThemAt, now) : '—'}
            </span>
          </div>
        </section>
      </div>

      <Sec
        title="Contact Information Snapshot"
        action={
          <div className={s.quickBtns}>
            {c.phone ? (
              <a href={`tel:${c.phone}`} className={s.btnXsPanel}>
                Call
              </a>
            ) : null}
            <Link href={tabHref(basePath, c.id, 'sms')} className={s.btnXsPanel}>
              SMS
            </Link>
            {composeHref ? (
              <Link href={composeHref} className={s.btnXsPanel}>
                Email
              </Link>
            ) : null}
            <Link href={tabHref(basePath, c.id, 'details')} className={s.btnXsPanel}>
              All details
            </Link>
          </div>
        }
      >
        <div className={s.facts4}>
          <Fact label="Phone">{c.phone ?? <None>Phone missing</None>}</Fact>
          <Fact label="Email">{c.email ?? <None>Email missing</None>}</Fact>
          <Fact label="Residential">{address ?? <None>Address missing</None>}</Fact>
          <Fact label="Marketing email">
            {c.emailOptOutAt ? (
              'Opted out'
            ) : c.marketingConsent ? (
              'Agreed'
            ) : (
              <None>No consent recorded</None>
            )}
          </Fact>
        </div>
      </Sec>

      <Sec
        title="Current Opportunities & History"
        action={
          <Link href={tabHref(basePath, c.id, 'enquiries')} className={s.linkMd}>
            Open Leads Workspace
          </Link>
        }
      >
        {leads.length ? (
          <div className={s.rows}>
            {leads.map((l) => (
              <div key={l.id} className={s.rowBox}>
                <div className={s.rowMain}>
                  <span className={s.rowTitle}>
                    {LEAD_WORD[l.kind] ?? 'Enquiry'} — {l.address}
                  </span>
                  <span className={s.rowSub}>
                    {WHEN.format(l.createdAt)}
                    {l.assigneeName ? ` · Agent ${l.assigneeName}` : ''}
                  </span>
                </div>
                <div className={s.rowEnd}>
                  <Stage stage={l.status} />
                  {l.threadId ? (
                    <Link
                      href={tabHref(basePath, c.id, 'emails', { thread: l.threadId })}
                      className={s.link}
                    >
                      View
                    </Link>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className={`${s.small} ${s.variant}`}>
            No enquiries, inspections, appraisals or offers from them yet.
          </p>
        )}
      </Sec>

      <div className={s.grid2}>
        <Sec
          title="Property Portfolio Snapshot"
          action={
            <Link href={tabHref(basePath, c.id, 'properties')} className={s.link}>
              All properties →
            </Link>
          }
        >
          {properties.length ? (
            <div className={s.rows}>
              {properties.slice(0, 3).map((p) => (
                <div key={p.propertyId} className={s.rowBox}>
                  <div className={s.who}>
                    <span className={s.thumb}>
                      <Icon name="apartment" size={18} />
                    </span>
                    <div className={s.rowMain}>
                      <span className={s.rowTitle}>{p.address}</span>
                      <span className={s.rowSub}>
                        {[
                          ...p.links.map((l) => CONTACT_PROPERTY_RELATION_LABELS[l.relation]),
                          ...p.leadKinds.map((k) => LEAD_WORD[k] ?? k),
                        ].join(' · ')}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className={`${s.small} ${s.variant}`}>
              No properties yet. Addresses they enquire about appear here automatically.
            </p>
          )}
        </Sec>
        <Sec
          title="Upcoming Tasks & Activities"
          action={
            <Link href={tabHref(basePath, c.id, 'tasks')} className={s.link}>
              All tasks →
            </Link>
          }
        >
          <div className={s.lines}>
            {c.nextAction ? (
              <div className={s.line}>
                <div>
                  <p className={s.lineTitle}>{c.nextAction}</p>
                  <p className={overdue ? s.badText : s.lineSub}>
                    {c.nextActionAt ? FULL.format(c.nextActionAt) : 'No date'}
                  </p>
                </div>
                <span className={`${s.pill} ${overdue ? s.tBad : s.tBlue}`}>
                  {overdue ? 'Overdue' : 'Next action'}
                </span>
              </div>
            ) : null}
            {upcoming.slice(0, 3).map((a) => (
              <div key={a.id} className={s.line}>
                <div>
                  <p className={s.lineTitle}>{a.title}</p>
                  <p className={s.lineSub}>
                    {FULL.format(a.startsAt)}
                    {a.assignedAgentName ? ` · ${a.assignedAgentName}` : ''}
                  </p>
                </div>
                <span className={`${s.pill} ${s.tQuiet}`}>Scheduled</span>
              </div>
            ))}
            {!c.nextAction && !upcoming.length ? (
              <p className={`${s.small} ${s.variant}`}>Nothing scheduled with them.</p>
            ) : null}
          </div>
        </Sec>
      </div>

      <Sec
        title="Recent Communications"
        action={
          <Link href={tabHref(basePath, c.id, 'communications')} className={s.link}>
            Open feed →
          </Link>
        }
      >
        <CommsLines items={recent} basePath={basePath} contactId={c.id} />
      </Sec>
    </>
  );
}

/** The design's "1.9 Recent Communications": channel · what, then when · which way; each opens its conversation. */
function CommsLines({
  items,
  basePath,
  contactId,
}: {
  items: TimelineItem[];
  basePath: string;
  contactId: string;
}) {
  if (!items.length) return <p className={`${s.small} ${s.variant}`}>Nothing yet.</p>;
  const way = (d: 'in' | 'out') => (d === 'in' ? 'Inbound' : 'Outbound');
  const now = new Date();
  return (
    <div className={s.lines}>
      {items.map((i) => {
        const [title, sub, href] =
          i.type === 'lead'
            ? [
                `${LEAD_WORD[i.kind] ?? 'Enquiry'} · ${i.address}`,
                'Inbound',
                i.threadId ? tabHref(basePath, contactId, 'emails', { thread: i.threadId }) : null,
              ]
            : i.type === 'email'
              ? [
                  `Email · ${i.subject}${i.failed ? ' (not delivered)' : ''}`,
                  way(i.direction),
                  tabHref(basePath, contactId, 'emails', { thread: i.threadId }),
                ]
              : i.type === 'sms'
                ? [
                    `SMS · ${i.body}${i.failed ? ' (not delivered)' : ''}`,
                    way(i.direction),
                    tabHref(basePath, contactId, 'sms'),
                  ]
                : i.type === 'call'
                  ? [
                      `Phone Call · Missed${i.outcome === 'texted' ? ', texted automatically' : ''}`,
                      'Inbound',
                      tabHref(basePath, contactId, 'calls'),
                    ]
                  : [null, null, null];
        if (!title) return null;
        return (
          <div key={`${i.type}-${i.id}`} className={s.line}>
            <div style={{ minWidth: 0 }}>
              {href ? (
                <Link href={href} className={`${s.lineTitle} ${s.rowTitle} ${s.oneLine}`}>
                  {title}
                </Link>
              ) : (
                <p className={`${s.lineTitle} ${s.oneLine}`}>{title}</p>
              )}
              <p className={s.lineSub}>
                {shortAgo(i.at, now)} · {sub}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── 02. Personal Details ───────────────────────────────────────────────────

export function DetailsBody({
  contact: c,
  basePath,
  notes,
}: {
  contact: ContactView;
  basePath: string;
  notes: ReactNode;
}) {
  const address = formatContactAddress({
    addressLine: c.address.line,
    addressSuburb: c.address.suburb,
    addressState: c.address.state,
    addressPostcode: c.address.postcode,
  });
  return (
    <>
      <Sec
        title="Basic Identity"
        note={c.roles.length ? c.roles.map((r) => CONTACT_ROLE_LABELS[r]).join(' · ') : undefined}
      >
        <div className={s.facts4}>
          <Fact label="Full name">{c.name}</Fact>
          <Fact label="Source">{CONTACT_SOURCE_LABELS[c.source]}</Fact>
          <Fact label="Added">{LONG.format(c.createdAt)}</Fact>
          <Fact label="Assigned agent">{c.assigneeName ?? <None>Unassigned</None>}</Fact>
        </div>
      </Sec>
      <div className={s.grid2}>
        <Sec title="Phone Numbers">
          {c.phone ? (
            <div className={s.rowBox}>
              <div className={s.rowMain}>
                <a href={`tel:${c.phone}`} className={s.rowTitle}>
                  {c.phone}
                </a>
                <span className={s.rowSub}>Primary</span>
              </div>
            </div>
          ) : (
            <div className={s.rowBoxWarn}>Phone missing</div>
          )}
        </Sec>
        <Sec title="Email Addresses">
          {c.email ? (
            <div className={s.rowBox}>
              <div className={s.rowMain}>
                <a href={`mailto:${c.email}`} className={s.rowTitle}>
                  {c.email}
                </a>
                <span className={s.rowSub}>Primary</span>
              </div>
              {c.emailOptOutAt ? <span className={`${s.pill} ${s.tBad}`}>Unsubscribed</span> : null}
            </div>
          ) : (
            <div className={s.rowBoxWarn}>Email missing</div>
          )}
        </Sec>
      </div>
      <Sec title="Addresses">
        {address ? (
          <div className={s.rowBox}>
            <div className={s.rowMain}>
              <span className={s.secNote}>Residential</span>
              <span className={s.rowTitle}>{address}</span>
            </div>
          </div>
        ) : (
          <div className={s.rowBoxWarn}>Address missing</div>
        )}
      </Sec>
      <Sec title="Communication Permissions & Consent Audit">
        <div className={s.grid2} style={{ gap: 10 }}>
          <div
            className={c.marketingConsent && !c.emailOptOutAt ? `${s.tile} ${s.tileOk}` : s.tile}
          >
            <p className={s.tileLabel}>Marketing email</p>
            <p className={`${s.small} ${s.variant}`} style={{ marginTop: 4 }}>
              {c.emailOptOutAt ? (
                <>Opted out {WHEN.format(c.emailOptOutAt)}</>
              ) : c.marketingConsent ? (
                <>
                  Agreed {WHEN.format(c.marketingConsent.at)}
                  {c.marketingConsent.byName ? ` · recorded by ${c.marketingConsent.byName}` : ''}
                  {c.marketingConsent.note ? ` · ${c.marketingConsent.note}` : ''}
                </>
              ) : (
                'No consent recorded — do not send marketing'
              )}
            </p>
          </div>
          {/* ADR 0116: matched, hashed, with the agency's own ad accounts (Settings → Ad audiences). */}
          <div
            role="group"
            aria-label="Ad audiences"
            className={c.adAudienceConsent ? `${s.tile} ${s.tileOk}` : s.tile}
          >
            <p className={s.tileLabel}>Ad audiences</p>
            <div className={`${s.small} ${s.variant}`} style={{ marginTop: 4 }}>
              {c.adAudienceConsent ? (
                <>
                  Agreed {WHEN.format(c.adAudienceConsent.at)}
                  {c.adAudienceConsent.note ? ` — ${c.adAudienceConsent.note}` : ''}
                </>
              ) : (
                'Not agreed — never sent to an ad platform'
              )}
              {c.emailOptOutAt ? null : (
                <span className={LEGACY}>
                  <AdConsentControl
                    contactId={c.id}
                    consented={Boolean(c.adAudienceConsent)}
                    mayEdit={c.mayUpdate}
                  />
                </span>
              )}
            </div>
          </div>
        </div>
      </Sec>
      <Sec title="Contact Classification">
        <div className={s.chips} style={{ marginBottom: 10 }}>
          {c.roles.length ? (
            c.roles.map((r) => (
              <span
                key={r}
                className={`${s.pill} ${c.inferredRoles.includes(r) ? s.tQuiet : s.tBlue}`}
                title={
                  c.inferredRoles.includes(r)
                    ? 'Read off what they did (e.g. an enquiry), not chosen by anyone'
                    : undefined
                }
              >
                {CONTACT_ROLE_LABELS[r]}
                {c.inferredRoles.includes(r) ? ' (inferred)' : ''}
              </span>
            ))
          ) : (
            <None>No roles yet</None>
          )}
        </div>
        <span className={LEGACY}>
          <ContactTags contactId={c.id} tags={c.tags} mayEdit={c.mayUpdate} />
        </span>
      </Sec>
      <div className={s.grid2}>
        <Sec title="Internal Notes" id="notes">
          <div className={EMBED}>{notes}</div>
        </Sec>
        <Sec title="Record Management">
          <div className={s.kv}>
            <span className={s.kvLabel}>Record ID</span>
            <span className={`${s.kvValue} ${s.mono}`} style={{ color: 'var(--on-surface)' }}>
              {contactCode(c.id)}
            </span>
          </div>
          <div className={s.kv}>
            <span className={s.kvLabel}>Created</span>
            <span className={s.kvValue}>
              {WHEN.format(c.createdAt)} ({CONTACT_SOURCE_LABELS[c.source]})
            </span>
          </div>
          <div className={s.kv}>
            <span className={s.kvLabel}>Last updated</span>
            <span className={s.kvValue}>{FULL.format(c.updatedAt)}</span>
          </div>
          <div className={s.kv}>
            <span className={s.kvLabel}>Duplicate check (same phone)</span>
            <span className={`${s.kvValue} ${c.possibleDuplicates.length ? s.warnText : s.okText}`}>
              {c.possibleDuplicates.length ? `${c.possibleDuplicates.length} possible` : 'Clean'}
            </span>
          </div>
          {c.possibleDuplicates.length ? (
            <Link href={tabHref(basePath, c.id, 'relationships')} className={s.link}>
              Review duplicates →
            </Link>
          ) : null}
          {c.mayArchive ? (
            <div className={LEGACY} style={{ display: 'block', marginTop: 10 }}>
              <ArchiveButton contactId={c.id} archived={Boolean(c.archivedAt)} />
            </div>
          ) : null}
          {!c.mayUpdate ? (
            <p className={`${s.small} ${s.variant}`} style={{ marginTop: 10 }}>
              {c.mayNote
                ? 'You can see this contact because of a lead or listing of yours. You can add notes; only their assigned agent or an admin can edit them.'
                : 'You can view this contact but not change it.'}
            </p>
          ) : null}
        </Sec>
      </div>
    </>
  );
}

// ── 03. Relationships ──────────────────────────────────────────────────────

export function RelationshipsBody({
  contact: c,
  basePath,
  assignees,
  leads,
}: {
  contact: ContactView;
  basePath: string;
  assignees: ContactAssignee[];
  leads: ReactNode;
}) {
  return (
    <>
      <Sec title="Relationship Map" note="Who this person is tied to here">
        <div className={s.grid3} style={{ gap: 10, alignItems: 'stretch' }}>
          <div className={s.rows}>
            <div className={s.rowBox} style={{ background: 'var(--surface)' }}>
              <div className={s.rowMain}>
                <span className={s.rowTitle}>{c.assigneeName ?? 'Unassigned'}</span>
                <span className={s.rowSub}>Assigned agent</span>
              </div>
            </div>
            <div className={s.rowBox} style={{ background: 'var(--surface)' }}>
              <div className={s.rowMain}>
                <span className={s.rowTitle}>{CONTACT_SOURCE_LABELS[c.source]}</span>
                <span className={s.rowSub}>How they came in</span>
              </div>
            </div>
          </div>
          <div
            className={s.rowBox}
            style={{
              flexDirection: 'column',
              justifyContent: 'center',
              background: 'var(--blue-bg)',
              borderColor: 'var(--blue-border)',
              textAlign: 'center',
            }}
          >
            <span
              className={s.avatar}
              style={{
                width: 40,
                height: 40,
                background: 'var(--blue)',
                color: 'var(--on-primary)',
                border: 0,
              }}
            >
              {initials(c.name)}
            </span>
            <span className={s.rowTitle}>{c.name}</span>
            <span className={s.blueText}>Central Contact · {contactCode(c.id)}</span>
          </div>
          <div className={s.rows}>
            <Link
              href={tabHref(basePath, c.id, 'properties')}
              className={s.rowBox}
              style={{ background: 'var(--surface)' }}
            >
              <div className={s.rowMain}>
                <span className={s.rowTitle}>Properties</span>
                <span className={s.rowSub}>Linked and enquired about</span>
              </div>
            </Link>
            <Link
              href={tabHref(basePath, c.id, 'enquiries')}
              className={s.rowBox}
              style={{ background: 'var(--surface)' }}
            >
              <div className={s.rowMain}>
                <span className={s.rowTitle}>Leads</span>
                <span className={s.rowSub}>Enquiries, inspections, offers</span>
              </div>
            </Link>
          </div>
        </div>
      </Sec>
      <Sec title="Contact Roles">
        {c.roles.length ? (
          <table className={s.miniTable}>
            <thead>
              <tr>
                <th style={{ background: 'none', paddingLeft: 0 }}>Role</th>
                <th style={{ background: 'none' }}>How it was set</th>
                <th style={{ background: 'none', textAlign: 'left' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {c.roles.map((r) => (
                <tr key={r}>
                  <td style={{ paddingLeft: 0 }}>{CONTACT_ROLE_LABELS[r]}</td>
                  <td className={s.variant}>
                    {c.inferredRoles.includes(r) ? 'Read off what they did' : 'Set by hand'}
                  </td>
                  <td style={{ textAlign: 'left' }}>
                    <span className={`${s.pill} ${s.tOk}`}>Active</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className={`${s.small} ${s.variant}`}>No roles yet. Edit the contact to set them.</p>
        )}
      </Sec>
      <Sec title="Agency Relationship">
        <div className={s.kv}>
          <span className={s.kvLabel}>Assigned agent</span>
          <span className={s.kvValue}>
            {c.mayAssign ? (
              <span className={s.inlineSelect}>
                <ContactAssign contactId={c.id} assignedTo={c.assignedTo} assignees={assignees} />
              </span>
            ) : (
              (c.assigneeName ?? 'Unassigned')
            )}
          </span>
        </div>
        <div className={s.kv}>
          <span className={s.kvLabel}>Source</span>
          <span className={s.kvValue}>{CONTACT_SOURCE_LABELS[c.source]}</span>
        </div>
        <div className={s.kv}>
          <span className={s.kvLabel}>Contact since</span>
          <span className={s.kvValue}>{LONG.format(c.createdAt)}</span>
        </div>
      </Sec>
      {c.possibleDuplicates.length ? (
        <Sec
          title="Possible Duplicates (same phone)"
          note="Never merged automatically — a shared phone can be two people"
        >
          <div className={s.rows}>
            {c.possibleDuplicates.map((d) => (
              <div key={d.id} className={s.rowBox}>
                <div className={s.rowMain}>
                  <Link href={`${basePath}/${d.id}`} className={s.rowTitle}>
                    {d.name}
                  </Link>
                  <span className={s.rowSub}>{[d.email, d.phone].filter(Boolean).join(' · ')}</span>
                </div>
                {c.mayMerge ? (
                  <MergeButton survivorId={c.id} duplicateId={d.id} duplicateName={d.name} />
                ) : null}
              </div>
            ))}
          </div>
        </Sec>
      ) : null}
      <Sec title="Opportunity Relationships (Leads)">
        <div className={EMBED}>{leads}</div>
      </Sec>
    </>
  );
}

/** The contact's leads as the design's tiles: what needs a reply first, then the stages in one line. */
export function LeadTiles({ summary: l }: { summary: ContactLeadSummary }) {
  if (!l.total) return null;
  return (
    <>
      <Tiles>
        <Tile label="Total leads" value={l.total} />
        <Tile label="Open, no reply yet" value={l.waiting} tone={l.waiting ? 'warn' : undefined} />
        <Tile label="Average first reply" value={l.averageFirstReplySeconds === null ? '—' : durationWords(l.averageFirstReplySeconds)} />
        <Tile label="Open deals" value={l.openDeals} />
      </Tiles>
      <p className={`${s.small} ${s.variant}`}>
        New {l.new} · Contacted {l.contacted} · Qualified {l.qualified} · Nurture {l.nurture} · Closed {l.closed}
        {l.latestAt ? ` · latest ${WHEN.format(l.latestAt)}` : ''}
      </p>
    </>
  );
}

// ── 04. Properties ─────────────────────────────────────────────────────────

export function PropertiesBody({
  contact: c,
  basePath,
  properties,
  matching,
  matchingTotal,
  webUrl,
  list,
  requirements,
  activity,
}: {
  contact: ContactView;
  basePath: string;
  properties: ContactPropertyView[];
  matching: MatchingListing[];
  matchingTotal: number;
  webUrl: string;
  list: ReactNode;
  requirements: ReactNode;
  activity: ReactNode;
}) {
  const has = (rel: string[]) =>
    properties.filter((p) => p.links.some((l) => rel.includes(l.relation))).length;
  return (
    <>
      <Tiles>
        <Tile label="Owned / Landlord" value={has(['owner', 'landlord'])} />
        <Tile label="Selling" value={has(['vendor'])} />
        <Tile label="Renting / Tenant" value={has(['tenant'])} />
        <Tile
          label="Enquired / Interested"
          value={
            properties.filter(
              (p) => p.leadKinds.length || p.links.some((l) => l.relation === 'interested'),
            ).length
          }
        />
      </Tiles>
      <Sec title="Linked Properties" note="Owned, selling, renting and enquired about">
        <div className={EMBED}>{list}</div>
      </Sec>
      <Sec title="Property Preferences (Requirements)" id="requirements">
        <div className={EMBED}>{requirements}</div>
      </Sec>
      <Sec
        title="Property Matching"
        tone="blue"
        note={
          matchingTotal
            ? `${matchingTotal} live listing${matchingTotal === 1 ? '' : 's'} fit their brief`
            : undefined
        }
      >
        {matching.length ? (
          <div className={s.rows}>
            {matching.map((m) => (
              <div key={m.id} className={s.rowBox} style={{ background: 'var(--surface)' }}>
                <div className={s.rowMain}>
                  <a
                    href={`${webUrl}/listing/${m.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className={s.rowTitle}
                  >
                    {m.address} ↗
                  </a>
                  <span className={s.rowSub}>{m.price ?? 'Price not stated'}</span>
                </div>
                <span className={`${s.pill} ${s.tOk}`}>Fits brief</span>
              </div>
            ))}
          </div>
        ) : (
          <p className={`${s.small} ${s.variant}`}>
            {c.mayUpdate
              ? 'No live listing fits their brief. Add requirements above and new listings are matched against them.'
              : 'No live listing fits their brief.'}
          </p>
        )}
      </Sec>
      <Sec
        title="Inspections & Website Activity"
        id="activity"
        action={
          <Link href={tabHref(basePath, c.id, 'calendar')} className={s.link}>
            Book an inspection →
          </Link>
        }
      >
        <div className={EMBED}>{activity}</div>
      </Sec>
    </>
  );
}

// ── 05. Communications ─────────────────────────────────────────────────────

export function CommunicationsBody({
  contact: c,
  basePath,
  tab,
  counts,
  facts,
  children,
}: {
  contact: ContactView;
  basePath: string;
  tab: ContactTab;
  counts: ContactCounts;
  facts: ContactSignalFacts;
  children: ReactNode;
}) {
  const now = new Date();
  const touched = lastTouch(facts);
  const preferred =
    facts.lastFromThemChannel === 'email'
      ? 'Email'
      : facts.lastFromThemChannel === 'sms'
        ? 'SMS'
        : facts.lastFromThemChannel === 'call'
          ? 'Phone'
          : '—';
  const chips = [
    { key: 'communications' as const, label: 'All' },
    { key: 'emails' as const, label: 'Email', count: counts.conversations },
    { key: 'sms' as const, label: 'SMS', count: counts.sms },
    { key: 'calls' as const, label: 'Calls', count: counts.calls },
    { key: 'messages' as const, label: 'Social' },
  ];
  return (
    <>
      <Tiles>
        <Tile label="Total Interactions" value={counts.conversations + counts.sms + counts.calls} />
        <Tile label="Last Heard Via" value={preferred} />
        <Tile label="Last Contact" value={touched ? shortAgo(touched, now) : '—'} />
        <Tile
          label="Consent Status"
          value={
            <span className={c.emailOptOutAt ? s.badText : c.marketingConsent ? s.okText : ''}>
              {c.emailOptOutAt ? 'Opted Out' : c.marketingConsent ? 'Opted In' : 'Not given'}
            </span>
          }
        />
      </Tiles>
      <Sec title="Unified Communications Feed (Email · SMS · Calls · Social)">
        <Chips
          items={chips.map((x) => ({
            label: x.label,
            href: tabHref(basePath, c.id, x.key),
            on: tab === x.key,
            ...(x.count ? { count: x.count } : {}),
          }))}
        />
        <div className={EMBED}>{children}</div>
      </Sec>
    </>
  );
}

// ── 06. Timeline ───────────────────────────────────────────────────────────

export const TIMELINE_KINDS = {
  all: { label: 'All', types: null },
  comms: { label: 'Comms', types: ['email', 'sms', 'call'] },
  opportunities: { label: 'Opportunities', types: ['lead'] },
  notes: { label: 'Notes', types: ['note'] },
  changes: { label: 'Record Changes', types: ['activity'] },
  website: { label: 'Website', types: ['site'] },
} as const satisfies Record<
  string,
  { label: string; types: readonly TimelineItem['type'][] | null }
>;
export type TimelineKind = keyof typeof TIMELINE_KINDS;
/** Communications' "All": every message both ways, and their enquiries. */
export const COMMS_FEED: readonly TimelineItem['type'][] = ['lead', 'email', 'sms', 'call'];
export const parseTimelineKind = (v: string | undefined): TimelineKind =>
  v && v in TIMELINE_KINDS ? (v as TimelineKind) : 'all';

export function TimelineBody({
  contact: c,
  basePath,
  kind,
  items,
  nextBefore,
}: {
  contact: ContactView;
  basePath: string;
  kind: TimelineKind;
  items: TimelineItem[];
  nextBefore: string | null;
}) {
  const href = (k: TimelineKind, extra: Record<string, string> = {}) =>
    tabHref(basePath, c.id, 'timeline', { ...(k === 'all' ? {} : { kind: k }), ...extra });
  return (
    <Sec title={`Complete Timeline`} note="Every enquiry, message, note and change, newest first">
      <Chips
        items={(Object.keys(TIMELINE_KINDS) as TimelineKind[]).map((k) => ({
          label: TIMELINE_KINDS[k].label,
          href: href(k),
          on: kind === k,
        }))}
      />
      <div className={EMBED}>
        <TimelineList items={items} basePath={basePath} contactId={c.id} />
      </div>
      {nextBefore ? (
        <Link href={href(kind, { before: nextBefore })} className={`${s.btnXs} ${s.more}`}>
          Older →
        </Link>
      ) : null}
    </Sec>
  );
}

// ── 07. Tasks & Activities ─────────────────────────────────────────────────

export function TasksBody({
  contact: c,
  upcoming,
  past,
  schedule,
}: {
  contact: ContactView;
  upcoming: number;
  past: number;
  schedule: ReactNode;
}) {
  const now = new Date();
  const overdue = Boolean(c.nextActionAt && c.nextActionAt < now);
  return (
    <>
      <Tiles>
        <Tile label="Next Action" value={c.nextAction ? 'Set' : 'None'} />
        <Tile label="Overdue" value={overdue ? 1 : 0} tone={overdue ? 'bad' : undefined} />
        <Tile label="Upcoming Appointments" value={upcoming} tone="blue" />
        <Tile label="Past Appointments" value={past} tone="ok" />
      </Tiles>
      <Sec title="Next Action" note="What should happen next with this person">
        {c.mayUpdate ? (
          <NextActionForm
            contactId={c.id}
            nextAction={c.nextAction ?? ''}
            nextActionAtIso={c.nextActionAt ? c.nextActionAt.toISOString() : null}
          />
        ) : c.nextAction ? (
          <p className={s.small}>
            {c.nextAction}
            {c.nextActionAt ? (
              <span className={overdue ? s.badText : s.variant}>
                {' '}
                · {overdue ? 'overdue' : 'due'}{' '}
                <LocalTime iso={c.nextActionAt.toISOString()} style="short" />
              </span>
            ) : null}
          </p>
        ) : (
          <p className={`${s.small} ${s.variant}`}>None set.</p>
        )}
      </Sec>
      <Sec title="Appointments & Inspections">
        <div className={EMBED}>{schedule}</div>
      </Sec>
    </>
  );
}

// ── 08. Documents ──────────────────────────────────────────────────────────

export function DocumentsBody({
  total,
  ready,
  privateCount,
  fromEmail,
  children,
}: {
  total: number;
  ready: number;
  privateCount: number;
  fromEmail: number;
  children: ReactNode;
}) {
  return (
    <>
      <Tiles>
        <Tile label="Total Documents" value={total} />
        <Tile label="Ready to Read" value={ready} tone="ok" />
        <Tile label="Private" value={privateCount} tone="blue" />
        <Tile label="From Email" value={fromEmail} tone="warn" />
      </Tiles>
      <Sec title="Contact & Transaction Document Vault">
        <div className={EMBED}>{children}</div>
      </Sec>
    </>
  );
}
