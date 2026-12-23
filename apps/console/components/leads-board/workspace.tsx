import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  agoWords,
  contactLeadSummary,
  contactSignalFacts,
  ContactError,
  ENGAGEMENT_LABELS,
  getContact,
  listBuyerRequirements,
  listContactAssignees,
  listContactNotes,
  listContactProperties,
  listContactSiteHistory,
  listContactTimeline,
  listMatchingListings,
  profileSignals,
  requirementPriceText,
  type BuyerRequirementView,
  type ContactAssignee,
  type ContactSignals,
  type ContactView,
  type Engagement,
  type Nudge,
  type TimelineItem,
} from '@repo/core/contacts';
import { listAgencyLeads, listLeadAssignees, type LeadAssignee, type LeadRow } from '@repo/core/leads';
import { listAppointments, type AppointmentView } from '@repo/core/appointments';
import { listContactSocialMessages, type SocialMessageRow } from '@repo/core/social';
import { documentStorageConfigured, listDocuments, RECORD_KINDS } from '@repo/core/documents';
import { ContactAssign } from '@/components/contacts/contact-assign';
import { DocumentsPanel } from '@/components/documents/documents-panel';
import { LeadAssignControl, LeadStatusControl } from '@/components/lead-triage';
import hub from '@/components/live-hub/live-hub.module.css';
import { getConsoleDb } from '@/lib/db';
import { loadListingActor } from '@/lib/load-actor';
import { requireConsoleAccess } from '@/lib/require-console-access';
import { initials } from './board-page';
import s from './leads.module.css';
import { NoteBox } from './note-box';
import { parseWorkspaceTab, surfacePaths, tabPath, WORKSPACE_TABS, type LeadsSurface, type WorkspaceTab } from './paths';

/**
 * The lead workspace (ADR 0134; mocks docs/mocks/leads/ws-*.html). The design opens it as a popup over the board; here
 * every tab is its own page with Back and Next, so a link can be shared and Back works. It is one contact's record —
 * every read is the contact profile's own (ADR 0018), scoped in core, so it shows what `/customers/<id>` would.
 */

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

const FULL = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Sydney' });
const SHORT = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Sydney' });
const STAMP = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Sydney' });

const ENGAGEMENT_TONE: Record<Engagement, string> = { hot: s.red!, warm: s.amber!, quiet: s.grey!, none: s.grey! };
const LEAD_STATUS_LABEL: Record<LeadRow['status'], string> = { new: 'New', contacted: 'Contacted', qualified: 'Qualified', nurture: 'Active', closed: 'Closed' };
const LEAD_STATUS_TONE: Record<LeadRow['status'], string> = { new: s.blue!, contacted: s.amber!, qualified: s.green!, nurture: s.blue!, closed: s.grey! };
const KIND_LABEL: Record<LeadRow['kind'], string> = { enquiry: 'Enquiry', inspection: 'Inspection request', appraisal: 'Appraisal request', offer: 'Private offer' };
const ROLE_LABEL: Record<string, string> = { buyer: 'Buyer', seller: 'Seller', landlord: 'Landlord', tenant: 'Tenant', investor: 'Investor', renter: 'Renter' };
const SOURCE_LABEL: Record<string, string> = { website: 'Website enquiry', manual: 'Added by agent', portal: 'Portal', import: 'Import', enquiry: 'Website enquiry', offer: 'Private offer', email: 'Email' };
const FACT_LABEL: Record<string, string> = {
  price_from: 'Budget from', price_to: 'Budget up to', bedrooms: 'Bedrooms', bathrooms: 'Bathrooms', suburbs: 'Suburbs',
  property_type: 'Property type', timeline: 'Timeframe', own_address: 'Their own address', own_when: 'Selling when',
};
const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });

const ASIDE_SUBTITLE: Record<WorkspaceTab, string> = {
  overview: 'Suggestions based on this lead’s activity.',
  personal: 'Contact & relationship context.',
  requirements: 'Qualification & property brief.',
  communication: 'Every channel, one history.',
  properties: 'Listing matches & site activity.',
  journey: 'Where each lead stands.',
  tasks: 'Follow-ups & the audit trail.',
  notes: 'Notes & documents kept with them.',
};

/** ADR 0083's nudges point at the contact profile's tabs; here they open the workspace tab that holds the same thing. */
const NUDGE_TAB: Record<string, WorkspaceTab> = {
  emails: 'communication', sms: 'communication', calls: 'communication', messages: 'communication',
  requirements: 'requirements', enquiries: 'journey', activity: 'properties', timeline: 'tasks', overview: 'overview',
};

function Icon({ name, size = 16, className = '' }: { name: string; size?: 15 | 16 | 17 | 18 | 20; className?: string }) {
  return <span className={`${hub.i} ${hub[`i${size}`]} ${className}`} aria-hidden="true">{name}</span>;
}

function Field({ label, children, mono = false }: { label: string; children: React.ReactNode; mono?: boolean }) {
  return (
    <div>
      <span className={s.fieldLabel}>{label}</span>
      <span className={s.fieldValue} style={mono ? { fontFamily: 'var(--f-mono)' } : undefined}>{children}</span>
    </div>
  );
}

const dash = <span className={s.muted}>—</span>;

function budgetOf(reqs: BuyerRequirementView[]): string | null {
  const active = reqs.find((r) => r.status === 'active') ?? reqs[0];
  return active ? requirementPriceText(active) : null;
}

function timeframeOf(leads: LeadRow[]): string | null {
  for (const l of leads) {
    const f = l.ai?.facts.find((x) => x.field === 'timeline');
    if (f && typeof f.value === 'string') return f.value;
  }
  return null;
}

function factValue(f: { field: string; value: unknown }): string {
  if (Array.isArray(f.value)) return f.value.join(', ');
  if (typeof f.value === 'number' && (f.field === 'price_from' || f.field === 'price_to')) return AUD.format(f.value);
  return String(f.value);
}

function roleOf(c: ContactView, leads: LeadRow[]): string | null {
  const r = c.roles[0] ?? c.inferredRoles[0] ?? leads.find((l) => l.ai)?.ai?.intent;
  return r ? (ROLE_LABEL[r] ?? null) : null;
}

