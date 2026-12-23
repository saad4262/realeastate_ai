import { listContactSocialMessages } from '@repo/core/social';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import {
  contactCounts,
  ContactError,
  contactLeadSummary,
  contactSignalFacts,
  getContact,
  listBuyerRequirements,
  listContactAssignees,
  listContactCalls,
  listContactNotes,
  listContactProperties,
  listContactSiteHistory,
  listContactTexts,
  listContactTimeline,
  listMatchingListings,
  parseContactTab,
  profileSignals,
  type ContactAssignee,
} from '@repo/core/contacts';
import { getMyPhone } from '@repo/core/phone';
import { keysOrNull } from '@/components/phone/phone-setup-screen';
import { listAgencyLeads, listLeadAssignees, type LeadAssignee } from '@repo/core/leads';
import { getMailThread, listMailThreads, mailConfigFromEnv, MailError } from '@repo/core/mail';
import { appointmentListQuerySchema, listAppointments } from '@repo/core/appointments';
import { requireIntegrations } from '@repo/core/integrations';
import { documentStorageConfigured, listDocuments, RECORD_KINDS } from '@repo/core/documents';
import { DocumentsPanel } from '@/components/documents/documents-panel';
import { ConnectFirst } from '@/components/integrations/integration-ui';
import { can } from '@repo/core/permissions';
import { Agenda } from '@/components/appointments/agenda';
import { toItem } from '@/components/appointments/item';
import { SchedulePanel } from '@/components/appointments/schedule-panel';
import { LeadTable } from '@/components/lead-table';
import { ThreadList, ThreadReader } from '@/components/inbox/inbox-view';
import { MailSync } from '@/components/inbox/islands';
import inboxStyles from '@/components/inbox/inbox.module.css';
import { getConsoleDb } from '../../lib/db';
import { loadListingActor } from '../../lib/load-actor';
import { requireConsoleAccess } from '../../lib/require-console-access';
import { CallsTab, MessagesTab, SiteHistoryTab, SmsTab } from './contact-history';
import { ContactForm, type ContactFormValues } from './contact-form';
import { NotesTab, PropertiesTab, RequirementsTab, TimelineList, tabHref } from './contact-profile';
import {
  COMMS_FEED,
  CommunicationsBody,
  DetailsBody,
  DocumentsBody,
  EMBED,
  LeadTiles,
  OverviewBody,
  parseTimelineKind,
  PropertiesBody,
  RelationshipsBody,
  Sec,
  TasksBody,
  TIMELINE_KINDS,
  TimelineBody,
  Workspace,
  workspaceOf,
} from './crm-workspace';
import styles from './contacts.module.css';
import s from './crm.module.css';

/**
 * The contact profile page body, shared by `/customers/[id]` and `/my-contacts/[id]` — one app, so shared as a
 * component rather than copied, like InboxPage. Drawn as the CRM workspace (Stitch "CRM and Contacts"): eight tabs,
 * each a URL, the design's popup made a page of its own.
 *
 * Only the open tab's data is read: the contact, then its counts and signal facts (two statements, together), then the
 * tab's own lists, together. Every read is scoped in packages/core by can() and the inbox's own filters, so an agent's
 * tabs hold exactly what their leads and inbox would show them.
 */
