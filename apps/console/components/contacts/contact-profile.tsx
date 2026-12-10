import Link from 'next/link';
import { AdConsentControl } from './ad-consent';
import { LocalTime } from '@repo/ui';
import {
  ACTIVITY_LABELS,
  CALL_OUTCOME_LABELS,
  CONTACT_PROPERTY_RELATION_LABELS,
  CONTACT_ROLE_LABELS,
  CONTACT_SOURCE_LABELS,
  ENGAGEMENT_LABELS,
  formatContactAddress,
  REQUIREMENT_CHANNEL_LABELS,
  type BuyerRequirementView,
  type ContactAssignee,
  type ContactCounts,
  type ContactPropertyView,
  type ContactTab,
  type ContactView,
  type Engagement,
  type NoteView,
  type TimelineItem,
} from '@repo/core/contacts';
import { ContactAssign } from './contact-assign';
import { ContactTags } from './contact-tags';
import { ContactForm, type ContactFormValues } from './contact-form';
import {
  ArchiveButton,
  MergeButton,
  NextActionForm,
  NoteComposer,
  NoteControls,
  PropertyLinker,
  UnlinkButton,
} from './islands';
import { NewAddressLinker } from './new-address-linker';
import { NewRequirement, RequirementControls, type RequirementFormValues } from './requirement-form';
import styles from './contacts.module.css';

/**
 * Contact 360 (ADR 0018, CRM Phase 2): one person, in tabs. Server components
 * throughout; the islands in ./islands are the only client code.
 *
 * Every control is drawn from a `may…` flag can() set in packages/core, and
 * every list arrived already scoped there — an agent's Enquiries, Emails and
 * Timeline hold only what their inbox would show them. Nothing here compares
 * a role (#2).
 */

const WHEN = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });

const LEAD_WORD: Record<string, string> = {
  enquiry: 'Enquiry',
  inspection: 'Inspection request',
  appraisal: 'Appraisal request',
  offer: 'Private offer',
};

export function tabHref(basePath: string, id: string, tab: ContactTab, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  if (tab !== 'overview') p.set('tab', tab);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  const s = p.toString();
  return `${basePath}/${id}${s ? `?${s}` : ''}`;
}

/** Hot, warm or quiet (ADR 0083): fixed rules, the reason shown beside it on the overview. */
export function EngagementChip({ engagement }: { engagement: Engagement }) {
  const cls = engagement === 'hot' ? styles.chipHot : engagement === 'warm' ? styles.chipWarm : styles.chip;
  return <span className={cls}>{ENGAGEMENT_LABELS[engagement]}</span>;
}

// ── The frame: header and tabs ─────────────────────────────────────────────