/** What one timeline entry was, in a line. */
function describe(t: TimelineItem): { title: string; text: string | null; channel: string | null } {
  switch (t.type) {
    case 'lead':
      return { title: `${KIND_LABEL[t.kind]}: ${t.address}`, text: t.message, channel: 'Website · Incoming' };
    case 'email':
      return { title: t.direction === 'in' ? `Email received: ${t.subject}` : `Email sent: ${t.subject}${t.failed ? ' (failed)' : ''}`, text: t.preview, channel: `Email · ${t.direction === 'in' ? 'Incoming' : 'Outgoing'}` };
    case 'sms':
      return { title: t.direction === 'in' ? 'Text received' : `Text sent${t.automatic ? ' automatically' : ''}${t.failed ? ' (failed)' : ''}`, text: t.body, channel: `SMS · ${t.direction === 'in' ? 'Incoming' : 'Outgoing'}` };
    case 'call':
      return { title: t.aiStatus ? 'AI call back' : `Missed call${t.outcome ? ` · ${t.outcome.replace(/_/g, ' ')}` : ''}`, text: t.aiSummary, channel: 'Phone call' };
    case 'note':
      return { title: t.isPrivate ? 'Private note' : 'Note added', text: t.body, channel: null };
    case 'activity':
      return { title: t.kind.replace(/[_.]/g, ' ').replace(/^\w/, (c) => c.toUpperCase()), text: null, channel: null };
    case 'site':
      return { title: t.kind === 'view' ? `Viewed ${t.what}` : t.kind === 'saved' ? `Saved ${t.what}` : `Searched ${t.what}`, text: null, channel: null };
  }
}

type Ctx = {
  surface: LeadsSurface;
  p: ReturnType<typeof surfacePaths>;
  c: ContactView;
  leads: LeadRow[];
  requirements: BuyerRequirementView[];
  recent: TimelineItem[];
  signals: ContactSignals;
  webUrl: string;
  actor: Awaited<ReturnType<typeof requireConsoleAccess>>['actor'];
  sp: Params;
};

export async function LeadWorkspacePage({ surface, params, searchParams }: { surface: LeadsSurface; params: Promise<{ id: string; tab?: string }>; searchParams: Promise<Params> }) {
  const session = await requireConsoleAccess(surface);
  const { id, tab: rawTab } = await params;
  const sp = await searchParams;
  const tab = rawTab === undefined ? 'overview' : parseWorkspaceTab(rawTab);
  if (!tab) notFound();
  const p = surfacePaths(surface);
  const db = getConsoleDb();
  const actor = (await loadListingActor(session.actor.userId)) ?? session.actor;

  let view: Awaited<ReturnType<typeof getContact>>;
  try {
    view = await getContact(db, actor, id);
  } catch (err) {
    return (
      <div className={s.page}>
        <p role="alert" className={s.alert}>{err instanceof ContactError ? err.message : 'Failed to load this lead'}</p>
        <Link href={p.board} className={s.link}>← All leads</Link>
      </div>
    );
  }
  if ('mergedInto' in view) redirect(tabPath(p.board, view.mergedInto, tab));
  const c = view;

  // Every tab's header: the signals, the brief (budget), their leads (stage, timeframe, AI summary), the latest activity.
  const [facts, requirements, leadPage, recentPage, assignees] = await Promise.all([
    contactSignalFacts(db, actor, c.ref, { nextAction: c.nextAction, nextActionAt: c.nextActionAt }),
    listBuyerRequirements(db, actor, c.ref),
    listAgencyLeads(db, actor, { contactId: c.id, limit: 50 }).catch(() => null),
    listContactTimeline(db, actor, c.ref, { limit: 8 }),
    c.mayAssign ? listContactAssignees(db, actor) : Promise.resolve<ContactAssignee[]>([]),
  ]);
  const signals = profileSignals(facts, new Date());
  const leads = leadPage?.rows ?? [];
  const ctx: Ctx = { surface, p, c, leads, requirements, recent: recentPage.items, signals, webUrl: process.env.NEXT_PUBLIC_WEB_URL ?? 'http://web.lvh.me:3000', actor, sp };

  let body: React.ReactNode;
  switch (tab) {
    case 'overview': body = await OverviewTab(ctx); break;
    case 'personal': body = await PersonalTab(ctx); break;
    case 'requirements': body = <RequirementsTab {...ctx} />; break;
    case 'communication': body = await CommunicationTab(ctx); break;
    case 'properties': body = await PropertiesTab(ctx); break;
    case 'journey': body = await JourneyTab(ctx); break;
    case 'tasks': body = await TasksTab(ctx); break;
    case 'notes': body = await NotesTab(ctx); break;
  }

  const index = WORKSPACE_TABS.findIndex((t) => t.key === tab);
  const prev = WORKSPACE_TABS[index - 1];
  const next = WORKSPACE_TABS[index + 1];
  const panelOff = first(sp.panel) === 'off';
  const here = tabPath(p.board, c.id, tab);
  const role = roleOf(c, leads);
  const openLead = leads.find((l) => l.status !== 'closed') ?? leads[0];
  const budget = budgetOf(requirements);
  const timeframe = timeframeOf(leads);
  const last = recentPage.items[0];
  const anyAi = leads.some((l) => l.ai);

  return (
    <div style={{ padding: '0 var(--page-margin)' }}>
      <article className={s.ws} aria-labelledby="lead-title">
        <header className={s.wsHead}>
          <div className={s.wsTop}>
            <div className={s.wsWho}>
              <div className={s.wsAvatar}>{initials(c.name)}</div>
              <div style={{ minWidth: 0 }}>
                <div className={s.wsTitleRow}>
                  <h1 id="lead-title" className={s.wsName}>{c.name}</h1>
                  <span className={s.tag}>Contact ID: CNT-{c.id.replace(/-/g, '').slice(-6).toUpperCase()}{role ? ` · ${role} lead` : ''}</span>
                </div>
                <div className={s.wsChips}>
                  <span className={`${s.badge} ${ENGAGEMENT_TONE[signals.engagement]}`} title={signals.why}>
                    <span className={s.dot} />
                    {signals.engagement === 'none' ? ENGAGEMENT_LABELS.none : `${ENGAGEMENT_LABELS[signals.engagement]} lead`}
                  </span>
                  {openLead ? <span className={`${s.badge} ${LEAD_STATUS_TONE[openLead.status]}`}>{LEAD_STATUS_LABEL[openLead.status]}</span> : null}
                  <span className={`${s.badge} ${s.blue} ${s.chipBlueBorder}`}>
                    <Icon name="auto_awesome" size={15} />
                    Lead workspace{anyAi ? ' · AI assisted' : ''}
                  </span>
                </div>
              </div>
            </div>
            <div className={s.actions}>
              {c.mayUpdate ? (
                <Link href={`${p.contacts}/${c.id}?edit=1`} className={s.btn}>
                  <Icon name="edit" size={15} className={s.btnIcon} />
                  Edit
                </Link>
              ) : null}
              {c.mayEmail && c.email ? (
                <Link href={`${p.inbox}/new?contact=${c.id}`} className={s.btnDark}>
                  <Icon name="forum" size={15} className={s.btnIcon} />
                  Contact lead
                </Link>
              ) : c.phone ? (
                <a href={`tel:${c.phone}`} className={s.btnDark}>
                  <Icon name="call" size={15} className={s.btnIcon} />
                  Contact lead
                </a>
              ) : null}
              <Link href={panelOff ? here : `${here}?panel=off`} className={s.btnBlue} aria-pressed={!panelOff}>
                <Icon name="smart_toy" size={15} className={s.btnIcon} />
                Lead assistant
              </Link>
              <Link href={p.board} className={s.square} aria-label="Close and go back to all leads">
                <Icon name="close" size={18} />
              </Link>
            </div>
          </div>

          <div className={s.stats}>
            <div className={s.stat}>
              <span className={s.statLabel}>Phone</span>
              <span className={s.statValue}>{c.phone ? <a href={`tel:${c.phone}`}>{c.phone}</a> : dash}</span>
            </div>
            <div className={s.stat}>
              <span className={s.statLabel}>Email</span>
              <span className={s.statValue}>{c.email ? <a href={`mailto:${c.email}`} title={c.email}>{c.email}</a> : dash}</span>
            </div>
            <div className={`${s.stat} ${s.statSelect}`}>
              <span className={s.statLabel}>Assigned</span>
              {c.mayAssign && assignees.length > 0 ? (
                <ContactAssign contactId={c.id} assignedTo={c.assignedTo} assignees={assignees} />
              ) : (
                <span className={s.statValue}>{c.assigneeName ?? 'Unassigned'}</span>
              )}
            </div>
            <div className={s.stat} title={signals.why}>
              <span className={s.statLabel}>Lead signal</span>
              <span className={s.statValue}>{ENGAGEMENT_LABELS[signals.engagement]}</span>
            </div>
            <div className={s.stat}>
              <span className={s.statLabel}>Budget</span>
              <span className={s.statValue} style={{ fontFamily: 'var(--f-mono)' }}>{budget ?? dash}</span>
            </div>
            <div className={s.stat}>
              <span className={s.statLabel}>Timeframe</span>
              <span className={s.statValue} title={timeframe ? 'From what they wrote, as the AI read it' : undefined}>{timeframe ?? dash}</span>
            </div>
            <div className={s.stat}>
              <span className={s.statLabel}>Last activity</span>
              <span className={s.statValue}>{last ? `${agoWords(last.at, new Date())} ago` : dash}</span>
            </div>
          </div>

          <nav className={s.wsTabs} aria-label="Lead workspace sections">
            {WORKSPACE_TABS.map((t) => (
              <Link key={t.key} href={tabPath(p.board, c.id, t.key) + (panelOff ? '?panel=off' : '')} className={t.key === tab ? s.wsTabOn : s.wsTab} aria-current={t.key === tab ? 'page' : undefined}>
                <Icon name={t.icon} size={15} />
                {t.label}
              </Link>
            ))}
          </nav>
        </header>

        <div className={s.wsBody}>
          <div className={s.wsMain}>{body}</div>
          {panelOff ? null : <Assistant ctx={ctx} tab={tab} />}
        </div>

        <footer className={s.wsNav}>
          <Link href={p.board} className={s.btn}>
            <Icon name="arrow_back" size={15} className={s.btnIcon} />
            All leads
          </Link>
          <div className={s.navGroup}>
            {prev ? (
              <Link href={tabPath(p.board, c.id, prev.key)} className={s.btn} rel="prev">
                <Icon name="chevron_left" size={16} className={s.btnIcon} />
                Back: {prev.label}
              </Link>
            ) : null}
            <span className={s.stepCount}>{index + 1} / {WORKSPACE_TABS.length}</span>
            {next ? (
              <Link href={tabPath(p.board, c.id, next.key)} className={s.btnDark} rel="next">
                Next: {next.label}
                <Icon name="chevron_right" size={16} className={s.btnIcon} />
              </Link>
            ) : null}
          </div>
        </footer>
      </article>
    </div>
  );
}

