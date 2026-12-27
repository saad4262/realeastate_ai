import Link from 'next/link';
import {
  listingAgencyTab,
  listingEnquiries,
  listingMarketing,
  listingOffers,
  listingTimeline,
  type ListingOffer,
  type TimelineKind,
} from '@repo/core/listings';
import { DealError, getDealForListing } from '@repo/core/deals';
import { can, type Actor } from '@repo/core/permissions';
import { getConsoleDb } from '../../lib/db';
import { loadListingActor } from '../../lib/load-actor';
import { agoLabel, AUD, authorityPill, dayLabel, Icon, LEAD_STATUS_LABEL, LEAD_STATUS_TONE, N, OFFER_STATUS, STATUS_LABEL, termsLine, timeLabel } from './stitch-ui';
import { LogOffer, OfferAnswer } from './offer-islands';
import s from './stitch.module.css';

/**
 * ADR 0139: the workspace tabs the Stitch mock draws and the listing had no panel for — Listing & Agency, Marketing &
 * Campaigns, Enquiries & Leads, the offers half of Offers & Transactions, and Activity (docs/mocks/listings/
 * workspace.html, TABS 3, 4, 5, 7, 9). One core read each. A figure the platform does not hold (portal views, ad
 * spend, a vendor's marketing approval) is a dash or "Not connected", never a number.
 */

type Surface = 'agency' | 'agent';
const contactHref = (surface: Surface, id: string) => `${surface === 'agency' ? '/customers' : '/my-contacts'}/${id}`;
const leadHref = (surface: Surface, id: string) => `${surface === 'agency' ? '/leads' : '/my-leads'}/${id}`;

