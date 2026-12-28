import Link from 'next/link';
import { TabLink } from '@/components/tab-link';
import { Section } from '@/components/section';
import { notFound } from 'next/navigation';
import { can, type Actor } from '@repo/core/permissions';
import { getListingForEdit, listingWorkspace } from '@repo/core/listings';
import { mediaUrl } from '@repo/core/media/url';
import { hubFontVars } from '@/components/live-hub/fonts';
import { CrumbBar, Icon, isLand, landLabel, methodLabel, priceOf, shortAddress, STATUS_LABEL, StatusPill, typeLabel, whenLabel } from './stitch-ui';
import { WorkspaceOverview, WorkspaceRail } from './workspace-overview';
import { WorkspaceStatus } from './workspace-status';
import { ActivityPanel, AgencyPanel, EnquiriesPanel, MarketingPanel, OffersPanel } from './workspace-tab-panels';
import w from './stitch.module.css';
import { MAX_LISTING_PHOTOS, editableExtras, listingPhotos } from '@repo/core/media';
import { BuyerMatchError, listingBuyers, matchingBuyerCounts } from '@repo/core/buyer-matching';
import { listingFieldsUsed, listingSnapshotFor, listTemplates, mergeValuesFor, SKIP_REASON_LABELS } from '@repo/core/template-email';
import { holderOf, isPairedSkillOn, isSkillOn, skillOffMessage } from '@repo/core/skill-switches';
import { ListingForm } from '@/components/listing-form';
import { ListingPhotosSkeleton } from '@/components/listing-form-skeleton';
import { ListingPhotos } from '@/components/photo-uploader';
import { ListingExtras } from '@/components/listing-extras';
import { OpenHomesTab } from '@/components/listings/open-homes-tab';
import { defaultOpenHomeDate, openHomesForListing, upcomingOpenHomeCount } from '@repo/core/inspections';
import { ListingDocuments } from '@/components/documents/listing-documents';
import { getConsoleDb } from '../../lib/db';
import { loadListingActor } from '../../lib/load-actor';
import { requireConsoleAccess } from '../../lib/require-console-access';
import { BuyerPicker } from './buyer-picker';
import { DealTab } from '@/components/deals/deal-tab';
import styles from './matching-buyers.module.css';

/** The mock's nine tabs in its order (ADR 0139), with the listing's own Photos and Matching Buyers where they belong. */
export const LISTING_TABS = ['overview', 'details', 'agency', 'photos', 'marketing', 'enquiries', 'open_homes', 'deal', 'documents', 'buyers', 'activity'] as const;
export type ListingTab = (typeof LISTING_TABS)[number];
const TAB_LABELS: Record<ListingTab, string> = {
  overview: 'Overview',
  details: 'Property Details',
  agency: 'Listing & Agency',
  photos: 'Photos',
  marketing: 'Marketing & Campaigns',
  enquiries: 'Enquiries & Leads',
  open_homes: 'Inspections & Auction',
  deal: 'Offers & Transactions',
  documents: 'Documents',
  buyers: 'Matching Buyers',
  activity: 'Activity',
};

/** No tab (the old Edit link, and every link into a listing before the workspace) still opens the form. */
export function parseListingTab(raw: unknown): ListingTab {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return (LISTING_TABS as readonly string[]).includes(v as string) ? (v as ListingTab) : 'details';
}

/**
 * A listing's workspace (Stitch "Listing Workspace", docs/mocks/listings/workspace.html; ADR 0060's tabs): the
 * property header, the tab bar and the persistent rail around the listing's own panels — the form (Property
 * Details), Photos, Inspections & auction, Deal, Documents (ADR 0053) and Matching buyers — which keep their own
 * look. Shared by `/live-listings/[id]/edit` and `/listings/[id]/edit`; the tab is in the URL.
 *
 * The header and Overview come from one read (listingWorkspace); each other tab is one more (ADR 0139). Nothing the
 * platform does not record is shown as a figure: no campaign tier, no portal views, no ad spend.
 */