/** The right-hand panel: the contact's next action and ADR 0083's signals — facts, not a model (ADR 0134). */
function Assistant({ ctx, tab }: { ctx: Ctx; tab: WorkspaceTab }) {
  const { c, signals, p } = ctx;
  const nudge: Nudge | undefined = signals.nudges[0];
  const action = c.nextAction
    ? { label: 'Next action', text: `${c.nextAction}${c.nextActionAt ? ` · due ${STAMP.format(c.nextActionAt)}` : ''}` }
    : nudge
      ? { label: 'From their activity', text: nudge.text }
      : { label: 'Nothing waiting', text: 'No reply owed and nothing overdue. Set a next action on the contact to keep it here.' };
  const insights = [signals.why, ...signals.nudges.map((n) => n.text)].filter((t, i, all) => all.indexOf(t) === i).slice(0, 4);
  return (
    <aside className={s.aside} aria-label="Lead assistant">
      <div className={s.asideHead}>
        <span className={s.asideTitle}>
          <Icon name="smart_toy" size={17} className={s.ok} />
          Lead assistant
        </span>
        <span className={`${s.badge} ${s.green}`}>Active</span>
      </div>
      <p className={`${s.small} ${s.muted}`}>{ASIDE_SUBTITLE[tab]}</p>
      <div className={s.nextCard}>
        <div className={s.nextLabel}>
          <span style={{ color: 'var(--blue)', fontWeight: 600 }}>Recommended next action</span>
          <span className={s.muted}>{action.label}</span>
        </div>
        <p className={s.small}>{action.text}</p>
      </div>
      <p className={s.overline}>Insights</p>
      <ul className={s.insights}>
        {insights.map((text, i) => {
          const n = signals.nudges.find((x) => x.text === text);
          const dot = i === 0 ? 'var(--ok)' : i === 1 ? 'var(--blue)' : 'var(--warn)';
          const inner = (
            <>
              <span className={s.dot} style={{ color: dot }} />
              <span>{text}</span>
            </>
          );
          return (
            <li key={text}>
              {n ? <Link href={tabPath(p.board, c.id, NUDGE_TAB[n.tab] ?? 'overview')} className={s.insight}>{inner}</Link> : <span className={s.insight}>{inner}</span>}
            </li>
          );
        })}
      </ul>
      <div className={s.asideFoot}>
        <Link href={`${p.contacts}/${c.id}?tab=calendar`} className={`${s.btnDark} ${s.asideBtn}`}>
          <Icon name="add_task" size={16} className={s.btnIcon} />
          Create follow-up task
        </Link>
      </div>
    </aside>
  );
}

// ── 1. Overview ───────────────────────────────────────────