export function ContactFrame({
  contact: c,
  basePath,
  tab,
  counts,
  askHref,
  engagement,
  children,
}: {
  contact: ContactView;
  basePath: string;
  tab: ContactTab;
  counts: ContactCounts;
  /** Hot, warm or quiet (ADR 0083), where the page has read it. */
  engagement?: Engagement | undefined;
  /**
   * Where "Ask the assistant" goes, with this contact as its selection: the
   * console's assistant home, which is a page of its own and so has to be told
   * which contact.
   */
  askHref?: string;
  children: React.ReactNode;
}) {
  const tabs: { key: ContactTab; label: string; count?: number }[] = [
    { key: 'overview', label: 'Overview' },
    // ADR 0083: the key stays `enquiries`, so old links land.
    { key: 'enquiries', label: 'Leads', count: counts.enquiries },
    { key: 'emails', label: 'Emails', count: counts.conversations },
    { key: 'sms', label: 'SMS', count: counts.sms },
    { key: 'calls', label: 'Calls', count: counts.calls },
    { key: 'messages', label: 'Messages' },
    { key: 'activity', label: 'Activity', count: counts.activity },
    { key: 'timeline', label: 'Timeline' },
    { key: 'requirements', label: 'Requirements', count: counts.requirements },
    { key: 'properties', label: 'Properties' },
    { key: 'notes', label: 'Notes', count: counts.notes },
    { key: 'documents', label: 'Documents' },
    { key: 'calendar', label: 'Calendar' },
    { key: 'reviews', label: 'Reviews' },
  ];

  return (
    <div className={styles.wrap}>
      <Link href={basePath} className={styles.back}>← All contacts</Link>
      <div className={styles.head}>
        <div className={styles.headText}>
          <h1 className={styles.title}>
            {c.name}
            {engagement && engagement !== 'none' ? <> <EngagementChip engagement={engagement} /></> : null}
          </h1>
          <p className={styles.sub}>
            {[c.email, c.phone].filter(Boolean).join(' · ') || 'No email or phone yet'}
            {' · '}
            {CONTACT_SOURCE_LABELS[c.source]}, added {WHEN.format(c.createdAt)}
          </p>
        </div>
        <div className={styles.headActions}>
          {askHref ? (
            <Link href={askHref} className={styles.btn}>
              Ask the assistant
            </Link>
          ) : null}
          {c.mayUpdate ? (
            <Link href={tabHref(basePath, c.id, 'overview', { edit: '1' })} className={styles.btnGhost}>Edit</Link>
          ) : null}
          {c.mayArchive ? <ArchiveButton contactId={c.id} archived={Boolean(c.archivedAt)} /> : null}
        </div>
      </div>

      {c.archivedAt ? (
        <p className={styles.archivedBanner} role="note">
          Archived {WHEN.format(c.archivedAt)} — hidden from the contact list. Nothing was deleted; new
          enquiries from them still arrive here.
        </p>
      ) : null}

      <nav className={styles.tabs} aria-label="Contact sections">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={tabHref(basePath, c.id, t.key)}
            className={`${styles.tab} ${tab === t.key ? styles.tabOn : ''}`}
            aria-current={tab === t.key ? 'page' : undefined}
          >
            {t.label}
            {t.count ? <span className={styles.tabCount}>{t.count}</span> : null}
          </Link>
        ))}
      </nav>

      {children}
    </div>
  );
}

// ── Overview ───────────────────────────────────────────────────────────────