export async function ListingPage({ surface, id, tab }: { surface: 'agency' | 'agent'; id: string; tab: ListingTab }) {
  const session = await requireConsoleAccess(surface);
  const db = getConsoleDb();
  // Agency-scoped inside getListingForEdit, so another agency's id is a 404 here rather than a
  // permission error that confirms the listing exists. Every panel below renders only after it.
  const listing = await getListingForEdit(db, session.actor, id);
  if (!listing) notFound();
  const base = surface === 'agency' ? '/live-listings' : '/listings';
  const href = (t: ListingTab) => (t === 'details' ? `${base}/${id}/edit` : `${base}/${id}/edit?tab=${t}`);
  // One statement each: the same count the Listings table shows, and the workspace's header and Overview.
  const [counts, openHomeCount, listingActor, ws] = await Promise.all([
    matchingBuyerCounts(db, session.actor, [id]).catch(() => ({}) as Record<string, number>),
    upcomingOpenHomeCount(db, id),
    // The session's actor carries no listing links, so `listing:edit` needs this one (ADR 0081: no edit rights, no tab).
    loadListingActor(session.actor.userId),
    listingWorkspace(db, session.actor, id),
  ]);
  if (!ws) notFound();
  const count = counts[id] ?? 0;
  const mayEdit = listingActor !== null && can(listingActor, 'listing:edit', { type: 'listing', id, agencyId: session.actor.agencyId });
  const c = ws.card;
  const tz = ws.timeZone;
  const photo = mediaUrl(c.photoKey);
  const price = priceOf(c);
  const lead = ws.agents[0]?.name ?? null;
  const rent = c.channel === 'rent' || c.channel === 'leased';
  // ADR 0139: an agent logs an offer on a sale that is still on the market; can() again on the server.
  // Publish or Submit for approval, as on All Listings (ADR 0014); the server asks can() again on every move.
  const mayPublish = can(session.actor, 'listing:publish', { type: 'listing', agencyId: session.actor.agencyId });
  const mayLogOffer = !rent && c.status !== 'sold' && c.status !== 'withdrawn' && can(session.actor, 'lead:create', { type: 'lead', agencyId: session.actor.agencyId as string });

  return (
    <div data-full-bleed className={`${w.root} ${hubFontVars}`}>
      <CrumbBar
        base={base}
        here="PROPERTY"
        chip={<span className={`${w.statusChip} ${c.status === 'live' ? '' : w.statusChipQuiet}`}>{c.status === 'live' ? 'Active Listing' : STATUS_LABEL[c.status]}</span>}
      />
      <div className={w.wsHead}>
        <div className={w.wsHeadInner}>
          <div className={w.wsRow}>
            <div className={w.wsLeft}>
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element -- the media host's URL
                <img src={photo} alt={listing.address} className={w.wsPhoto} />
              ) : (
                <div className={`${w.wsPhoto} ${w.thumbEmpty}`}>
                  <Icon name="home" size={26} />
                </div>
              )}
              <div style={{ minWidth: 0 }}>
                <div className={w.wsTitleRow}>
                  <h1 className={w.h1}>{shortAddress(listing.address)}</h1>
                  <StatusPill status={c.status} channel={c.channel} wide />
                  {listing.listing.isNewBuild ? <span className={`${w.pill} ${w.pillWide} ${w.pBlueB}`}>New build</span> : null}
                </div>
                <div className={w.wsMeta}>
                  {c.listingNumber ? (
                    <>
                      <span className={w.mono}>{c.listingNumber}</span>
                      <span>·</span>
                    </>
                  ) : null}
                  <span>
                    {c.suburb}, {c.state} {c.postcode}
                  </span>
                  <span>·</span>
                  <span>{[isLand(c.propertyType) ? 'Land' : 'Residential', typeLabel(c.propertyType), methodLabel(c)].join(' · ')}</span>
                </div>
                <div className={w.wsSpecs}>
                  {isLand(c.propertyType) ? null : (
                    <>
                      {c.bedrooms !== null ? <Spec icon="bed" value={String(c.bedrooms)} label="Bedrooms" /> : null}
                      {c.bathrooms !== null ? <Spec icon="bathtub" value={String(c.bathrooms)} label="Bathrooms" /> : null}
                      {c.carSpaces !== null ? <Spec icon="directions_car" value={String(c.carSpaces)} label="Parking" /> : null}
                    </>
                  )}
                  {landLabel(c.landAreaSqm) ? <Spec icon="square_foot" value={landLabel(c.landAreaSqm) as string} label="Land size" /> : null}
                </div>
              </div>
            </div>
            <div className={w.wsRight}>
              <div className={w.wsActionsRow}>
                <div className={w.priceBox}>
                  <p className={w.priceLabel}>{c.status === 'sold' ? 'Sold for' : c.channel === 'rent' ? 'Rent' : 'Price guide'}</p>
                  <p className={w.priceValue}>{price.main}</p>
                </div>
                <div className={w.wsButtons}>
                  <Link href={href('open_homes')} className={`${w.btnBlue} ${w.btnSm}`}>
                    <Icon name="event" size={16} />
                    <span>Schedule Inspection</span>
                  </Link>
                  <Link href={mayLogOffer ? `${href('deal')}#log-offer` : href('deal')} className={`${w.btn} ${w.btnSm}`}>
                    <Icon name="gavel" size={16} />
                    <span>{mayLogOffer ? 'Log Offer' : rent ? 'Applications & Lease' : 'Offers & Deal'}</span>
                  </Link>
                  <Link href={href('details')} className={`${w.btn} ${w.btnSm}`}>
                    <Icon name="edit" size={16} />
                    <span>Edit</span>
                  </Link>
                </div>
              </div>
              <WorkspaceStatus
                listingId={id}
                address={listing.address}
                status={c.status}
                channel={c.channel}
                mayPublish={mayPublish}
                {...(price.main !== 'Contact agent' && c.status !== 'sold' ? { priceHint: price.main } : {})}
              />
              <div className={w.wsOwner}>
                <span>
                  Assigned agent: <strong>{lead ?? 'Nobody'}</strong>
                </span>
                {ws.updatedAt ? (
                  <>
                    <span>·</span>
                    <span>
                      Last updated: <strong>{whenLabel(ws.updatedAt, tz)}</strong>
                    </span>
                  </>
                ) : null}
                <span>·</span>
                {/* ADR 0065: everything the agency has on the address — owners, enquiries, appraisals, the deal. */}
                <Link href={`${surface === 'agency' ? '/properties' : '/my-properties'}/${listing.propertyId}`} className={w.link}>
                  Property page
                </Link>
              </div>
            </div>
          </div>
        </div>
        <div className={w.wsTabsBar}>
          <nav aria-label="Listing sections" className={w.wsTabs}>
            {LISTING_TABS.map((t) => (
              <TabLink key={t} href={href(t)} className={`${w.wsTab} ${tab === t ? w.wsTabOn : ''}`} aria-current={tab === t ? 'page' : undefined}>
                {TAB_LABELS[t]}
                {t === 'buyers' && count ? <span className={w.tabCount}>{count}</span> : null}
                {t === 'open_homes' && openHomeCount ? <span className={w.tabCount}>{openHomeCount}</span> : null}
              </TabLink>
            ))}
          </nav>
        </div>
      </div>

      <div className={w.wsBody}>
        <div className={w.split}>
          <div className={w.main}>
            {tab === 'overview' ? <WorkspaceOverview ws={ws} base={base} href={href} buyers={count} surface={surface} /> : null}
            {/* Keyed by when the listing was last saved: a save remounts the form with what was stored (the server may have
                tidied it), while a refresh for anything else keeps what is being typed. */}
            {tab === 'details' ? <ListingForm key={ws.updatedAt?.toISOString() ?? 'saved'} backHref={base} initial={listing} /> : null}
            {tab === 'agency' ? (
              <Section fallback={<p className={styles.empty}>Loading the agency details…</p>}>
                <AgencyPanel actor={session.actor} listingId={id} surface={surface} />
              </Section>
            ) : null}
            {tab === 'marketing' ? (
              <Section fallback={<p className={styles.empty}>Loading the campaign…</p>}>
                <MarketingPanel actor={session.actor} listingId={id} status={c.status} timeZone={tz} />
              </Section>
            ) : null}
            {tab === 'enquiries' ? (
              <Section fallback={<p className={styles.empty}>Loading enquiries…</p>}>
                <EnquiriesPanel actor={session.actor} listingId={id} surface={surface} timeZone={tz} />
              </Section>
            ) : null}
            {tab === 'activity' ? (
              <Section fallback={<p className={styles.empty}>Loading activity…</p>}>
                <ActivityPanel actor={session.actor} listingId={id} />
              </Section>
            ) : null}
            {tab === 'photos' ? (
              <Section fallback={<ListingPhotosSkeleton />}>
                <Photos listingId={id} />
              </Section>
            ) : null}
            {tab === 'open_homes' && mayEdit && listingActor ? (
              <Section fallback={<ListingPhotosSkeleton />}>
                <OpenHomes listingId={id} actor={listingActor} />
              </Section>
            ) : null}
            {/* ADR 0081: times are set by this listing's agents or an agency admin. The tab stays, so another agent sees why rather than no tab. */}
            {tab === 'open_homes' && !mayEdit ? (
              <p role="note" className={styles.empty}>
                Inspection and auction times on this listing are set by its listing agent or an agency admin. Ask one of them, or ask an admin to add you to this listing.
              </p>
            ) : null}
            {tab === 'documents' ? (
              <Section fallback={<p className={styles.empty}>Loading documents…</p>}>
                <ListingDocuments listingId={id} userId={session.actor.userId} />
              </Section>
            ) : null}
            {tab === 'deal' ? (
              <div className={w.main}>
                <Section fallback={<p className={styles.empty}>Loading offers…</p>}>
                  <OffersPanel actor={session.actor} listingId={id} surface={surface} timeZone={tz} />
                </Section>
                {rent ? null : (
                  <section className={w.card}>
                    <h2 className={`${w.cardTitle} ${w.cardTitleSolo}`}>Contract, Exchange &amp; Settlement Milestones</h2>
                    <Section fallback={<p className={styles.empty}>Loading the deal…</p>}>
                      <DealTab actor={session.actor} listingId={id} surface={surface} timeZone={tz} />
                    </Section>
                  </section>
                )}
              </div>
            ) : null}
            {tab === 'buyers' ? (
              <Section fallback={<p className={styles.empty}>Finding buyers whose brief fits…</p>}>
                <MatchingBuyers actor={session.actor} surface={surface} listingId={id} live={listing.status === 'live'} />
              </Section>
            ) : null}
          </div>
          <WorkspaceRail ws={ws} href={href} leadsHref={surface === 'agency' ? '/leads' : '/my-leads'} />
        </div>
      </div>
    </div>
  );
}

