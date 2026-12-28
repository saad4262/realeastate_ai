import Link from 'next/link';
import { listingsOverview, type ListingCard, type ListingsOverview } from '@repo/core/listings';
import { mediaUrl } from '@repo/core/media/url';
import { hubFontVars } from '@/components/live-hub/fonts';
import { Section } from '@/components/section';
import { UpcomingMeetings } from '@/components/appointments/upcoming-meetings';
import { getConsoleDb } from '../../lib/db';
import { requireConsoleAccess } from '../../lib/require-console-access';
import {
  AUD,
  compact,
  dayLabel,
  Icon,
  N,
  OFFER_STATUS,
  PageHead,
  priceOf,
  shortAddress,
  Spark,
  StatusPill,
  termsLine,
  Thumb,
  timeLabel,
  ViewsBar,
} from './stitch-ui';
import s from './stitch.module.css';

/**
 * The Listings overview (Stitch "Listings", docs/mocks/listings/listings.html): the portfolio at a glance, for the
 * agency's book or the agent's own. Every number is counted by core (listingsOverview, one statement). What the
 * platform does not record is shown empty rather than estimated: open-home registrations, portal figures; authority
 * expiry and offer terms once agents record them (ADR 0139).
 */
export async function ListingsOverviewPage({ surface }: { surface: 'agency' | 'agent' }) {
  const session = await requireConsoleAccess(surface);
  const base = surface === 'agency' ? '/live-listings' : '/listings';
  let o: ListingsOverview;
  try {
    o = await listingsOverview(getConsoleDb(), session.actor, { mine: surface === 'agent' });
  } catch (err) {
    return (
      <p role="alert" style={{ padding: '1rem', color: 'var(--rose)' }}>
        {err instanceof Error ? err.message : 'Failed to load listings'}
      </p>
    );
  }
  const c = o.counts;
  const tz = o.timeZone;
  const lead = o.priority[0];
  const weekChange = o.views && o.views.lastWeek > 0 ? Math.round(((o.views.thisWeek - o.views.lastWeek) / o.views.lastWeek) * 100) : null;

  return (
    <div data-full-bleed className={`${s.root} ${hubFontVars}`}>
      <ViewsBar base={base} on="overview" chip={<span className={s.statusChip}>{N.format(c.live)} Live {c.live === 1 ? 'Listing' : 'Listings'}</span>} />
      <div className={s.page}>
        <PageHead
          icon="home_work"
          title={surface === 'agency' ? 'Listings' : 'My Listings'}
          sub={
            surface === 'agency'
              ? 'Portfolio command centre for active campaigns, open homes, and incoming offers.'
              : 'Your campaigns, open homes and incoming offers — the listings you are named on.'
          }
        >
          <Link href={`${base}/all`} className={s.btn}>
            <Icon name="format_list_bulleted" size={17} />
            <span>View All Listings ({N.format(c.total)})</span>
          </Link>
          <Link href={`${base}/new`} className={s.btnBlue}>
            <Icon name="add" size={17} />
            <span>New Listing</span>
          </Link>
        </PageHead>

        <section aria-label="Listings KPIs" className={s.kpis}>
          <Kpi icon="real_estate_agent" tone={s.toneBlue} label="Active Listings" value={N.format(c.live)}
            note={<p className={`${s.kpiNote} ${s.noteOk}`}>{[`${c.sale} Sale`, c.land ? `${c.land} Land` : null, `${c.rent} Lease`].filter(Boolean).join(' · ')}</p>}
            spark={<Spark values={o.publishedWeeks} color="var(--blue)" />} />
          <Kpi icon="gavel" tone={s.toneOk} label="Under Offer / Contract" value={N.format(c.underOffer)}
            note={<p className={s.kpiNote}>{o.offers ? `${N.format(o.offers.last30)} ${o.offers.last30 === 1 ? 'offer' : 'offers'} in 30 days` : `${N.format(c.sold)} sold`}</p>}
            spark={<Spark values={o.offers?.weeks ?? []} color="var(--ok)" />} />
          {o.views ? (
            <Kpi icon="visibility" tone={s.toneNeutral} label="Total Campaign Views" value={compact(o.views.last30)}
              note={
                <p className={`${s.kpiNote} ${weekChange === null ? s.noteMuted : weekChange >= 0 ? s.noteOk : s.noteWarn}`}>
                  {weekChange === null ? `${N.format(o.views.thisWeek)} this week` : `${weekChange >= 0 ? '+' : ''}${weekChange}% this week`}
                </p>
              }
              spark={<Spark values={o.views.days} color="var(--secondary)" />} />
          ) : (
            <Kpi icon="pending_actions" tone={s.toneNeutral} label="Awaiting Approval" value={N.format(c.pending)}
              note={<p className={s.kpiNote}>{N.format(c.draft)} drafts</p>} spark={<Spark values={[]} color="" />} />
          )}
          {/* ADR 0139: counted from the authority dates agents record — until one is recorded, an empty card, never a guess. */}
          {o.authorities.recorded ? (
            <Kpi icon="schedule" tone={s.toneWarn} label="Expiring Authorities" value={N.format(o.authorities.expiring)}
              note={
                <p className={`${s.kpiNote} ${o.authorities.expired ? s.noteWarn : s.noteMuted}`}>
                  {o.authorities.expired ? `In 14 days · ${N.format(o.authorities.expired)} expired` : 'In the next 14 days'}
                </p>
              }
              spark={<Spark values={o.authorities.weeks} color="var(--warn)" />} />
          ) : (
            <Kpi icon="schedule" tone={s.toneWarn} label="Expiring Authorities" value="—"
              note={<p className={`${s.kpiNote} ${s.noteMuted}`}>No authority dates recorded yet</p>} spark={<Spark values={[]} color="" />} />
          )}
        </section>

        <div className={s.split}>
          <div className={s.main}>
            <section className={s.card}>
              <div className={s.cardHead}>
                <h2 className={s.cardTitle}>Priority Active Campaigns</h2>
                <Link href={`${base}/all?tab=active`} className={s.link}>Open All Listings →</Link>
              </div>
              {o.priority.length ? (
                <div className={s.prioGrid}>
                  {o.priority.map((l) => (
                    <PriorityCard key={l.id} l={l} href={`${base}/${l.id}/edit?tab=overview`} />
                  ))}
                </div>
              ) : (
                <p className={s.empty}>No active campaigns. Publish a listing and it shows here, busiest first.</p>
              )}
            </section>

            <div className={s.pair}>
              <section className={s.card}>
                <h2 className={`${s.cardTitle} ${s.cardTitleSolo}`}>This Weekend&apos;s Open Homes</h2>
                {o.weekend.length ? (
                  <div className={s.rows}>
                    {o.weekend.map((w) => (
                      <Link key={`${w.listingId}-${w.startsAt.toISOString()}`} href={`${base}/${w.listingId}/edit?tab=open_homes`} className={`${s.row} ${s.rowLink}`}>
                        <div>
                          <p className={s.rowMain}>{shortAddress(w.address)}</p>
                          <p className={s.rowSub}>
                            {dayLabel(w.startsAt, tz)} {timeLabel(w.startsAt, tz)}
                            {w.kind === 'auction' ? ' · Auction' : ' · Open home'}
                          </p>
                        </div>
                        {w.agent ? <span className={s.rowAgent}>{shortName(w.agent)}</span> : null}
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className={s.empty}>
                    No open homes this weekend{o.weekendFrom ? ` (${dayLabel(o.weekendFrom, tz)} – ${dayLabel(new Date(o.weekendFrom.getTime() + 86_400_000), tz)})` : ''}.
                  </p>
                )}
              </section>

              <section className={s.card}>
                <h2 className={`${s.cardTitle} ${s.cardTitleSolo}`}>Recent Offers &amp; Applications</h2>
                {o.recentOffers.length ? (
                  <div className={s.rows}>
                    {o.recentOffers.map((r) => (
                      <Link key={r.leadId} href={`${base}/${r.listingId}/edit?tab=deal`} className={`${s.row} ${s.rowLink}`}>
                        <div>
                          <p className={s.rowMain}>
                            {r.address.split(', ')[0]}
                            {r.amount !== null ? ` · ${AUD.format(r.amount)}` : ''}
                          </p>
                          <p className={s.rowSub}>{[r.name, dayLabel(r.createdAt, tz), termsLine(r)].filter(Boolean).join(' · ')}</p>
                        </div>
                        <span className={`${s.pill} ${OFFER_STATUS[r.offerStatus].tone ?? ''}`}>{OFFER_STATUS[r.offerStatus].text}</span>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className={s.empty}>{o.offers ? 'No offers yet. Offers made on the public site land here.' : 'Offers are shown to the people allowed to read them.'}</p>
                )}
              </section>
            </div>
          </div>

          <aside className={s.rail}>
            <div className={s.railCard}>
              <div className={s.between}>
                <div className={s.railTitle}>
                  <Icon name="auto_awesome" size={17} />
                  <h2 className={s.cardTitle}>Portfolio Intelligence</h2>
                </div>
                {/* Not a model's words: every figure below is a count from the database (non-negotiable #3). */}
                <span className={`${s.pill} ${s.pGhost}`}>From your data</span>
              </div>
              <p className={s.railText}>{insight(o, lead)}</p>
              {lead ? (
                <Link href={`${base}/${lead.id}/edit?tab=overview`} className={s.railBtn}>
                  Inspect {shortAddress(lead.address).split(', ')[0]} Workspace
                </Link>
              ) : (
                <Link href={`${base}/new`} className={s.railBtn}>Add a listing</Link>
              )}
            </div>
            {surface === 'agent' ? (
              <Section fallback={null}>
                <UpcomingMeetings actor={session.actor} surface="agent" />
              </Section>
            ) : null}
          </aside>
        </div>
      </div>
    </div>
  );
}

function Kpi({ icon, tone, label, value, note, spark }: { icon: string; tone: string | undefined; label: string; value: string; note: React.ReactNode; spark: React.ReactNode }) {
  return (
    <div className={s.kpi}>
      <div className={s.kpiMain}>
        <div className={`${s.kpiIcon} ${tone ?? ''}`}>
          <Icon name={icon} size={19} />
        </div>
        <div>
          <p className={s.kpiLabel}>{label}</p>
          <p className={s.kpiValue}>{value}</p>
          {note}
        </div>
      </div>
      {spark}
    </div>
  );
}

function PriorityCard({ l, href }: { l: ListingCard; href: string }) {
  const price = priceOf(l);
  const specs = [l.bedrooms !== null ? `${l.bedrooms} Bed` : null, l.bathrooms !== null ? `${l.bathrooms} Bath` : null].filter(Boolean);
  const stats = [
    l.views !== null ? `${N.format(l.views)} views` : null,
    l.enquiries !== null ? `${N.format(l.enquiries)} ${l.enquiries === 1 ? 'enquiry' : 'enquiries'}` : null,
    l.offers !== null ? `${N.format(l.offers)} ${l.offers === 1 ? 'offer' : 'offers'}` : null,
  ].filter(Boolean);
  return (
    <Link href={href} className={s.prio}>
      <div className={s.prioTop}>
        <Thumb src={mediaUrl(l.photoKey)} alt={l.address} size={64} />
        <div className={s.grow}>
          <div className={s.between}>
            <span className={s.mono}>{[l.listingNumber, `${l.state} ${l.postcode}`].filter(Boolean).join(' · ')}</span>
            <StatusPill status={l.status} channel={l.channel} />
          </div>
          <p className={s.prioName}>{shortAddress(l.address)}</p>
          <p className={s.prioLine}>{[price.main, ...specs].join(' · ')}</p>
        </div>
      </div>
      <div className={s.prioFoot}>
        <span>{stats.join(' · ') || 'Campaign figures are shown to the people allowed to read them'}</span>
        <span className={s.prioOpen}>Open workspace →</span>
      </div>
    </Link>
  );
}

/** "Sarah W." — the design's agent column. */
function shortName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last.charAt(0)}.` : (first ?? name);
}

/** The rail's sentence, built from the counts above — the same facts in words, never a model's estimate. */
function insight(o: ListingsOverview, lead: ListingCard | undefined): React.ReactNode {
  const c = o.counts;
  if (!c.total) return 'No listings yet. Add one, or import your book from a CSV, and this fills in as the campaigns run.';
  const parts: React.ReactNode[] = [];
  if (lead) {
    const bits = [
      lead.enquiries !== null ? `${N.format(lead.enquiries)} ${lead.enquiries === 1 ? 'enquiry' : 'enquiries'}` : null,
      lead.views !== null ? `${N.format(lead.views)} views` : null,
      lead.offers ? `${N.format(lead.offers)} ${lead.offers === 1 ? 'offer' : 'offers'}` : null,
    ].filter(Boolean);
    parts.push(
      <span key="lead">
        <strong className={s.railTextStrong}>{shortAddress(lead.address)}</strong> leads your active campaigns{bits.length ? ` with ${bits.join(', ')}` : ''}.{' '}
      </span>,
    );
  }
  parts.push(
    <span key="book">
      {N.format(c.live)} {c.live === 1 ? 'listing is' : 'listings are'} live and {N.format(c.underOffer)} under offer.
      {c.pending ? ` ${N.format(c.pending)} ${c.pending === 1 ? 'is' : 'are'} waiting for approval.` : ''}
      {o.weekend.length ? ` ${o.weekend.length} open ${o.weekend.length === 1 ? 'home' : 'homes'} this weekend.` : ''}
    </span>,
  );
  return parts;
}