export function OverviewTab({
  contact: c,
  basePath,
  editing,
  assignees,
  counts,
  recent,
  requirements,
}: {
  contact: ContactView;
  basePath: string;
  editing: boolean;
  assignees: ContactAssignee[];
  counts: ContactCounts;
  recent: TimelineItem[];
  /** Their briefs; the active ones are summed up beside the roles. */
  requirements: BuyerRequirementView[];
}) {
  const lookingFor = requirements.filter((r) => r.status === 'active');
  if (editing && c.mayUpdate) {
    const initial: ContactFormValues = {
      name: c.name,
      email: c.email ?? '',
      phone: c.phone ?? '',
      addressLine: c.address.line ?? '',
      addressSuburb: c.address.suburb ?? '',
      addressState: c.address.state ?? '',
      addressPostcode: c.address.postcode ?? '',
      addressLatitude: c.address.latitude,
      addressLongitude: c.address.longitude,
      roles: c.roles,
      nextAction: c.nextAction ?? '',
      nextActionAt: '',
      marketingConsent: Boolean(c.marketingConsent),
      marketingConsentNote: c.marketingConsent?.note ?? '',
    };
    return (
      <div className={styles.card}>
        <ContactForm
          mode="edit"
          contactId={c.id}
          initial={initial}
          basePath={basePath}
          nextActionAtIso={c.nextActionAt ? c.nextActionAt.toISOString() : null}
        />
      </div>
    );
  }

  return (
    <div className={styles.grid2}>
      <div className={styles.card}>
        <div className={styles.profile}>
          <dl className={styles.facts}>
            <dt>Email</dt>
            <dd>{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : <span className={styles.chipMissing}>Email missing</span>}</dd>
            <dt>Phone</dt>
            <dd>{c.phone ? <a href={`tel:${c.phone}`}>{c.phone}</a> : <span className={styles.chipMissing}>Phone missing</span>}</dd>
            <dt>Address</dt>
            <dd>
              {formatContactAddress({ addressLine: c.address.line, addressSuburb: c.address.suburb, addressState: c.address.state, addressPostcode: c.address.postcode }) ?? (
                <span className={styles.chipMissing}>Address missing</span>
              )}
            </dd>
            <dt>Roles</dt>
            <dd>
              {c.roles.length ? (
                <span className={styles.chips}>
                  {c.roles.map((r) => (
                    <span
                      key={r}
                      className={c.inferredRoles.includes(r) ? styles.chipInferred : styles.chip}
                      title={c.inferredRoles.includes(r) ? 'Read off what they did (e.g. an enquiry), not chosen by anyone' : undefined}
                    >
                      {CONTACT_ROLE_LABELS[r]}
                      {c.inferredRoles.includes(r) ? ' (inferred)' : ''}
                    </span>
                  ))}
                </span>
              ) : (
                <span className={styles.muted}>None yet</span>
              )}
            </dd>
            <dt>Tags</dt>
            <dd>
              <ContactTags contactId={c.id} tags={c.tags} mayEdit={c.mayUpdate} />
            </dd>
            <dt>Looking for</dt>
            <dd>
              {lookingFor.length ? (
                <span style={{ display: 'grid', gap: '0.2rem' }}>
                  {lookingFor.map((r) => (
                    <span key={r.id}>{r.summary}</span>
                  ))}
                </span>
              ) : (
                <span className={styles.muted}>Nothing recorded</span>
              )}
              {lookingFor.length || c.mayUpdate ? (
                <>
                  {' '}
                  <Link href={tabHref(basePath, c.id, 'requirements')} className={styles.back}>
                    {lookingFor.length ? 'Requirements →' : 'Add requirements →'}
                  </Link>
                </>
              ) : null}
            </dd>
            <dt>Assigned to</dt>
            <dd>
              {c.mayAssign ? (
                <ContactAssign contactId={c.id} assignedTo={c.assignedTo} assignees={assignees} />
              ) : (
                c.assigneeName ?? <span className={styles.muted}>Unassigned</span>
              )}
            </dd>
            <dt>Marketing email</dt>
            <dd>
              {c.emailOptOutAt ? (
                <>Opted out {WHEN.format(c.emailOptOutAt)}</>
              ) : c.marketingConsent ? (
                <>
                  Agreed {WHEN.format(c.marketingConsent.at)}
                  {c.marketingConsent.byName ? ` (recorded by ${c.marketingConsent.byName})` : ''}
                  {c.marketingConsent.note ? <span className={styles.muted}> — {c.marketingConsent.note}</span> : null}
                </>
              ) : (
                <span className={styles.muted}>No consent recorded — do not send marketing</span>
              )}
            </dd>
            {/* ADR 0116: matched, hashed, with the agency's own ad accounts (Settings → Ad audiences). */}
            <dt>Ad audiences</dt>
            <dd>
              {c.adAudienceConsent ? (
                <>
                  Agreed {WHEN.format(c.adAudienceConsent.at)}
                  {c.adAudienceConsent.note ? <span className={styles.muted}> — {c.adAudienceConsent.note}</span> : null}
                </>
              ) : (
                <span className={styles.muted}>Not agreed — never sent to an ad platform</span>
              )}
              {c.emailOptOutAt ? null : <AdConsentControl contactId={c.id} consented={Boolean(c.adAudienceConsent)} mayEdit={c.mayUpdate} />}
            </dd>
          </dl>
          {!c.mayUpdate ? (
            <p className={styles.note}>
              {c.mayNote
                ? 'You can see this contact because of a lead or listing of yours. You can add notes; only their assigned agent or an admin can edit them.'
                : 'You can view this contact but not change it.'}
            </p>
          ) : null}
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Next action</h2>
          {c.mayUpdate ? (
            <NextActionForm
              contactId={c.id}
              nextAction={c.nextAction ?? ''}
              nextActionAtIso={c.nextActionAt ? c.nextActionAt.toISOString() : null}
            />
          ) : c.nextAction ? (
            <p className={styles.note} style={{ color: 'var(--text-primary)' }}>
              {c.nextAction}
              {c.nextActionAt ? <span className={styles.muted}> · due <LocalTime iso={c.nextActionAt.toISOString()} /></span> : null}
            </p>
          ) : (
            <p className={styles.note}>None set.</p>
          )}
        </div>

        {c.possibleDuplicates.length ? (
          <div className={styles.section}>
            <h2 className={styles.sectionTitle}>Possible duplicates (same phone)</h2>
            <p className={styles.note}>
              Never merged automatically — a shared phone can be two people. Merging moves their enquiries,
              emails, notes and history onto this contact and hides theirs.
            </p>
            <ul className={styles.plainList}>
              {c.possibleDuplicates.map((d) => (
                <li key={d.id} className={styles.plainItem}>
                  <span>
                    <Link href={`${basePath}/${d.id}`}>{d.name}</Link>
                    <span className={styles.muted}> · {[d.email, d.phone].filter(Boolean).join(' · ')}</span>
                  </span>
                  {c.mayMerge ? <MergeButton survivorId={c.id} duplicateId={d.id} duplicateName={d.name} /> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <div style={{ display: 'grid', gap: '1rem' }}>
        <div className={styles.stats}>
          <Link href={tabHref(basePath, c.id, 'enquiries')} className={styles.stat}>
            <span className={styles.statNum}>{counts.enquiries}</span>
            <span className={styles.statLabel}>Enquiries</span>
          </Link>
          <Link href={tabHref(basePath, c.id, 'emails')} className={styles.stat}>
            <span className={styles.statNum}>{counts.conversations}</span>
            <span className={styles.statLabel}>Conversations</span>
          </Link>
          <Link href={tabHref(basePath, c.id, 'notes')} className={styles.stat}>
            <span className={styles.statNum}>{counts.notes}</span>
            <span className={styles.statLabel}>Notes</span>
          </Link>
          <Link href={tabHref(basePath, c.id, 'properties')} className={styles.stat}>
            <span className={styles.statNum}>{counts.properties}</span>
            <span className={styles.statLabel}>Linked properties</span>
          </Link>
        </div>
        <div className={styles.card}>
          <div className={styles.section} style={{ borderTop: 0 }}>
            <h2 className={styles.sectionTitle}>Recent activity</h2>
            <TimelineList items={recent} basePath={basePath} contactId={c.id} />
            <Link href={tabHref(basePath, c.id, 'timeline')} className={styles.back}>Full timeline →</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Timeline ───────────────────────────────────────────────────────────────

const ICON: Record<TimelineItem['type'], string> = { lead: '✉︎', email: '↔', note: '✎', activity: '•', sms: '✆', call: '☎', site: '◎' };

const SITE_WORD: Record<Extract<TimelineItem, { type: 'site' }>['kind'], string> = { view: 'Viewed', search: 'Searched', saved: 'Saved' };

const DETAIL_WORDS: Record<string, string> = { name: 'Name', phone: 'Phone', address: 'Address', nextAction: 'Next action' };
const detailWord = (f: unknown) => (typeof f === 'string' ? (DETAIL_WORDS[f] ?? f) : '');

/** A hand-logged call in words (ADR 0083). */
function callLogWords(p: Record<string, unknown>): string {
  const direction = p.direction === 'in' ? 'Incoming' : 'Outgoing';
  const outcome = CALL_OUTCOME_LABELS[p.outcome === 'no_answer' || p.outcome === 'voicemail' ? p.outcome : 'answered'].toLowerCase();
  const minutes = typeof p.minutes === 'number' ? `, ${p.minutes} min` : '';
  return `${direction}, ${outcome}${minutes}${typeof p.note === 'string' && p.note ? `: ${p.note}` : ''}`;
}

function activityText(item: Extract<TimelineItem, { type: 'activity' }>): string | null {
  const p = item.payload;
  switch (item.kind) {
    case 'role_added':
    case 'role_removed':
      return typeof p.role === 'string' && p.role in CONTACT_ROLE_LABELS
        ? CONTACT_ROLE_LABELS[p.role as keyof typeof CONTACT_ROLE_LABELS]
        : null;
    case 'tag_added':
    case 'tag_removed':
      return typeof p.tag === 'string' ? p.tag : null;
    case 'contact_updated':
      return Array.isArray(p.fields) ? `Changed: ${p.fields.join(', ')}` : null;
    // ADR 0079: the same person added again.
    case 'details_added':
      return Array.isArray(p.fields) ? `${p.fields.map(detailWord).join(', ')}${p.via === 'import' ? ' — from an import' : ''}` : null;
    case 'call_logged':
      return callLogWords(p);
    case 'details_offered':
      return Array.isArray(p.offered)
        ? `${(p.offered as { field?: unknown; value?: unknown }[])
            .filter((o) => typeof o.field === 'string' && typeof o.value === 'string')
            .map((o) => `${detailWord(o.field as string)}: ${o.value as string}`)
            .join(' · ')} — kept what was already on the profile${p.via === 'import' ? ' (from an import)' : ''}`
        : null;
    // ADR 0084: the old value stays readable here.
    case 'details_replaced':
      return Array.isArray(p.replaced)
        ? `${(p.replaced as { field?: unknown; from?: unknown; to?: unknown }[])
            .filter((r) => typeof r.field === 'string' && typeof r.from === 'string' && typeof r.to === 'string')
            .map((r) => `${detailWord(r.field as string)}: ${r.from as string} → ${r.to as string}`)
            .join(' · ')}${p.via === 'import' ? ' — from an import' : ''}`
        : null;
    case 'property_linked':
      return [
        typeof p.address === 'string' ? p.address : null,
        typeof p.relation === 'string' && p.relation in CONTACT_PROPERTY_RELATION_LABELS
          ? `as ${CONTACT_PROPERTY_RELATION_LABELS[p.relation as keyof typeof CONTACT_PROPERTY_RELATION_LABELS]}`
          : null,
      ]
        .filter(Boolean)
        .join(' ');
    case 'contact_merged':
      return typeof p.name === 'string' ? `Merged ${p.name}${typeof p.email === 'string' ? ` (${p.email})` : ''}` : null;
    case 'consent_recorded':
    case 'consent_withdrawn':
    case 'ad_consent_recorded':
    case 'ad_consent_withdrawn':
      return typeof p.note === 'string' ? p.note : null;
    case 'requirement_added':
    case 'requirement_updated':
    case 'requirement_removed':
      return typeof p.summary === 'string'
        ? `${p.summary}${p.status === 'paused' ? ' — paused' : p.status === 'active' ? ' — resumed' : ''}`
        : null;
    default:
      return null;
  }
}

export function TimelineList({
  items,
  basePath,
  contactId,
}: {
  items: TimelineItem[];
  basePath: string;
  contactId: string;
}) {
  if (!items.length) return <p className={styles.note}>Nothing yet.</p>;
  return (
    <ol className={styles.timeline}>
      {items.map((item) => (
        <li key={`${item.type}-${item.id}`} className={styles.event}>
          <span className={styles.eventIcon} aria-hidden>{ICON[item.type]}</span>
          <div>
            {item.type === 'lead' ? (
              <>
                <div className={styles.eventTitle}>
                  {LEAD_WORD[item.kind] ?? 'Enquiry'} about {item.address}
                </div>
                {item.message ? <div className={styles.eventBody}>{item.message}</div> : null}
                {item.threadId ? (
                  <Link href={tabHref(basePath, contactId, 'emails', { thread: item.threadId })} className={styles.back}>
                    Open conversation
                  </Link>
                ) : null}
              </>
            ) : item.type === 'email' ? (
              <>
                <div className={styles.eventTitle}>
                  {item.direction === 'in' ? 'Email from them' : `Email sent${item.who ? ` by ${item.who}` : ''}`}
                  {item.failed ? ' — not delivered' : ''}: {item.subject}
                </div>
                {item.preview ? <div className={styles.eventBody}>{item.preview}</div> : null}
                <Link href={tabHref(basePath, contactId, 'emails', { thread: item.threadId })} className={styles.back}>
                  Open conversation
                </Link>
              </>
            ) : item.type === 'sms' ? (
              <>
                <div className={styles.eventTitle}>
                  {item.direction === 'in' ? 'Text from them' : item.automatic ? 'Automatic text sent' : `Text sent${item.who ? ` by ${item.who}` : ''}`}
                  {item.failed ? ' — not delivered' : ''}
                </div>
                <div className={styles.eventBody}>{item.body}</div>
                <Link href={tabHref(basePath, contactId, 'sms')} className={styles.back}>Open SMS</Link>
              </>
            ) : item.type === 'call' ? (
              <>
                <div className={styles.eventTitle}>Missed call{item.outcome === 'texted' ? ' — texted automatically' : ''}</div>
                {item.aiSummary ? (
                  <div className={styles.eventBody}>
                    <span className={styles.chipAi}>Written by AI</span> {item.aiSummary}
                  </div>
                ) : null}
                <Link href={tabHref(basePath, contactId, 'calls')} className={styles.back}>Open calls</Link>
              </>
            ) : item.type === 'site' ? (
              <div className={styles.eventTitle}>{SITE_WORD[item.kind]} {item.what}</div>
            ) : item.type === 'note' ? (
              <>
                <div className={styles.eventTitle}>
                  Note{item.who ? ` by ${item.who}` : ''}
                  {item.isPrivate ? <> <span className={styles.chipInferred}>Private</span></> : null}
                </div>
                <div className={styles.eventBody}>{item.body}</div>
              </>
            ) : (
              <>
                <div className={styles.eventTitle}>
                  {ACTIVITY_LABELS[item.kind]}
                  {item.who ? <span className={styles.muted}> · {item.who}</span> : null}
                  {item.payload.via === 'assistant' ? <span className={styles.muted}> · via the assistant</span> : null}
                </div>
                {activityText(item) ? <div className={styles.eventBody}>{activityText(item)}</div> : null}
              </>
            )}
          </div>
          <span className={styles.eventMeta}>
            <LocalTime iso={item.at.toISOString()} style="short" />
          </span>
        </li>
      ))}
    </ol>
  );
}

// ── Properties ─────────────────────────────────────────────────────────────

export function PropertiesTab({
  contact: c,
  properties,
  webUrl,
  propertyBase,
}: {
  contact: ContactView;
  properties: ContactPropertyView[];
  webUrl: string;
  /** The console's property page (ADR 0065): everything the agency has on the address. */
  propertyBase: string;
}) {
  return (
    <div className={styles.card}>
      <div className={styles.section} style={{ borderTop: 0 }}>
        {properties.length === 0 ? (
          <p className={styles.note}>No properties yet. Addresses they enquire about appear here automatically.</p>
        ) : (
          <ul className={styles.plainList}>
            {properties.map((p) => (
              <li key={p.propertyId} className={styles.plainItem}>
                <span style={{ display: 'grid', gap: '0.25rem' }}>
                  {/* The console's property page (ADR 0065); it says "not found" for an address this person is not tied to. */}
                  <Link href={`${propertyBase}/${p.propertyId}`} className={styles.name}>
                    {p.address}
                  </Link>
                  <span className={styles.chips}>
                    {p.links.map((l) => (
                      <span key={l.id} className={styles.chip} title={l.note ?? undefined}>
                        {CONTACT_PROPERTY_RELATION_LABELS[l.relation]}
                        {c.mayUpdate ? <> <UnlinkButton contactId={c.id} linkId={l.id} /></> : null}
                      </span>
                    ))}
                    {p.leadKinds.map((k) => (
                      <span key={k} className={styles.chipInferred} title="From their enquiry — not linked by hand">
                        {LEAD_WORD[k] ?? k}
                      </span>
                    ))}
                  </span>
                </span>
                {/* The public property page: the address's history, or on to the live ad (ADR 0013). */}
                {p.listingId ? (
                  <a href={`${webUrl}/listing/${p.listingId}`} target="_blank" rel="noopener" className={styles.back}>
                    The ad they asked about ↗
                  </a>
                ) : (
                  <a href={`${webUrl}/property/${p.propertyId}`} target="_blank" rel="noopener" className={styles.back}>
                    Public page ↗
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {c.mayUpdate ? (
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Link a property</h2>
          <PropertyLinker contactId={c.id} />
          <NewAddressLinker contactId={c.id} />
        </div>
      ) : null}
    </div>
  );
}

// ── Requirements (ADR 0055) ────────────────────────────────────────────────

/** A saved brief back into the form's text boxes. */
function formValues(r: BuyerRequirementView): RequirementFormValues {
  return {
    channel: r.channel,
    priceMin: r.priceMin === null ? '' : String(r.priceMin),
    priceMax: r.priceMax === null ? '' : String(r.priceMax),
    minBedrooms: r.minBedrooms === null ? '' : String(r.minBedrooms),
    minBathrooms: r.minBathrooms === null ? '' : String(r.minBathrooms),
    suburbs: r.suburbs.join(', '),
    propertyTypes: r.propertyTypes,
    note: r.note ?? '',
  };
}

export function RequirementsTab({ contact: c, requirements }: { contact: ContactView; requirements: BuyerRequirementView[] }) {
  return (
    <div className={styles.card}>
      <div className={styles.section} style={{ borderTop: 0 }}>
        {requirements.length === 0 ? (
          <p className={styles.note}>
            {c.mayUpdate
              ? 'Nothing recorded yet. Note what they are looking for — budget, bedrooms, suburbs, type — and new listings can be matched against it.'
              : 'Nothing recorded yet. Only their assigned agent or an admin can add requirements.'}
          </p>
        ) : (
          <ul className={styles.plainList}>
            {requirements.map((r) => (
              <li key={r.id} className={styles.plainItem} style={{ alignItems: 'flex-start' }}>
                <span style={{ display: 'grid', gap: '0.35rem', flex: 1 }}>
                  <span className={styles.chips}>
                    <span className={styles.chip}>{REQUIREMENT_CHANNEL_LABELS[r.channel]}</span>
                    {r.status === 'paused' ? (
                      <span className={styles.chipInferred} title="Kept, but not matched against new listings">Paused</span>
                    ) : null}
                  </span>
                  <span className={styles.name}>{r.summary}</span>
                  {r.note ? <span className={styles.muted}>{r.note}</span> : null}
                  <span className={styles.muted} style={{ fontSize: '0.75rem' }}>
                    Updated <LocalTime iso={r.updatedAt.toISOString()} style="short" />
                  </span>
                  {c.mayUpdate ? (
                    <RequirementControls contactId={c.id} requirementId={r.id} status={r.status} values={formValues(r)} />
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {c.mayUpdate ? (
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>{requirements.length ? 'Add requirements' : 'What are they looking for?'}</h2>
          {/* Keyed on the count, so the form starts fresh after each one is added. */}
          <NewRequirement key={requirements.length} contactId={c.id} startOpen={requirements.length === 0} />
        </div>
      ) : null}
    </div>
  );
}

// ── Notes ──────────────────────────────────────────────────────────────────

export function NotesTab({ contact: c, notes }: { contact: ContactView; notes: NoteView[] }) {
  return (
    <div className={styles.card}>
      {c.mayNote ? (
        <div className={styles.section} style={{ borderTop: 0 }}>
          <NoteComposer contactId={c.id} />
        </div>
      ) : null}
      <div className={styles.section} style={c.mayNote ? undefined : { borderTop: 0 }}>
        {notes.length === 0 ? (
          <p className={styles.note}>No notes yet.</p>
        ) : (
          <ol className={styles.timeline}>
            {notes.map((n) => (
              <li key={n.id} className={styles.event}>
                <span className={styles.eventIcon} aria-hidden>✎</span>
                <div>
                  <div className={styles.eventTitle}>
                    {n.authorName ?? 'Someone'}
                    {n.editedAt ? <span className={styles.muted}> · edited</span> : null}
                    {n.isPrivate ? <> <span className={styles.chipInferred} title="Only admins and the author see this">Private</span></> : null}
                  </div>
                  {n.mayManage ? (
                    <>
                      <div className={styles.eventBody}>{n.body}</div>
                      <NoteControls noteId={n.id} body={n.body} isPrivate={n.isPrivate} />
                    </>
                  ) : (
                    <div className={styles.eventBody}>{n.body}</div>
                  )}
                </div>
                <span className={styles.eventMeta}>
                  <LocalTime iso={n.createdAt.toISOString()} style="short" />
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

// ── Not connected yet ──────────────────────────────────────────────────────

export function NotConnected({ which }: { which: 'google-calendar' | 'zoom' | 'reviews' }) {
  const copy = {
    'google-calendar': {
      name: 'Google Calendar',
      what: 'Appointments booked here will also appear in your Google Calendar once it is connected. Until then they live only in this calendar.',
    },
    zoom: {
      name: 'Zoom',
      what: 'Once Zoom is connected, a Zoom appointment creates its meeting link by itself. Until then, paste a link into the appointment.',
    },
    reviews: {
      name: 'Google Business Profile',
      what: "Reviews this person left for the agency will show here once the agency's Google Business Profile is connected and a review is matched to them. A review is only attached to a person when the match is confirmed.",
    },
  }[which];
  return (
    <div className={styles.card}>
      <div className={styles.connect}>
        <div className={styles.connectHead}>
          <strong>{copy.name}</strong>
          <span className={styles.statusOff}>Not connected</span>
        </div>
        <p className={styles.note}>{copy.what}</p>
        <p className={styles.note}>Connecting integrations arrives with Settings → Connectors (a later phase).</p>
      </div>
    </div>
  );
}