async function OverviewTab(ctx: Ctx) {
  const { c, leads, requirements, recent, signals, p, actor } = ctx;
  const db = getConsoleDb();
  const upcoming = await listAppointments(db, actor, { contact: c.ref, when: 'upcoming', limit: 1 }).then((r) => r.rows[0] ?? null, () => null);
  const latest = leads[0];
  const summary = leads.find((l) => l.ai?.summary)?.ai?.summary ?? null;
  const lastTalk = recent.find((t) => t.type === 'email' || t.type === 'sms' || t.type === 'call' || t.type === 'lead');
  const talk = lastTalk ? describe(lastTalk) : null;
  const sourceText = latest ? `${SOURCE_LABEL[latest.source] ?? 'Website enquiry'} · ${KIND_LABEL[latest.kind]}` : (SOURCE_LABEL[c.source] ?? c.source);

  return (
    <>
      <section className={s.know}>
        <div className={s.cardHead}>
          <span className={s.asideTitle}>
            <Icon name="lightbulb" size={17} className={s.blueIcon} />
            Important things to know
          </span>
          <span className={`${s.badge} ${s.blue} ${s.chipBlueBorder}`} style={{ background: 'var(--surface)' }}>{summary ? 'AI generated' : 'From activity'}</span>
        </div>
        <p className={s.itemText}>{summary ?? signals.why}</p>
      </section>

      <div className={s.grid3}>
        <section className={`${s.card} ${s.span2}`}>
          <div className={s.cardHead}>
            <h2 className={s.h3}>Overview</h2>
            {c.mayUpdate ? <Link href={`${p.contacts}/${c.id}?edit=1`} className={s.link}>Edit details</Link> : null}
          </div>
          <div className={s.fields}>
            <Field label="Lead type">{roleOf(c, leads) ?? dash}</Field>
            <Field label="Lead source">{sourceText}</Field>
            <Field label="Created">{FULL.format(latest?.createdAt ?? c.createdAt)}</Field>
            <Field label="Assigned to">{c.assigneeName ?? 'Unassigned'}</Field>
            <Field label="Budget" mono>{budgetOf(requirements) ?? dash}</Field>
            <Field label="Purchase timeframe">{timeframeOf(leads) ?? dash}</Field>
          </div>
        </section>
        <section className={s.panelCard}>
          <div className={s.cardHead}>
            <h2 className={s.h3}>Lead signal</h2>
            <span className={`${s.h2} ${signals.engagement === 'hot' ? s.ok : ''}`} style={{ fontFamily: 'var(--f-mono)' }}>{ENGAGEMENT_LABELS[signals.engagement]}</span>
          </div>
          <p className={`${s.small} ${s.muted}`}>{signals.why}</p>
          <span className={`${s.badge} ${s.grey}`} style={{ alignSelf: 'flex-start', border: '1px solid var(--border)', background: 'var(--surface)' }}>From activity</span>
        </section>
      </div>

      <section className={s.card}>
        <div className={s.cardHead}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h2 className={s.h3}>Lead journey</h2>
            {latest ? <span className={`${s.badge} ${latest.status === 'new' ? s.amber : s.green}`}>{latest.status === 'new' ? 'Waiting' : 'On track'}</span> : null}
          </span>
          <Link href={tabPath(p.board, c.id, 'journey')} className={s.link}>Open full journey</Link>
        </div>
        {latest ? <Steps lead={latest} /> : <p className={`${s.small} ${s.muted}`}>No enquiry from them yet: their journey starts with their first enquiry, inspection or offer.</p>}
      </section>

      <div className={s.grid2}>
        <section className={s.card}>
          <div className={s.cardHead}>
            <h2 className={s.h3}>Latest communication &amp; next follow-up</h2>
            <Link href={tabPath(p.board, c.id, 'communication')} className={s.link}>View thread</Link>
          </div>
          {talk && lastTalk ? (
            <div className={s.item}>
              <div className={s.itemRow}>
                <span className={`${s.small} ${s.muted}`}>{talk.channel}</span>
                <span className={`${s.small} ${s.muted}`}>{agoWords(lastTalk.at, new Date())} ago</span>
              </div>
              <p className={s.itemText}>{talk.text ? `“${talk.text}”` : talk.title}</p>
            </div>
          ) : (
            <p className={`${s.small} ${s.muted}`}>No emails, texts or calls with them yet.</p>
          )}
          <div className={s.rowBox}>
            <div>
              <span className={`${s.small} ${s.muted}`} style={{ display: 'block' }}>Next scheduled follow-up</span>
              <span className={s.fieldValue}>
                {upcoming ? `${upcoming.title} · ${STAMP.format(upcoming.startsAt)}` : c.nextAction ? `${c.nextAction}${c.nextActionAt ? ` · ${STAMP.format(c.nextActionAt)}` : ''}` : 'Nothing booked'}
              </span>
            </div>
            {upcoming ? <span className={`${s.badge} ${s.green}`}>Booked</span> : c.nextAction ? <span className={`${s.badge} ${s.amber}`}>To do</span> : null}
          </div>
        </section>
        <section className={s.card}>
          <h2 className={s.h3}>Recent activities</h2>
          {recent.length ? (
            <div className={s.lines}>
              {recent.slice(0, 5).map((t) => (
                <div key={`${t.type}:${t.id}`} className={s.line}>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{describe(t).title}</span>
                  <span className={`${s.mono} ${s.chip} ${s.grey}`}>{agoWords(t.at, new Date())} ago</span>
                </div>
              ))}
            </div>
          ) : (
            <p className={`${s.small} ${s.muted}`}>Nothing recorded yet.</p>
          )}
        </section>
      </div>
    </>
  );
}

/** One lead's four steps, each read off the lead itself. */
function Steps({ lead }: { lead: LeadRow }) {
  const steps: { title: string; text: string; state: 'done' | 'wait' | 'todo'; by: string }[] = [
    { title: '1. Lead captured', text: `${SOURCE_LABEL[lead.source] ?? 'Website enquiry'} · ${SHORT.format(lead.createdAt)}`, state: 'done', by: 'Automatically completed' },
    lead.ai
      ? { title: '2. AI qualification', text: lead.ai.facts.length ? `${lead.ai.facts.length} details read from their message` : 'Read: no details to keep', state: 'done', by: 'Automatically completed' }
      : { title: '2. AI qualification', text: lead.aiStatus ? `Not read (${lead.aiStatus.replace(/_/g, ' ')})` : 'Not read yet', state: 'todo', by: 'Skill off or waiting' },
    lead.assigneeName
      ? { title: `3. Assigned to ${lead.assigneeName}`, text: 'Owner set', state: 'done', by: 'Completed' }
      : { title: '3. Assignment', text: 'Nobody owns it yet', state: 'wait', by: 'Awaiting an owner' },
    lead.status === 'new'
      ? { title: '4. Follow-up', text: 'No reply recorded yet', state: 'wait', by: 'Awaiting first contact' }
      : { title: `4. ${LEAD_STATUS_LABEL[lead.status]}`, text: lead.status === 'closed' ? 'Lead closed' : 'In conversation', state: 'done', by: 'Agent completed' },
  ];
  return (
    <div className={s.steps}>
      {steps.map((st) => (
        <div key={st.title} className={st.state === 'wait' ? s.stepWait : st.state === 'todo' ? s.stepTodo : s.step}>
          <div className={s.stepHead}>
            <span>{st.title}</span>
            <Icon name={st.state === 'done' ? 'check_circle' : st.state === 'wait' ? 'schedule' : 'radio_button_unchecked'} size={16} className={st.state === 'done' ? s.ok : st.state === 'wait' ? s.warn : s.muted} />
          </div>
          <span className={s.stepText}>{st.text}</span>
          <span className={`${s.stepText} ${st.state === 'wait' ? s.warn : ''}`}>{st.by}</span>
        </div>
      ))}
    </div>
  );
}

