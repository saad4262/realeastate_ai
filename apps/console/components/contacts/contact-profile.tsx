import Link from 'next/link';
import { LocalTime } from '@repo/ui';
import {
  ACTIVITY_LABELS,
  CALL_OUTCOME_LABELS,
  CONTACT_PROPERTY_RELATION_LABELS,
  CONTACT_ROLE_LABELS,
  REQUIREMENT_CHANNEL_LABELS,
  type BuyerRequirementView,
  type ContactPropertyView,
  type ContactTab,
  type ContactView,
  type NoteView,
  type TimelineItem,
} from '@repo/core/contacts';
import {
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