export async function ContactPage({
  surface,
  params,
  searchParams,
}: {
  surface: 'agency' | 'agent';
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireConsoleAccess(surface);
  const { id } = await params;
  const sp = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const tab = parseContactTab(sp.tab);
  const ws = workspaceOf(tab);
  const basePath = surface === 'agency' ? '/customers' : '/my-contacts';
  const inboxPath = surface === 'agency' ? '/inbox' : '/my-inbox';
  const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? 'http://web.lvh.me:3000';
  const db = getConsoleDb();

  // With listing links: an agent may work a lead from their own listing, and
  // the Enquiries and Emails tabs draw their controls from can() on that.
  const actor = (await loadListingActor(session.actor.userId)) ?? session.actor;

  let view: Awaited<ReturnType<typeof getContact>>;
  try {
    view = await getContact(db, actor, id);
  } catch (err) {
    return (
      <p role="alert" style={{ padding: '1rem', color: 'var(--rose)' }}>
        {err instanceof ContactError ? err.message : 'Failed to load the contact'}
      </p>
    );
  }
  if ('mergedInto' in view) redirect(`${basePath}/${view.mergedInto}`);
  const c = view;

  // Every tab's header and rail say hot, warm or quiet and what is waiting (ADR 0083), so the facts come with the counts.
  const [counts, facts] = await Promise.all([
    contactCounts(db, actor, c.ref),
    contactSignalFacts(db, actor, c.ref, { nextAction: c.nextAction, nextActionAt: c.nextActionAt }),
  ]);
  const signals = profileSignals(facts, new Date());
  const composeHref = c.mayEmail ? `${inboxPath}/new?contact=${c.id}` : null;
  const editing = ws === 'overview' && first(sp.edit) === '1' && c.mayUpdate;
  let body: React.ReactNode = null;

  switch (ws) {
    case 'overview': {
      if (editing) {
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
        body = (
          <Sec title="Edit contact">
            <ContactForm mode="edit" contactId={c.id} initial={initial} basePath={basePath} nextActionAtIso={c.nextActionAt ? c.nextActionAt.toISOString() : null} />
          </Sec>
        );
        break;
      }
      const [recent, assignees, leadSummary, leads, properties, upcoming] = await Promise.all([
        listContactTimeline(db, actor, c.ref, { limit: 3, types: COMMS_FEED }),
        c.mayAssign ? listContactAssignees(db, actor) : Promise.resolve<ContactAssignee[]>([]),
        contactLeadSummary(db, actor, c.ref),
        listAgencyLeads(db, actor, { contactId: c.id, limit: 4 }),
        listContactProperties(db, actor, c.ref),
        listAppointments(db, actor, { contact: c.ref, when: 'upcoming' }),
      ]);
      body = (
        <OverviewBody
          contact={c}
          basePath={basePath}
          counts={counts}
          signals={signals}
          facts={facts}
          openLeads={leadSummary.total - leadSummary.closed}
          leads={leads.rows}
          properties={properties}
          recent={recent.items}
          upcoming={upcoming.rows}
          assignees={assignees}
          composeHref={composeHref}
        />
      );
      break;
    }
    case 'details': {
      const notes = await listContactNotes(db, actor, c.ref);
      body = <DetailsBody contact={c} basePath={basePath} notes={<NotesTab contact={c} notes={notes} />} />;
      break;
    }
    case 'relationships': {
      const [leads, leadAssignees, leadSummary, assignees] = await Promise.all([
        listAgencyLeads(db, actor, { contactId: c.id, limit: 100 }),
        listLeadAssignees(db, actor),
        contactLeadSummary(db, actor, c.ref),
        c.mayAssign ? listContactAssignees(db, actor) : Promise.resolve<ContactAssignee[]>([]),
      ]);
      body = (
        <RelationshipsBody
          contact={c}
          basePath={basePath}
          assignees={assignees}
          leads={
            <>
              <LeadTiles summary={leadSummary} />
              <LeadTable
                compact
                basePath={surface === 'agency' ? '/leads' : '/my-leads'}
                inboxPath={inboxPath}
                webUrl={webUrl}
                rows={leads.rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))}
                counts={leads.counts}
                maySeeOffers={leads.maySeeOffers}
                assignees={leadAssignees}
              />
            </>
          }
        />
      );
      break;
    }
    case 'properties': {
      const [properties, requirements, matching, history] = await Promise.all([
        listContactProperties(db, actor, c.ref),
        listBuyerRequirements(db, actor, c.ref),
        listMatchingListings(db, c.ref),
        listContactSiteHistory(db, actor, c.ref, { page: Number(first(sp.page)) || 1 }),
      ]);
      body = (
        <PropertiesBody
          contact={c}
          basePath={basePath}
          properties={properties}
          matching={matching}
          matchingTotal={facts.matchingListings}
          webUrl={webUrl}
          list={<PropertiesTab contact={c} properties={properties} webUrl={webUrl} propertyBase={surface === 'agency' ? '/properties' : '/my-properties'} />}
          requirements={<RequirementsTab contact={c} requirements={requirements} />}
          activity={<SiteHistoryTab history={history} basePath={basePath} contactId={c.id} who={surface === 'agency' ? 'agency' : 'agent'} webUrl={webUrl} />}
        />
      );
      break;
    }
    case 'communications': {
      let feed: React.ReactNode;
      if (tab === 'emails') {
        const threadId = first(sp.thread)?.trim() || null;
        const [list, opened, assignees] = await Promise.all([
          listMailThreads(db, actor, { contactId: c.id, limit: 50 }),
          threadId
            ? getMailThread(db, actor, threadId).then(
                (v) => ({ ok: true as const, view: v }),
                (err: unknown) => ({ ok: false as const, error: err instanceof MailError ? err.message : 'Could not open that conversation' }),
              )
            : Promise.resolve(null),
          listLeadAssignees(db, actor).catch((): LeadAssignee[] => []),
        ]);
        const back = tabHref(basePath, c.id, 'emails');
        // A thread of somebody else's, opened by id here, is refused like any other.
        const belongs = opened?.ok && list.rows.some((r) => r.id === opened.view.id);
        feed = (
          <section className={inboxStyles.card} aria-label="Conversations">
            <MailSync />
            {opened === null && composeHref ? (
              <div className={inboxStyles.toolbar} style={{ justifyContent: 'flex-end' }}>
                <Link href={composeHref} className={inboxStyles.newButton}>
                  New email to {c.name}
                </Link>
              </div>
            ) : null}
            {opened === null ? (
              <ThreadList
                rows={list.rows}
                threadHref={(t) => tabHref(basePath, c.id, 'emails', { thread: t })}
                emptyTitle="No conversations you can see"
                emptyHint="Every enquiry from this person starts a conversation; email they send the agency lands here too."
              />
            ) : opened.ok && belongs ? (
              <ThreadReader
                view={opened.view}
                unread={list.rows.find((r) => r.id === opened.view.id)?.unread ?? true}
                backHref={back}
                backLabel={`← ${c.name}'s conversations`}
                assignees={assignees}
                inboundOn={mailConfigFromEnv() !== null}
                webUrl={webUrl}
              />
            ) : (
              <p className={inboxStyles.alert} role="alert">
                {opened.ok ? 'That conversation was not found' : opened.error}
              </p>
            )}
          </section>
        );
      } else if (tab === 'sms') {
        const [texts, me] = await Promise.all([listContactTexts(db, actor, c.ref), getMyPhone(db, actor, { keys: keysOrNull() }).catch(() => null)]);
        feed = <SmsTab contact={c} texts={texts} canTextFromMyNumber={Boolean(me?.number)} textsHref={`${inboxPath}/texts`} />;
      } else if (tab === 'calls') {
        const calls = await listContactCalls(db, actor, c.ref);
        feed = <CallsTab contact={c} calls={calls} missedCallsHref={surface === 'agency' ? '/missed-calls' : '/my-missed-calls'} />;
      } else if (tab === 'messages') {
        // ADR 0115: what they wrote to the agency's own Pages, once someone tied the sender to this contact.
        feed = <MessagesTab contact={c} messages={await listContactSocialMessages(db, c.ref)} />;
      } else {
        const page = await listContactTimeline(db, actor, c.ref, { before: first(sp.before), types: COMMS_FEED });
        feed = (
          <>
            <div className={EMBED}>
              <TimelineList items={page.items} basePath={basePath} contactId={c.id} />
            </div>
            {page.nextBefore ? (
              <Link href={tabHref(basePath, c.id, 'communications', { before: page.nextBefore })} className={s.btnXs} style={{ justifySelf: 'start' }}>
                Older →
              </Link>
            ) : null}
          </>
        );
      }
      body = (
        <CommunicationsBody contact={c} basePath={basePath} tab={tab} counts={counts} facts={facts}>
          {feed}
        </CommunicationsBody>
      );
      break;
    }
    case 'timeline': {
      const kind = parseTimelineKind(first(sp.kind));
      const types = TIMELINE_KINDS[kind].types;
      const page = await listContactTimeline(db, actor, c.ref, { before: first(sp.before), ...(types ? { types } : {}) });
      body = <TimelineBody contact={c} basePath={basePath} kind={kind} items={page.items} nextBefore={page.nextBefore} />;
      break;
    }
    case 'tasks': {
      const { when } = appointmentListQuerySchema.parse({ when: first(sp.when) });
      const mayBook = can(actor, 'appointment:create', { type: 'appointment', agencyId: c.ref.agencyId });
      const mayAssign = can(actor, 'appointment:assign', { type: 'appointment', agencyId: c.ref.agencyId });
      const [upcoming, past, properties, assignees, integrations] = await Promise.all([
        listAppointments(db, actor, { contact: c.ref, when: 'upcoming' }),
        listAppointments(db, actor, { contact: c.ref, when: 'past' }),
        mayBook ? listContactProperties(db, actor, c.ref) : Promise.resolve([]),
        mayAssign ? listContactAssignees(db, actor) : Promise.resolve<ContactAssignee[]>([]),
        requireIntegrations(db, actor, ['google_calendar', 'zoom']),
      ]);
      const [calendarReq, zoomReq] = integrations.results as [(typeof integrations.results)[number], (typeof integrations.results)[number]];
      const list = when === 'past' ? past : upcoming;
      body = (
        <TasksBody
          contact={c}
          upcoming={upcoming.rows.length}
          past={past.rows.length}
          schedule={
            <>
              <div className={styles.inlineForm} style={{ justifyContent: 'space-between' }}>
                <nav className={styles.inlineForm} aria-label="Which appointments">
                  <a href={tabHref(basePath, c.id, 'tasks')} className={`${s.fchip} ${when === 'upcoming' ? s.fchipOn : ''}`}>
                    Upcoming
                  </a>
                  <a href={tabHref(basePath, c.id, 'tasks', { when: 'past' })} className={`${s.fchip} ${when === 'past' ? s.fchipOn : ''}`}>
                    Past
                  </a>
                </nav>
                {mayBook ? (
                  <SchedulePanel
                    contactId={c.id}
                    contactHasEmail={Boolean(c.email)}
                    properties={properties.map((p) => ({ propertyId: p.propertyId, address: p.address }))}
                    assignees={assignees.filter((a) => a.userId !== actor.userId)}
                    zoom={{
                      state: zoomReq.state,
                      ownerType: zoomReq.ownerType,
                      accountLabel: zoomReq.accountLabel,
                      integrationsPath: basePath === '/customers' ? '/settings/integrations' : '/my-integrations',
                    }}
                  />
                ) : null}
              </div>
              <Agenda items={list.rows.map(toItem)} showContact={false} contactBasePath={basePath} emptyText={when === 'upcoming' ? 'Nothing booked with them that you can see.' : 'No past appointments you can see.'} />
              <ConnectFirst requirement={calendarReq} purpose="Appointments assigned to you are added to your Google Calendar, and moved or removed with them." />
              <ConnectFirst requirement={zoomReq} purpose="A Zoom appointment creates its own meeting, moved and deleted with it." />
            </>
          }
        />
      );
      break;
    }
    case 'documents': {
      // ADR 0053: what they may see here is the visibility rule in core. The upload box is `document:upload`,
      // which is `note:create`'s rule — already decided on the contact as mayNote; the action asks again.
      const target = { on: 'contact' as const, contactId: c.id };
      const [documents, properties] = await Promise.all([listDocuments(db, actor, target), listContactProperties(db, actor, c.ref)]);
      body = (
        <DocumentsBody
          total={documents.length}
          ready={documents.filter((d) => d.status === 'ready').length}
          privateCount={documents.filter((d) => d.isPrivate).length}
          fromEmail={documents.filter((d) => d.fromEmail).length}
        >
          <DocumentsPanel
            heading={`${c.name}'s documents`}
            target={target}
            documents={documents}
            mayUpload={c.mayNote}
            kinds={RECORD_KINDS}
            defaultKind="contract"
            allowPrivate
            properties={properties.map((p) => ({ id: p.propertyId, address: p.address }))}
            storageReady={documentStorageConfigured()}
            emptyTitle="No documents you can see"
            emptyHint="Contracts, reports, forms and photos added here — and files they email the agency — are kept with this person, and the assistant can answer from them."
            cannotUploadNote={c.mayNote ? undefined : 'You can view this contact but not add documents to it.'}
          />
        </DocumentsBody>
      );
      break;
    }
  }

  return (
    <Workspace
      contact={c}
      basePath={basePath}
      tab={ws}
      counts={counts}
      signals={signals}
      facts={facts}
      askHref={`${surface === 'agency' ? '/overview' : '/assistant'}?contact=${c.id}`}
      composeHref={composeHref}
    >
      {body}
    </Workspace>
  );
}