// ── 2. Personal information ───────────────────────────────

async function PersonalTab(ctx: Ctx) {
  const { c, p, actor } = ctx;
  const db = getConsoleDb();
  const [summary, properties] = await Promise.all([contactLeadSummary(db, actor, c.ref), listContactProperties(db, actor, c.ref)]);
  const address = [c.address.line, c.address.suburb, c.address.state, c.address.postcode].filter(Boolean).join(', ');
  const kinds = (Object.entries(summary.byKind) as [LeadRow['kind'], number][]).filter(([, n]) => n > 0);
  return (
    <>
      <div className={s.banner}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icon name="hub" size={18} className={s.blueIcon} />
          <span><strong>Central Contact Record:</strong> one record shared across every lead and opportunity for {c.name}.</span>
        </span>
        <Link href={`${p.contacts}/${c.id}`} className={s.tag}>CNT-{c.id.replace(/-/g, '').slice(-6).toUpperCase()}</Link>
      </div>
      <div className={s.grid3}>
        <section className={s.card}>
          <h2 className={s.h3}>Contact details</h2>
          <div className={s.fieldsStack}>
            <Field label="Full name">{c.name}</Field>
            <Field label="Phone number">{c.phone ?? <span className={s.warn}>Missing</span>}</Field>
            <Field label="Email address">{c.email ?? <span className={s.warn}>Missing</span>}</Field>
            <Field label="Residential address">{address || <span className={s.warn}>Missing</span>}</Field>
            <Field label="Came in as">{SOURCE_LABEL[c.source] ?? c.source}</Field>
            <Field label="Added">{FULL.format(c.createdAt)}</Field>
          </div>
        </section>
        <section className={s.card}>
          <h2 className={s.h3}>Consent &amp; preferences</h2>
          <div className={s.fieldsStack}>
            <Field label="Marketing consent">{c.marketingConsent ? `Given ${FULL.format(c.marketingConsent.at)}${c.marketingConsent.byName ? `, recorded by ${c.marketingConsent.byName}` : ''}` : 'Not recorded'}</Field>
            <Field label="Email">{c.emailOptOutAt ? `Unsubscribed ${FULL.format(c.emailOptOutAt)}` : 'Receives email'}</Field>
            <Field label="Ad audiences">{c.adAudienceConsent ? `Consented ${FULL.format(c.adAudienceConsent.at)}` : 'Not consented'}</Field>
            <Field label="Tags">{c.tags.length ? c.tags.join(', ') : dash}</Field>
            {c.missing.length ? <Field label="Still missing">{c.missing.join(', ')}</Field> : null}
          </div>
        </section>
        <section className={s.card}>
          <h2 className={s.h3}>Relationship information</h2>
          <div className={s.fieldsStack}>
            <Field label="Roles">
              {[...c.roles.map((r) => ROLE_LABEL[r] ?? r), ...c.inferredRoles.filter((r) => !c.roles.includes(r)).map((r) => `${ROLE_LABEL[r] ?? r} (from what they did)`)].join(', ') || dash}
            </Field>
            <Field label="Leads">
              {summary.total ? `${summary.total} — ${kinds.map(([k, n]) => `${n} ${KIND_LABEL[k].toLowerCase()}${n === 1 ? '' : 's'}`).join(', ')}` : 'None yet'}
            </Field>
            <Field label="Linked properties">
              {properties.length ? (
                <span className={s.list} style={{ gap: 2 }}>
                  {properties.slice(0, 4).map((pr) => <Link key={pr.propertyId} href={`${p.properties}/${pr.propertyId}`} className={s.link}>{pr.address}</Link>)}
                </span>
              ) : dash}
            </Field>
            <Field label="Open deals">{summary.openDeals || dash}</Field>
            {c.possibleDuplicates.length ? <Field label="Possible duplicates">{c.possibleDuplicates.map((d) => d.name).join(', ')}</Field> : null}
          </div>
        </section>
      </div>
    </>
  );
}

// ── 3. Requirements & qualification ───────────────────────

function RequirementsTab({ c, leads, requirements, p }: Ctx) {
  const understood = leads.find((l) => l.ai);
  const roles = new Set<string>([...c.roles, ...c.inferredRoles]);
  return (
    <>
      <div className={s.itemRow}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className={`${s.small} ${s.muted}`}>Lead type:</span>
          {(['buyer', 'seller', 'landlord', 'tenant', 'investor'] as const).map((r) => (
            <span key={r} className={roles.has(r) ? s.pillOn : s.pill}>{ROLE_LABEL[r]}</span>
          ))}
        </span>
        <span className={`${s.badge} ${s.grey}`} style={{ border: '1px solid var(--border)' }}>Agent entered{understood ? ' + AI read' : ''}</span>
      </div>
      <div className={s.grid3}>
        <section className={`${s.card} ${s.span2}`}>
          <div className={s.cardHead}>
            <h2 className={s.h3}>{roles.has('tenant') && !roles.has('buyer') ? 'Rental brief' : 'Buyer requirements'}</h2>
            {c.mayUpdate ? <Link href={`${p.contacts}/${c.id}?tab=requirements`} className={s.link}>{requirements.length ? 'Edit brief' : 'Add a brief'}</Link> : null}
          </div>
          {requirements.length ? (
            requirements.map((r) => (
              <div key={r.id} className={s.fields}>
                <Field label="Preferred locations">{r.suburbs.length ? r.suburbs.join(', ') : 'Anywhere'}</Field>
                <Field label="Budget range" mono>{requirementPriceText(r) ?? 'Any price'}</Field>
                <Field label="Property type">{r.propertyTypes.length ? r.propertyTypes.join(', ') : 'Any'}</Field>
                <Field label="Bedrooms & bathrooms">{[r.minBedrooms ? `${r.minBedrooms}+ bed` : null, r.minBathrooms ? `${r.minBathrooms}+ bath` : null].filter(Boolean).join(' · ') || 'Any'}</Field>
                <Field label="Looking to">{r.channel === 'rent' ? 'Rent' : 'Buy'}</Field>
                <Field label="Status">{r.status}</Field>
                {r.note ? <div style={{ gridColumn: '1 / -1' }}><Field label="Notes">{r.note}</Field></div> : null}
              </div>
            ))
          ) : (
            <p className={`${s.small} ${s.muted}`}>No brief yet. A brief is matched against every new listing, in SQL.</p>
          )}
        </section>
        <section className={s.panelCard}>
          <div className={s.cardHead}>
            <h2 className={s.h3}>Qualification assessment</h2>
            {understood?.ai ? <span className={`${s.badge} ${s.green}`}>AI read</span> : null}
          </div>
          {understood?.ai ? (
            <div className={s.qa}>
              <div className={`${s.qaRow} ${s.qaHead}`}><span>Qualification</span><span>Result</span></div>
              <div className={s.qaRow}><span>Intent</span><span className={s.strong}>{ROLE_LABEL[understood.ai.intent] ?? understood.ai.intent.replace(/_/g, ' ')}</span></div>
              <div className={s.qaRow}><span>Urgency</span><span className={s.strong}>{understood.ai.urgency === 'high' ? 'High' : understood.ai.urgency ? 'Normal' : '—'}</span></div>
              {understood.ai.facts.map((f) => (
                <div key={f.field} className={s.qaRow} title={`“${f.quote}”`}>
                  <span>{FACT_LABEL[f.field] ?? f.field}</span>
                  <span className={s.strong}>{factValue(f)}</span>
                </div>
              ))}
              {understood.ai.intentWhy ? <p className={`${s.small} ${s.muted}`} style={{ marginTop: 8 }}>{understood.ai.intentWhy}</p> : null}
            </div>
          ) : (
            <p className={`${s.small} ${s.muted}`}>Not read yet. When the lead-understanding skill is on, each enquiry’s intent, urgency and details appear here, labelled as the AI’s.</p>
          )}
        </section>
      </div>
    </>
  );
}