/** "09 Dec 2026" from a calendar day, which has no time zone. */
function ymdLabel(d: string | null): string | null {
  if (!d) return null;
  return new Intl.DateTimeFormat('en-AU', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
}
/** "09 Dec 2026" from a moment, in the agency's clock. */
function dateLabel(d: Date | null, tz: string): string | null {
  return d ? new Intl.DateTimeFormat('en-AU', { day: '2-digit', month: 'short', year: 'numeric', timeZone: tz }).format(d) : null;
}

function Kv({ label, children, tone }: { label: string; children: React.ReactNode; tone?: string }) {
  return (
    <div>
      <p className={s.kvLabel}>{label}</p>
      <p className={`${s.kvValue} ${tone ?? ''}`}>{children}</p>
    </div>
  );
}

function Denied({ what }: { what: string }) {
  return <p className={s.empty}>{what}</p>;
}

// ─── Listing & Agency (TAB 3) ──────────────────────────────────────────────

export async function AgencyPanel({ actor, listingId, surface }: { actor: Actor; listingId: string; surface: Surface }) {
  const db = getConsoleDb();
  const [tab, deal] = await Promise.all([
    listingAgencyTab(db, actor, listingId),
    // The vendor and the commission are the deal's (ADR 0063/0064); with listing links, as the Deal tab reads it.
    loadListingActor(actor.userId)
      .then((a) => getDealForListing(db, a ?? actor, listingId))
      .catch((err) => (err instanceof DealError ? null : Promise.reject(err))),
  ]);
  if (!tab) return <Denied what="This listing's agency details are shown to the people allowed to read the listing." />;
  const tz = tab.timeZone;
  const pill = authorityPill(tab.authority);
  const rent = tab.channel === 'rent' || tab.channel === 'leased';
  const method = rent ? 'For Lease' : `For Sale · ${tab.method === 'auction' ? 'Auction' : 'Private Sale'}`;
  const [lead, ...co] = tab.agents;
  const p = tab.price;
  const guide = rent
    ? p.rentPw ? `${AUD.format(p.rentPw)} / week` : '—'
    : p.from && p.to ? `${AUD.format(p.from)} – ${AUD.format(p.to)}` : p.from ? `From ${AUD.format(p.from)}` : p.display ?? '—';
  const c = deal?.commission;
  const commission = !c || c.basis === null ? null : c.basis === 'percent' && c.rate !== null ? `${N.format(c.rate)}% of the sale price` : c.fixed !== null ? `${AUD.format(c.fixed)} fixed fee` : null;
  const history = [
    ...tab.priceHistory.map((h) => ({
      text: `Price set to ${h.display ?? (h.from ? (h.to ? `${AUD.format(h.from)} – ${AUD.format(h.to)}` : `From ${AUD.format(h.from)}`) : '—')}`,
      at: h.at,
    })),
    ...tab.statusHistory.map((h) => ({ text: `${STATUS_LABEL[h.to as keyof typeof STATUS_LABEL] ?? h.to}${h.actor ? ` · ${h.actor}` : ''}`, at: h.at })),
    { text: 'Listing created', at: tab.createdAt },
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  return (
    <div className={s.main}>
      <section className={s.card}>
        <div className={s.cardHead}>
          <h2 className={s.cardTitle}>Agency Appointment &amp; Authority</h2>
          <span className={`${s.pill} ${pill.tone}`}>{pill.text}</span>
        </div>
        <div className={s.kvGrid}>
          <Kv label="Listing Type & Method">{method}</Kv>
          <Kv label="Listing Date / Expiry">
            {[dateLabel(tab.publishedAt, tz) ?? 'Not published', ymdLabel(tab.authority?.expiresOn ?? null)].filter(Boolean).join(' – ')}
          </Kv>
          <Kv label="Primary / Co-Agent">{[lead?.name ?? 'Nobody', co.map((a) => a.name).join(', ')].filter(Boolean).join(' / ')}</Kv>
          <Kv label="Office & Team">{[tab.office, tab.team].filter(Boolean).join(' · ') || '—'}</Kv>
          <Kv label="Vendor / Owner" tone={deal?.vendor ? s.kvBlue : undefined}>
            {deal?.vendor ? <Link href={contactHref(surface, deal.vendor.id)}>{deal.vendor.name}</Link> : '—'}
          </Kv>
          <Kv label="Agreement Ref" tone={s.kvMono}>{tab.authority?.ref ?? '—'}</Kv>
          <Kv label={rent ? 'Rent' : 'Price Guide'}>{guide}</Kv>
          <Kv label="Status" tone={tab.status === 'live' ? s.kvOk : undefined}>{STATUS_LABEL[tab.status as keyof typeof STATUS_LABEL] ?? tab.status}</Kv>
          <Kv label="Listing Number" tone={s.kvMono}>{tab.listingNumber ?? '—'}</Kv>
          <Kv label="Authority Signed">{ymdLabel(tab.authority?.signedOn ?? null) ?? '—'}</Kv>
          {!rent ? <Kv label="Reserve">{p.reserve !== null ? AUD.format(p.reserve) : '—'}</Kv> : null}
          {tab.auctionAt ? <Kv label="Auction">{`${dayLabel(tab.auctionAt, tz)} · ${timeLabel(tab.auctionAt, tz)}`}</Kv> : null}
        </div>
      </section>

      <div className={s.pair}>
        <section className={s.card}>
          <div className={s.cardHead}>
            <h2 className={s.cardTitle}>Commission &amp; Fee Arrangements</h2>
            <span className={`${s.pill} ${s.pWarn} ${s.lockPill}`}>
              <Icon name="lock" size={13} />
              Authorised Only
            </span>
          </div>
          {deal ? (
            <div className={s.lines}>
              <div className={s.line}>
                <span>Sales Commission</span>
                <span>{commission ?? 'Not set'}</span>
              </div>
              {c?.commission !== null && c?.commission !== undefined ? (
                <div className={s.line}>
                  <span>Commission (excl. GST)</span>
                  <span>{AUD.format(c.commission)}</span>
                </div>
              ) : null}
              <div className={s.line}>
                <span>Marketing Contribution</span>
                <span>—</span>
              </div>
              <div className={s.line}>
                <span>Authority Signed</span>
                <span>{ymdLabel(tab.authority?.signedOn ?? null) ?? '—'}</span>
              </div>
            </div>
          ) : (
            <p className={s.empty}>{rent ? 'A rental has no sale commission.' : 'No deal on this listing yet — the commission is set on its deal.'}</p>
          )}
        </section>

        <section className={s.card}>
          <h2 className={`${s.cardTitle} ${s.cardTitleSolo}`}>Pricing &amp; Status History</h2>
          <div className={s.rows}>
            {history.slice(0, 12).map((h, i) => (
              <div key={`${h.at.toISOString()}-${i}`} className={s.row}>
                <span>{h.text}</span>
                <span className={s.rowSub} style={{ whiteSpace: 'nowrap' }}>{dateLabel(h.at, tz)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {tab.agents.length ? (
        <section className={s.card}>
          <h2 className={`${s.cardTitle} ${s.cardTitleSolo}`}>Listing Agents</h2>
          <div className={`${s.rows} ${s.rowsLoose}`}>
            {tab.agents.map((a) => (
              <div key={a.email || a.name} className={s.row}>
                <div>
                  <p className={s.rowMain}>{a.name}</p>
                  <p className={s.rowSub}>{[a.email, a.phone].filter(Boolean).join(' · ') || '—'}</p>
                </div>
                <span className={`${s.pill} ${a.role === 'lead' ? s.pBlueB : s.pNeutral}`}>{a.role === 'lead' ? 'Primary' : 'Co-agent'}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

// ─── Marketing & Campaigns (TAB 4) ─────────────────────────────────────────

const PLATFORM: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', x: 'X', tiktok: 'TikTok' };
const POST_STATUS: Record<string, { text: string; tone: string | undefined }> = {
  draft: { text: 'Draft', tone: s.pPaused },
  scheduled: { text: 'Scheduled', tone: s.pBlue },
  publishing: { text: 'Publishing', tone: s.pBlue },
  published: { text: 'Published', tone: s.pOk },
  failed: { text: 'Failed', tone: s.pBad },
};
const SOURCE: Record<string, string> = {
  website: 'This website', manual: 'Logged by an agent', email: 'Email', sms: 'SMS', call: 'Phone call', social: 'Social', auction: 'Auction', offer: 'Offer',
};

export async function MarketingPanel({ actor, listingId, status, timeZone }: { actor: Actor; listingId: string; status: string; timeZone: string }) {
  const m = await listingMarketing(getConsoleDb(), actor, listingId);
  if (!m) return <Denied what="Marketing for this listing is shown to the people allowed to read the listing." />;
  const enquiries = m.leads ? m.leads.bySource.reduce((t, x) => t + x.count, 0) : null;
  const day = m.publishedAt && (status === 'live' || status === 'under_offer') ? Math.max(1, Math.floor((Date.now() - m.publishedAt.getTime()) / 86_400_000) + 1) : null;
  const pill = day !== null ? { text: `Live · Day ${N.format(day)}`, tone: s.pOk } : status === 'sold' ? { text: 'Sold', tone: s.pPaused } : { text: 'Not published', tone: s.pPaused };
  const website = m.leads?.bySource.find((x) => x.source === 'website')?.count ?? 0;
  const maxDay = Math.max(...(m.views?.days ?? [0]), 1);
  const maxWeek = Math.max(...(m.leads?.weeks ?? [0]), 1);

  return (
    <div className={s.main}>
      <section className={s.card}>
        <div className={s.cardHead}>
          <h2 className={s.cardTitle}>Campaign Overview</h2>
          <span className={`${s.pill} ${pill.tone}`}>{pill.text}</span>
        </div>
        <div className={s.tiles}>
          {m.views ? (
            <>
              <div className={s.tile}>
                <p className={s.kvLabel}>Total Views</p>
                <p className={s.tileValue}>{N.format(m.views.total)}</p>
                <p className={s.tileNote}>
                  {N.format(m.views.visitors)} {m.views.visitors === 1 ? 'visitor' : 'visitors'} · {N.format(m.views.last7)} in 7 days
                </p>
              </div>
              <div className={s.tile}>
                <p className={s.kvLabel}>Saves</p>
                <p className={s.tileValue}>{N.format(m.views.saves)}</p>
                <p className={s.tileNote}>Buyers who shortlisted it</p>
              </div>
            </>
          ) : null}
          {enquiries !== null ? (
            <div className={s.tile}>
              <p className={s.kvLabel}>Enquiries</p>
              <p className={s.tileValue}>{N.format(enquiries)}</p>
              <p className={s.tileNote}>Enquiries and offers</p>
            </div>
          ) : null}
          <div className={s.tile}>
            <p className={s.kvLabel}>Budget Spent</p>
            <p className={s.tileValue}>—</p>
            <p className={s.tileNote}>Ad spend is not connected</p>
          </div>
        </div>
        {m.views ? (
          <>
            <p className={s.kvLabel} style={{ marginTop: 14 }}>Views, last 30 days</p>
            <div className={s.chartBars} role="img" aria-label={`Views each day for the last 30 days, ${N.format(m.views.days.reduce((a, b) => a + b, 0))} in all`}>
              {m.views.days.map((v, i) => (
                <span key={i} className={`${s.chartBar} ${i >= m.views!.days.length - 7 ? s.chartBarOn : ''}`} style={{ height: `${Math.max(4, (v / maxDay) * 100)}%` }} />
              ))}
            </div>
          </>
        ) : null}
      </section>

      <section className={s.card}>
        <h2 className={`${s.cardTitle} ${s.cardTitleSolo}`}>Marketing Channels &amp; Performance</h2>
        <div className={`${s.rows} ${s.rowsLoose}`}>
          <div className={s.row}>
            <div>
              <p className={s.rowMain}>Your website listing</p>
              <p className={s.rowSub}>
                {[m.views ? `${N.format(m.views.total)} views` : null, m.leads ? `${N.format(website)} ${website === 1 ? 'lead' : 'leads'}` : null].filter(Boolean).join(' · ') || '—'}
              </p>
            </div>
            <span className={`${s.pill} ${s.pOk}`}>Connected</span>
          </div>
          {(m.leads?.bySource ?? [])
            .filter((x) => x.source !== 'website')
            .map((x) => (
              <div key={x.source} className={s.row}>
                <div>
                  <p className={s.rowMain}>{SOURCE[x.source] ?? x.source}</p>
                  <p className={s.rowSub}>{`${N.format(x.count)} ${x.count === 1 ? 'lead' : 'leads'} (enquiries and offers)`}</p>
                </div>
                <span className={`${s.pill} ${s.pBlue}`}>Recorded</span>
              </div>
            ))}
          {['realestate.com.au', 'Domain', 'Meta / Instagram ads'].map((name) => (
            <div key={name} className={s.row}>
              <div>
                <p className={s.rowMain}>{name}</p>
                <p className={s.rowSub}>— · portal figures are not connected</p>
              </div>
              <span className={`${s.pill} ${s.pPaused}`}>Not connected</span>
            </div>
          ))}
        </div>
      </section>

      <div className={s.pair}>
        <section className={s.card}>
          <h2 className={`${s.cardTitle} ${s.cardTitleSolo}`}>Social Posts &amp; Approvals</h2>
          {m.posts.length ? (
            <div className={`${s.rows} ${s.rowsLoose}`}>
              {m.posts.map((p) => {
                const st = POST_STATUS[p.status] ?? { text: p.status, tone: s.pPaused };
                const when = p.publishedAt ?? p.scheduledFor;
                return (
                  <div key={p.id} className={s.row}>
                    <div style={{ minWidth: 0 }}>
                      <p className={s.rowMain}>{p.caption.length > 80 ? `${p.caption.slice(0, 77).trimEnd()}…` : p.caption || 'Untitled post'}</p>
                      <p className={s.rowSub}>
                        {[p.platforms.map((x) => PLATFORM[x] ?? x).join(', '), when ? dayLabel(when, timeZone) : null, p.aiDrafted ? 'Drafted with AI' : null].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <span className={`${s.pill} ${st.tone}`}>{st.text}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className={s.empty}>No social posts about this listing yet.</p>
          )}
        </section>
        <section className={s.card}>
          <h2 className={`${s.cardTitle} ${s.cardTitleSolo}`}>Enquiries by Week</h2>
          {m.leads ? (
            <>
              <div className={s.chartBars} role="img" aria-label={`Enquiries each week for six weeks: ${m.leads.weeks.join(', ')}`}>
                {m.leads.weeks.map((v, i) => (
                  <span key={i} className={`${s.chartBar} ${i === m.leads!.weeks.length - 1 ? s.chartBarOn : ''}`} style={{ height: `${Math.max(4, (v / maxWeek) * 100)}%` }} />
                ))}
              </div>
              <p className={s.rowSub} style={{ marginTop: 6 }}>Six weeks, oldest first · {N.format(m.leads.weeks[m.leads.weeks.length - 1] ?? 0)} this week</p>
            </>
          ) : (
            <p className={s.empty}>Enquiries are shown to the people allowed to read them.</p>
          )}
        </section>
      </div>
    </div>
  );
}

// ─── Enquiries & Leads (TAB 5) ─────────────────────────────────────────────

export async function EnquiriesPanel({ actor, listingId, surface, timeZone }: { actor: Actor; listingId: string; surface: Surface; timeZone: string }) {
  const r = await listingEnquiries(getConsoleDb(), actor, listingId);
  if (!r) return <Denied what="Enquiries are shown to the people allowed to read them." />;
  const hot = r.enquiries.filter((e) => e.temp === 'hot').length;
  const fresh = r.enquiries.filter((e) => e.status === 'new').length;
  const linked = r.enquiries.filter((e) => e.contactId).length;

  return (
    <div className={s.main}>
      <section className={s.infoBlue}>
        <Icon name="insights" size={18} />
        <span>
          <strong>Enquiry Summary:</strong> {N.format(r.total)} total {r.total === 1 ? 'enquiry' : 'enquiries'} · {N.format(hot)} high-intent · {N.format(fresh)} not replied to ·{' '}
          {linked === r.enquiries.length ? 'All linked to CRM contacts' : `${N.format(linked)} of ${N.format(r.enquiries.length)} linked to CRM contacts`}. Counted from your leads.
        </span>
      </section>
      {r.enquiries.length ? (
        <section className={s.tableScroll}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Contact &amp; Linked CRM</th>
                <th>Date &amp; Source</th>
                <th>Requirements &amp; Budget</th>
                <th>Interest</th>
                <th style={{ textAlign: 'right' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {r.enquiries.map((e) => (
                <tr key={e.leadId}>
                  <td>
                    <p className={s.rowMain} style={{ margin: 0 }}>{e.name}</p>
                    <p style={{ margin: 0 }}>
                      {e.contactId ? (
                        <Link className={s.tdBlue} href={contactHref(surface, e.contactId)}>CRM contact</Link>
                      ) : (
                        <span className={s.rowSub}>Not in CRM yet</span>
                      )}
                      {' · '}
                      <Link className={s.tdBlue} href={leadHref(surface, e.leadId)}>Open lead</Link>
                    </p>
                  </td>
                  <td>
                    {agoLabel(e.createdAt, timeZone)} · {SOURCE[e.source] ?? e.source}
                  </td>
                  <td>
                    {[e.budget !== null ? `Up to ${AUD.format(e.budget)}` : null, e.kind === 'appraisal' ? 'Appraisal' : e.kind === 'inspection' ? 'Inspection request' : null].filter(Boolean).join(' · ') ||
                      (e.message ? (e.message.length > 60 ? `${e.message.slice(0, 57).trimEnd()}…` : e.message) : '—')}
                  </td>
                  <td>
                    {e.temp ? <span className={`${s.pill} ${e.temp === 'hot' ? s.pHot : s.pBlue}`}>{e.temp === 'hot' ? 'Hot' : 'Warm'}</span> : <span className={s.rowSub}>—</span>}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <span className={`${s.pill} ${LEAD_STATUS_TONE[e.status] ?? s.pPaused}`}>{LEAD_STATUS_LABEL[e.status] ?? e.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <section className={s.card}>
          <p className={s.empty}>No enquiries on this listing yet.</p>
        </section>
      )}
      {r.total > r.enquiries.length ? <p className={s.rowSub}>Showing the latest {N.format(r.enquiries.length)} of {N.format(r.total)}. Every lead is in the leads inbox.</p> : null}
    </div>
  );
}

// ─── Offers (TAB 7, above the deal) ────────────────────────────────────────

export async function OffersPanel({ actor, listingId, surface, timeZone }: { actor: Actor; listingId: string; surface: Surface; timeZone: string }) {
  const db = getConsoleDb();
  const [r, listingActor] = await Promise.all([listingOffers(db, actor, listingId), loadListingActor(actor.userId)]);
  if (!r) return <Denied what="Offers are shown to the people allowed to read them." />;
  const who = listingActor ?? actor;
  const rent = r.channel === 'rent' || r.channel === 'leased';
  const onMarket = r.status !== 'sold' && r.status !== 'withdrawn';
  const mayLog = !rent && onMarket && Boolean(actor.agencyId) && can(who, 'lead:create', { type: 'lead', agencyId: actor.agencyId as string });
  const active = r.offers.filter((o) => o.offerStatus === 'under_review' || o.offerStatus === 'countered').length;
  const mayAnswer = (o: ListingOffer) =>
    can(who, 'lead:update', { type: 'lead', id: o.leadId, agencyId: actor.agencyId as string, ownerId: o.assignedTo ?? undefined, listingId });
  const numbered = [...r.offers].reverse().map((o, i) => ({ o, n: i + 1 })).reverse();

  if (rent) {
    return (
      <section className={s.card}>
        <h2 className={`${s.cardTitle} ${s.cardTitleSolo}`}>Rental Applications</h2>
        <p className={s.empty}>A rental takes applications, not offers. Applications, bond and lease preparation are not recorded here yet.</p>
      </section>
    );
  }

  return (
    <>
      <section className={s.banner}>
        <strong>Human Approval Required:</strong> an offer is accepted, countered or declined only by the agent it is with, or an admin. Nothing here is decided
        or suggested automatically.
      </section>
      <section className={s.card}>
        <div className={s.cardHead}>
          <h2 className={s.cardTitle}>Sales Offers &amp; Negotiation History</h2>
          <span className={s.rowSub}>
            {N.format(active)} active {active === 1 ? 'offer' : 'offers'}
            {r.offers.length > active ? ` · ${N.format(r.offers.length)} in all` : ''}
          </span>
        </div>
        {r.offers.length ? (
          <div className={s.boxes}>
            {numbered.map(({ o, n }) => {
              const st = OFFER_STATUS[o.offerStatus];
              const sub = [
                `Submitted ${agoLabel(o.createdAt, timeZone)}`,
                termsLine(o),
                o.offerStatus === 'countered' && o.counterAmount !== null ? `Countered at ${AUD.format(o.counterAmount)}` : null,
                o.assignee ? `With ${o.assignee}` : 'Not assigned',
              ].filter(Boolean);
              return (
                <div key={o.leadId} className={s.offer}>
                  <div style={{ minWidth: 0 }}>
                    <p className={s.rowMain} style={{ margin: 0 }}>
                      Offer #{n} · {o.amount !== null ? AUD.format(o.amount) : 'No amount'} — {o.name}
                    </p>
                    <p className={s.offerSub}>{sub.join(' · ')}</p>
                    <p className={s.offerSub}>
                      {o.contactId ? (
                        <Link className={s.tdBlue} href={contactHref(surface, o.contactId)}>CRM contact</Link>
                      ) : null}
                      {o.contactId ? ' · ' : ''}
                      <Link className={s.tdBlue} href={leadHref(surface, o.leadId)}>Open lead</Link>
                    </p>
                  </div>
                  <div className={s.offerActions}>
                    <span className={`${s.pill} ${st.tone}`}>{st.text}</span>
                    {mayAnswer(o) ? <OfferAnswer listingId={listingId} leadId={o.leadId} status={o.offerStatus} /> : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className={s.empty}>No offers on this listing yet.</p>
        )}
      </section>
      {mayLog ? <LogOffer listingId={listingId} /> : null}
    </>
  );
}

// ─── Activity (TAB 9) ──────────────────────────────────────────────────────

const KIND_LABEL: Record<TimelineKind, string> = {
  price: 'Price', status: 'Listing & Agency', enquiry: 'Enquiries & Leads', offer: 'Offers & Negotiations', offer_answer: 'Offers & Negotiations',
  deal: 'Deal', document: 'Documents', inspection: 'Inspections', post: 'Marketing',
};

export async function ActivityPanel({ actor, listingId }: { actor: Actor; listingId: string }) {
  const r = await listingTimeline(getConsoleDb(), actor, listingId);
  if (!r) return <Denied what="This listing's activity is shown to the people allowed to read the listing." />;
  return (
    <div className={s.main}>
      <section className={s.panelSoft}>
        <div>
          <h2 className={s.cardTitle}>Complete Property Activity &amp; Audit History</h2>
          <p className={s.rowSub} style={{ margin: 0 }}>Every change, enquiry, offer, document and inspection on this listing that you may see, newest first.</p>
        </div>
      </section>
      <section className={s.card}>
        {r.entries.length ? (
          <div className={`${s.rows} ${s.rowsLoose}`}>
            {r.entries.map((e, i) => (
              <div key={`${e.at.toISOString()}-${i}`} className={s.row}>
                <div style={{ minWidth: 0 }}>
                  <p className={s.rowMain}>{e.text}</p>
                  <p className={s.rowSub}>{[KIND_LABEL[e.kind], e.who].filter(Boolean).join(' · ')}</p>
                </div>
                <span className={s.rowSub} style={{ whiteSpace: 'nowrap' }}>{agoLabel(e.at, r.timeZone)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className={s.empty}>Nothing has happened on this listing yet.</p>
        )}
      </section>
    </div>
  );
}