function Spec({ icon, value, label }: { icon: string; value: string; label: string }) {
  return (
    <span className={w.wsSpec}>
      <Icon name={icon} size={15} />
      <strong>{value}</strong> {label}
    </span>
  );
}

async function OpenHomes({ listingId, actor }: { listingId: string; actor: Actor }) {
  const now = new Date();
  const view = await openHomesForListing(getConsoleDb(), actor, listingId, now);
  const row = (r: (typeof view.upcoming)[number]) => ({ id: r.id, kind: r.kind, startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString() });
  return (
    <OpenHomesTab
      listingId={listingId}
      status={view.status}
      rental={view.channel === 'rent' || view.channel === 'leased'}
      timeZone={view.timeZone}
      place={view.place}
      firstDate={defaultOpenHomeDate(now, view.timeZone)}
      upcoming={view.upcoming.map(row)}
      past={view.past.map(row)}
      pastCount={view.pastCount}
    />
  );
}

async function Photos({ listingId }: { listingId: string }) {
  const [photos, extras] = await Promise.all([listingPhotos(getConsoleDb(), listingId), editableExtras(getConsoleDb(), listingId)]);
  return (
    <>
      <ListingPhotos listingId={listingId} photos={photos} max={MAX_LISTING_PHOTOS} />
      <ListingExtras listingId={listingId} items={extras} />
    </>
  );
}