// ── 4. Communication ──────────────────────────────────────

const CHANNELS = ['all', 'email', 'sms', 'call', 'social', 'website'] as const;
type Channel = (typeof CHANNELS)[number];
const CHANNEL_LABEL: Record<Channel, string> = { all: 'All channels', email: 'Email', sms: 'SMS', call: 'Calls', social: 'Facebook & Instagram', website: 'Website' };

async function CommunicationTab(ctx: Ctx) {
  const { c, p, actor, sp } = ctx;
  const db = getConsoleDb();
  const raw = first(sp.channel);
  const channel: Channel = (CHANNELS as readonly string[]).includes(raw ?? '') ? (raw as Channel) : 'all';
  const [page, social] = await Promise.all([
    listContactTimeline(db, actor, c.ref, { limit: 60 }),
    listContactSocialMessages(db, c.ref, 30).catch((): SocialMessageRow[] => []),
  ]);
  type Msg = { key: string; at: Date; channel: Channel; chip: string; title: string; text: string | null; href: string | null; tone: string };
  const msgs: Msg[] = [];
  for (const t of page.items) {
    if (t.type === 'email') msgs.push({ key: `e${t.id}`, at: t.at, channel: 'email', chip: `Email · ${t.direction === 'in' ? 'Incoming' : 'Outgoing'}`, title: t.subject, text: t.preview, href: `${p.inbox}?thread=${t.threadId}`, tone: t.failed ? s.red! : t.direction === 'in' ? s.green! : s.blue! });
    else if (t.type === 'sms') msgs.push({ key: `s${t.id}`, at: t.at, channel: 'sms', chip: `SMS · ${t.direction === 'in' ? 'Incoming' : 'Outgoing'}`, title: t.who ?? (t.direction === 'in' ? c.name : 'Agency'), text: t.body, href: null, tone: t.failed ? s.red! : t.direction === 'in' ? s.green! : s.grey! });
    else if (t.type === 'call') msgs.push({ key: `c${t.id}`, at: t.at, channel: 'call', chip: t.aiStatus ? 'AI call back' : 'Missed call', title: c.name, text: t.aiSummary, href: `${p.calls}?call=${t.id}`, tone: s.amber! });
    else if (t.type === 'lead') msgs.push({ key: `l${t.id}`, at: t.at, channel: 'website', chip: `Website · ${KIND_LABEL[t.kind]}`, title: t.address, text: t.message, href: t.threadId ? `${p.inbox}?thread=${t.threadId}` : null, tone: s.green! });
  }
  for (const m of social) msgs.push({ key: `m${m.id}`, at: m.sentAt, channel: 'social', chip: `${m.platform === 'instagram' ? 'Instagram' : 'Facebook'} · ${m.kind === 'dm' ? 'Message' : 'Comment'}`, title: m.pageName, text: m.text, href: '/social', tone: s.blue! });
  msgs.sort((a, b) => b.at.getTime() - a.at.getTime());
  const shown = channel === 'all' ? msgs : msgs.filter((m) => m.channel === channel);
  const here = tabPath(p.board, c.id, 'communication');

  return (
    <>
      <div className={s.itemRow}>
        <nav className={s.pills} aria-label="Channel">
          {CHANNELS.map((ch) => (
            <Link key={ch} href={ch === 'all' ? here : `${here}?channel=${ch}`} className={ch === channel ? s.pillOn : s.pill} aria-current={ch === channel ? 'page' : undefined}>
              {CHANNEL_LABEL[ch]}
            </Link>
          ))}
        </nav>
        <span className={`${s.small} ${s.muted}`}>Unified contact history across all opportunities</span>
      </div>
      {shown.length ? (
        <div className={s.list}>
          {shown.map((m) => (
            <article key={m.key} className={s.item} style={{ background: 'var(--surface)' }}>
              <div className={s.itemRow}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span className={`${s.badge} ${m.tone}`}>{m.chip}</span>
                  <span className={s.itemTitle} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.title}</span>
                </span>
                <span className={s.tag}>{STAMP.format(m.at)}{m.href ? <> · <Link href={m.href} className={s.link}>Open</Link></> : null}</span>
              </div>
              {m.text ? <p className={s.itemText}>{m.text}</p> : null}
            </article>
          ))}
        </div>
      ) : (
        <div className={s.empty} style={{ padding: 24 }}>
          <p className={s.emptyTitle}>Nothing on this channel yet</p>
        </div>
      )}
      {c.mayEmail && c.email ? (
        <form action={`${p.inbox}/new`} method="get" className={s.compose}>
          <input type="hidden" name="contact" value={c.id} />
          <div className={s.itemRow}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className={s.small}>Reply via</span>
              <span className={s.btn}>Email</span>
              <Link href={`${p.inbox}/texts`} className={s.btn}>SMS</Link>
            </span>
            <span className={`${s.small} ${s.muted}`}>Opens the email with your words, to check and send</span>
          </div>
          <div className={s.composeRow}>
            <input className={s.input} name="body" placeholder={`Write a message to ${c.name}…`} aria-label={`Message to ${c.name}`} maxLength={5000} />
            <button type="submit" className={s.btnDark}>Send</button>
          </div>
        </form>
      ) : null}
    </>
  );
}

// ── 5. Properties & matching ──────────────────────────────

async function PropertiesTab(ctx: Ctx) {
  const { c, p, actor, webUrl } = ctx;
  const db = getConsoleDb();
  const [properties, history, matches] = await Promise.all([
    listContactProperties(db, actor, c.ref),
    listContactSiteHistory(db, actor, c.ref, { page: 1 }),
    listMatchingListings(db, c.ref, 6),
  ]);
  return (
    <>
      <div className={s.grid2}>
        <section className={s.card}>
          <h2 className={s.h3}>Properties of interest</h2>
          {properties.length ? (
            <div className={s.list}>
              {properties.slice(0, 8).map((pr) => (
                <div key={pr.propertyId} className={s.item}>
                  <div className={s.itemRow}>
                    <Link href={`${p.properties}/${pr.propertyId}`} className={s.itemTitle}>{pr.address}</Link>
                    <span className={`${s.badge} ${pr.leadKinds.includes('offer') ? s.red : s.grey}`}>
                      {pr.leadKinds.length ? pr.leadKinds.map((k) => KIND_LABEL[k]).join(' & ') : (pr.links[0]?.relation ?? 'Linked').replace(/_/g, ' ')}
                    </span>
                  </div>
                  <span className={`${s.small} ${s.muted}`}>Last {SHORT.format(pr.lastAt)}{pr.listingId ? <> · <a href={`${webUrl}/listing/${pr.listingId}`} target="_blank" rel="noreferrer" className={s.link}>View ad</a></> : null}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className={`${s.small} ${s.muted}`}>No enquiries or linked addresses yet.</p>
          )}
        </section>
        <section className={s.card}>
          <div className={s.cardHead}>
            <h2 className={s.h3}>Property activity</h2>
            <span className={s.tag}>{history.views} views · {history.saved} saved · {history.searches} searches</span>
          </div>
          {history.rows.length ? (
            <div className={s.list}>
              {history.rows.slice(0, 6).map((h) => (
                <div key={h.id} className={s.rowBox}>
                  <span><strong>{h.kind === 'view' ? 'Viewed:' : h.kind === 'saved' ? 'Saved:' : 'Searched:'}</strong> {h.what}</span>
                  <span className={`${s.small} ${s.muted} ${s.nowrap}`}>{SHORT.format(h.at)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className={`${s.small} ${s.muted}`}>{history.tie === 'none' ? 'No website account tied to them, so no views or searches to show.' : 'No views, saves or searches yet.'}</p>
          )}
        </section>
      </div>
      <section className={s.card}>
        <div className={s.cardHead}>
          <h2 className={s.h3}>Property recommendations</h2>
          <span className={`${s.badge} ${s.blue}`}>Matches their brief</span>
        </div>
        {matches.length ? (
          <div className={s.grid3}>
            {matches.map((m) => (
              <div key={m.id} className={s.item}>
                <span className={s.itemTitle}>{m.address}</span>
                <span className={s.mono}>{m.price ?? 'Price on request'}</span>
                <div className={s.itemRow} style={{ marginTop: 6 }}>
                  <a href={`${webUrl}/listing/${m.id}`} target="_blank" rel="noreferrer" className={s.link}>View listing</a>
                  {c.mayEmail && c.email ? (
                    <Link href={`${p.inbox}/new?${new URLSearchParams({ contact: c.id, body: `I thought this might suit you: ${m.address} — ${webUrl}/listing/${m.id}` })}`} className={s.btnDark}>Share listing</Link>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className={`${s.small} ${s.muted}`}>{ctx.requirements.length ? 'No live listing fits their brief right now.' : 'Add a brief on Requirements and live listings that fit it show here.'}</p>
        )}
      </section>
    </>
  );
}

// ── 6. Lead journey ───────────────────────────────────────

async function JourneyTab(ctx: Ctx) {
  const { c, leads, p, actor } = ctx;
  const assignees = await listLeadAssignees(getConsoleDb(), actor).catch((): LeadAssignee[] => []);
  const open = leads.filter((l) => l.status !== 'closed').length;
  return (
    <>
      <div className={s.journeyHead}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h2 className={s.h3}>Lead journey</h2>
          <span className={`${s.badge} ${open ? s.green : s.grey}`}>{open ? `${open} open` : 'Nothing open'}</span>
        </span>
        <span className={s.actions}>
          <Link href={p.automations} className={s.btn}>Automations</Link>
          <Link href={tabPath(p.board, c.id, 'tasks')} className={s.btn}>View history</Link>
        </span>
      </div>
      {leads.length === 0 ? (
        <p className={`${s.small} ${s.muted}`}>No enquiries, inspections, appraisals or offers from them yet.</p>
      ) : (
        leads.map((l) => (
          <section key={l.id} className={s.card}>
            <div className={s.cardHead}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h3 className={s.h3}>{KIND_LABEL[l.kind]}: {l.address}</h3>
                <span className={s.tag}>#{l.id.replace(/-/g, '').slice(-6).toUpperCase()} · {SHORT.format(l.createdAt)}</span>
              </span>
              <span className={`${s.actions} ${s.triage}`}>
                <LeadStatusControl leadId={l.id} status={l.status} mayUpdate={l.mayUpdate} />
                <LeadAssignControl leadId={l.id} kind={l.kind} assignedTo={l.assignedTo} assigneeName={l.assigneeName} assignees={assignees} />
              </span>
            </div>
            <JourneySteps lead={l} inbox={p.inbox} />
          </section>
        ))
      )}
    </>
  );
}

function JourneySteps({ lead: l, inbox }: { lead: LeadRow; inbox: string }) {
  type Step = { title: string; chip: string; tone: string; text: string; icon: string; wait?: boolean; action?: React.ReactNode };
  const steps: Step[] = [
    { title: 'Lead captured', chip: 'Automatically completed', tone: s.green!, icon: 'check_circle', text: `${SOURCE_LABEL[l.source] ?? 'Website enquiry'} entered · ${STAMP.format(l.createdAt)}` },
    l.ai
      ? { title: 'AI information extraction', chip: 'Automatically completed', tone: s.green!, icon: 'check_circle', text: l.ai.facts.length ? `Read: ${l.ai.facts.map((f) => (FACT_LABEL[f.field] ?? f.field).toLowerCase()).join(', ')}` : 'Read: no details to keep' }
      : { title: 'AI information extraction', chip: 'Not run', tone: s.grey!, icon: 'radio_button_unchecked', text: l.aiStatus ? `Skipped: ${l.aiStatus.replace(/_/g, ' ')}` : 'Waiting, or the lead-understanding skill is off' },
    l.ai
      ? { title: 'AI qualification', chip: 'Automatically completed', tone: s.green!, icon: 'check_circle', text: `${ROLE_LABEL[l.ai.intent] ?? l.ai.intent.replace(/_/g, ' ')}${l.ai.urgency === 'high' ? ', urgent' : ''}` }
      : { title: 'AI qualification', chip: 'Not run', tone: s.grey!, icon: 'radio_button_unchecked', text: 'Needs the extraction above' },
    l.assigneeName
      ? { title: 'Agent assignment', chip: 'Completed', tone: s.green!, icon: 'check_circle', text: `Assigned to ${l.assigneeName}` }
      : { title: 'Agent assignment', chip: 'Awaiting', tone: s.amber!, icon: 'schedule', text: 'Nobody owns it yet', wait: true },
    l.status === 'new'
      ? { title: 'Initial follow-up', chip: 'Awaiting reply', tone: s.amber!, icon: 'pending_actions', text: 'No reply recorded yet', wait: true, action: l.threadId ? <Link href={`${inbox}?thread=${l.threadId}`} className={s.btnDark}>Reply</Link> : null }
      : { title: 'Initial follow-up', chip: 'Agent completed', tone: s.green!, icon: 'check_circle', text: `Now ${LEAD_STATUS_LABEL[l.status].toLowerCase()}` },
  ];
  return (
    <div className={s.list}>
      {steps.map((st) => (
        <div key={st.title} className={st.wait ? s.journeyStepWait : s.journeyStep}>
          <Icon name={st.icon} size={18} className={st.tone === s.green ? s.ok : st.wait ? s.warn : s.journeyIcon} />
          <div className={s.journeyBody}>
            <div className={s.journeyTitle}>
              {st.title}
              <span className={`${s.badge} ${st.tone}`}>{st.chip}</span>
            </div>
            <span className={`${s.small} ${s.muted}`}>{st.text}</span>
          </div>
          {st.action ?? null}
        </div>
      ))}
    </div>
  );
}

// ── 7. Tasks & activities ─────────────────────────────────

async function TasksTab(ctx: Ctx) {
  const { c, p, actor } = ctx;
  const db = getConsoleDb();
  const [upcoming, past, page] = await Promise.all([
    listAppointments(db, actor, { contact: c.ref, when: 'upcoming', limit: 10 }).then((r) => r.rows, (): AppointmentView[] => []),
    listAppointments(db, actor, { contact: c.ref, when: 'past', limit: 6 }).then((r) => r.rows, (): AppointmentView[] => []),
    listContactTimeline(db, actor, c.ref, { limit: 25 }),
  ]);
  const tasks = [
    ...(c.nextAction ? [{ key: 'next', title: c.nextAction, meta: `Next action${c.assigneeName ? ` · ${c.assigneeName}` : ''}${c.nextActionAt ? ` · Due ${STAMP.format(c.nextActionAt)}` : ''}`, done: false }] : []),
    ...upcoming.map((a) => ({ key: a.id, title: a.title, meta: `${a.assignedAgentName ? `Assigned: ${a.assignedAgentName} · ` : ''}${STAMP.format(a.startsAt)}${a.propertyAddress ? ` · ${a.propertyAddress}` : ''}`, done: false })),
    ...past.map((a) => ({ key: a.id, title: a.title, meta: `${a.status === 'cancelled' ? 'Cancelled' : 'Done'} · ${STAMP.format(a.startsAt)}${a.outcome ? ` · ${a.outcome}` : ''}`, done: true })),
  ];
  return (
    <div className={s.grid2}>
      <section className={s.card}>
        <div className={s.cardHead}>
          <h2 className={s.h3}>Tasks</h2>
          <Link href={`${p.contacts}/${c.id}?tab=calendar`} className={s.btnDark}>+ New task</Link>
        </div>
        {tasks.length ? (
          <div className={s.list}>
            {tasks.map((t) => (
              <div key={t.key} className={s.task}>
                <span className={`${s.check} ${t.done ? s.checkOn : ''}`} aria-label={t.done ? 'Done' : 'To do'}>{t.done ? '✓' : ''}</span>
                <div style={{ minWidth: 0 }}>
                  <span className={`${s.itemTitle} ${t.done ? s.done : ''}`} style={{ display: 'block' }}>{t.title}</span>
                  <span className={`${s.small} ${s.muted}`}>{t.meta}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className={`${s.small} ${s.muted}`}>Nothing booked and no next action set.</p>
        )}
      </section>
      <section className={s.card}>
        <h2 className={s.h3}>Activity timeline (full audit trail)</h2>
        {page.items.length ? (
          <div className={s.list}>
            {page.items.map((t) => {
              const d = describe(t);
              return (
                <div key={`${t.type}:${t.id}`} className={s.rowBox}>
                  <span style={{ minWidth: 0 }}><strong>{d.title}</strong>{t.who ? <span className={s.muted}> · {t.who}</span> : null}</span>
                  <span className={`${s.tag} ${s.nowrap}`}>{agoWords(t.at, new Date())} ago</span>
                </div>
              );
            })}
            {page.nextBefore ? <Link href={`${p.contacts}/${c.id}?tab=timeline`} className={s.link}>Older on the contact’s timeline →</Link> : null}
          </div>
        ) : (
          <p className={`${s.small} ${s.muted}`}>Nothing recorded yet.</p>
        )}
      </section>
    </div>
  );
}

// ── 8. Notes & documents ──────────────────────────────────

async function NotesTab(ctx: Ctx) {
  const { c, leads, actor } = ctx;
  const db = getConsoleDb();
  const target = { on: 'contact' as const, contactId: c.id };
  const [notes, documents, properties] = await Promise.all([
    listContactNotes(db, actor, c.ref),
    listDocuments(db, actor, target),
    listContactProperties(db, actor, c.ref),
  ]);
  const summary = leads.find((l) => l.ai?.summary)?.ai?.summary ?? null;
  return (
    <>
      <section className={s.card}>
        <div className={s.cardHead}>
          <h2 className={s.h3}>Notes</h2>
          <span className={`${s.small} ${s.muted}`}>Agent, team &amp; AI notes</span>
        </div>
        {c.mayNote ? <NoteBox contactId={c.id} /> : null}
        {summary ? (
          <div className={s.know} style={{ padding: 12 }}>
            <div className={s.itemRow}>
              <span className={s.itemTitle}>AI summary</span>
              <span className={`${s.badge} ${s.blue} ${s.chipBlueBorder}`} style={{ background: 'var(--surface)' }}>AI generated</span>
            </div>
            <p className={s.itemText}>{summary}</p>
          </div>
        ) : null}
        {notes.map((n) => (
          <div key={n.id} className={s.item}>
            <div className={s.itemRow}>
              <span className={s.itemTitle}>{n.authorName ?? 'A former member'} · {SHORT.format(n.createdAt)}</span>
              <span className={`${s.badge} ${n.isPrivate ? s.amber : s.grey}`} style={{ background: n.isPrivate ? undefined : 'var(--surface)', border: '1px solid var(--border)' }}>{n.isPrivate ? 'Private' : 'Agent note'}</span>
            </div>
            <p className={s.itemText} style={{ whiteSpace: 'pre-wrap' }}>{n.body}</p>
          </div>
        ))}
        {!summary && notes.length === 0 ? <p className={`${s.small} ${s.muted}`}>No notes yet.</p> : null}
      </section>
      {/* The documents panel brings its own card and upload box; it needs the full width. */}
      <section aria-label="Documents" style={{ minWidth: 0 }}>
        <DocumentsPanel
          heading="Documents & access controls"
          target={target}
          documents={documents}
          mayUpload={c.mayNote}
          kinds={RECORD_KINDS}
          defaultKind="contract"
          allowPrivate
          properties={properties.map((pr) => ({ id: pr.propertyId, address: pr.address }))}
          storageReady={documentStorageConfigured()}
          emptyTitle="No documents you can see"
          emptyHint="Contracts, reports, forms and photos added here, and files they email the agency, are kept with this person."
          cannotUploadNote={c.mayNote ? undefined : 'You can view this lead but not add documents to it.'}
        />
      </section>
    </>
  );
}