/** The Matching buyers tab: who fits, who may be emailed, and the island that emails or lists them for a call. */
async function MatchingBuyers({ actor, surface, listingId, live }: { actor: Actor; surface: 'agency' | 'agent'; listingId: string; live: boolean }) {
  const db = getConsoleDb();
  let found;
  try {
    found = await listingBuyers(db, actor, listingId);
  } catch (err) {
    if (err instanceof BuyerMatchError) return <p role="alert" className={styles.error}>{err.message}</p>;
    throw err;
  }
  const [templates, mergeFor, listingValues, bulkEmailOn, smsTemplates, bulkSmsOn] = await Promise.all([
    listTemplates(db, actor).then((r) => r.templates.filter((t) => t.mayUse)).catch(() => []),
    mergeValuesFor(db, { agencyId: actor.agencyId as string, userId: actor.userId }),
    listingSnapshotFor(db, actor, listingId, []),
    isSkillOn(db, actor, 'bulk_email'),
    // ADR 0074 part 2: "Text selected" — SMS templates, behind the pair skill Bulk SMS.
    listTemplates(db, actor, { channel: 'sms' }).then((r) => r.templates.filter((t) => t.mayUse)).catch(() => []),
    isPairedSkillOn(db, actor.agencyId as string, actor.userId, actor.membershipRole, 'bulk_sms'),
  ]);
  const names = mergeFor('');
  const owner = surface === 'agency';

  return (
    <>
      <p className={styles.searched}>
        <span className={styles.glyph} aria-hidden>manage_search</span>
        <span>
          Buyers whose brief fits this listing: <b>{found.searched}</b>. A brief fits when the price ranges overlap, it needs no more
          bedrooms or bathrooms than this has, and the suburb and type are among its own — a brief that names none accepts any.{' '}
          {owner ? 'Showing every buyer in the agency.' : 'Showing only buyers you may see.'}
        </span>
      </p>
      <BuyerPicker
        listingId={listingId}
        contactBase={owner ? '/customers' : '/my-contacts'}
        batchBase={owner ? '/bulk-email' : '/my-bulk-email'}
        templatesHref={owner ? '/bulk-email/templates/new' : '/my-bulk-email/templates/new'}
        buyers={found.buyers.map((b) => ({
          contactId: b.contactId,
          name: b.name,
          brief: b.brief,
          assigneeName: b.assigneeName,
          enquired: b.enquired,
          skipReason: b.skipReason,
          skipLabel: b.skipReason ? SKIP_REASON_LABELS[b.skipReason] : null,
        }))}
        templates={templates.map((t) => ({ id: t.id, name: t.name, subject: t.subject, body: t.body, usesLink: listingFieldsUsed(t.subject, t.body).includes('listing_link') }))}
        merge={{
          agent_name: names.agent_name,
          agency_name: names.agency_name,
          listing_address: listingValues.listing_address,
          listing_price: listingValues.listing_price,
          listing_link: listingValues.listing_link,
        }}
        listingLive={live}
        bulkEmailOn={bulkEmailOn}
        bulkEmailOffMessage={skillOffMessage('bulk_email', holderOf(actor.membershipRole))}
        sms={{
          templates: smsTemplates.map((t) => ({ id: t.id, name: t.name, subject: '', body: t.body, usesLink: listingFieldsUsed(t.body).includes('listing_link') })),
          batchBase: owner ? '/bulk-sms' : '/my-bulk-sms',
          templatesHref: owner ? '/bulk-sms/templates/new' : '/my-bulk-sms/templates/new',
          on: bulkSmsOn,
          offMessage: skillOffMessage('bulk_sms', holderOf(actor.membershipRole)),
        }}
      />
      <p className={styles.note}>
        <span className={styles.glyph} aria-hidden>info</span>
        <span>
          Email follows the bulk-email rules: someone is emailed only if they agreed to marketing, enquired in the last 24 months, or are a
          client; anyone unsubscribed, archived or without an email is shown with why, and can’t be picked. Up to 20 people per batch; nothing
          is sent until you press Approve &amp; Send on the next screen. “Remind me to call” makes one reminder at 9 am tomorrow with every
          buyer’s name and phone.
          {bulkEmailOn ? '' : ` ${skillOffMessage('bulk_email', holderOf(actor.membershipRole))}`}
        </span>
      </p>
    </>
  );
}
