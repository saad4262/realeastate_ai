import Link from 'next/link';
import type { ListingWorkspace } from '@repo/core/listings';
import { mediaUrl } from '@repo/core/media/url';
import { agoLabel, AUD, authorityPill, dayLabel, Icon, N, OFFER_STATUS, termsLine, timeLabel } from './stitch-ui';
import type { ListingTab } from './listing-page';
import s from './stitch.module.css';

type Href = (tab: ListingTab) => string;
const KIND: Record<'open' | 'private' | 'auction', string> = { open: 'Open Home', private: 'Private Viewing', auction: 'Auction' };

/**
 * The workspace's Overview tab (docs/mocks/listings/workspace.html, "Command Centre"): this listing's own counts,
 * summary, offers, sessions, what needs doing and what happened — all from listingWorkspace. A figure this person may
 * not read (views, enquiries, offers) is left out rather than shown as zero.
 */
export function WorkspaceOverview({ ws, href, buyers, surface }: { ws: ListingWorkspace; base: string; href: Href; buyers: number; surface: 'agency' | 'agent' }) {
  const c = ws.card;
  const tz = ws.timeZone;
  const photo = mediaUrl(c.photoKey);
  const next = ws.inspections.next[0];
  const leadAgent = ws.agents[0]?.name ?? 'Nobody';
  const day = c.publishedAt && (c.status === 'live' || c.status === 'under_offer') ? Math.max(1, Math.floor((Date.now() - c.publishedAt.getTime()) / 86_400_000) + 1) : null;
  const campaign =
    c.status === 'sold' ? (c.soldDate ? `Sold ${dayLabel(c.soldDate, tz)} ${c.soldDate.getFullYear()}` : 'Sold') :
    day !== null ? `Day ${N.format(day)}` :
    c.status === 'withdrawn' ? 'Withdrawn' : 'Not published yet';
  const alerts = alertsFor(ws, href, surface);

  return (
    <div className={s.main}>
      <section aria-label="Property performance KPIs" className={s.wsKpis}>
        {ws.views ? (
          <WsKpi label="Campaign views" value={N.format(ws.views.total)} note={`${N.format(ws.views.thisWeek)} this week`} tone={s.noteOk} />
        ) : (
          <WsKpi label="Matching buyers" value={N.format(buyers)} note="Briefs that fit this listing" tone={s.noteBlue} />
        )}
        {ws.enquiries ? (
          <WsKpi label="Enquiries" value={N.format(ws.enquiries.total)} note={ws.enquiries.fresh ? `${N.format(ws.enquiries.fresh)} not replied to` : 'All replied to'} tone={s.noteBlue} />
        ) : null}
        <WsKpi
          label="Inspections"
          value={N.format(ws.inspections.upcoming + ws.inspections.past)}
          note={next ? `Next ${dayLabel(next.startsAt, tz)}` : 'None booked'}
        />
        {ws.offers ? (
          <WsKpi label="Offers received" value={N.format(ws.offers.total)} note={ws.offers.top !== null ? `Top offer ${AUD.format(ws.offers.top)}` : 'None yet'} tone={s.noteWarn} />
        ) : null}
      </section>

      <section className={s.card}>
        <div className={s.cardHead}>
          <h2 className={s.cardTitle}>Property Summary &amp; Campaign Status</h2>
          <Link href={href('details')} className={s.linkSm}>Full property specs →</Link>
        </div>
        <div className={s.summary}>
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- the media host's URL
            <img src={photo} alt={c.address} className={s.summaryPhoto} />
          ) : (
            <Link href={href('photos')} className={`${s.summaryPhoto} ${s.thumbEmpty}`} style={{ textDecoration: 'none', flexDirection: 'column', gap: 4 }}>
              <Icon name="add_photo_alternate" size={26} />
              <span className={s.small}>Add photos</span>
            </Link>
          )}
          <div className={s.summaryText}>
            <p className={s.p}>{clip(ws.description) ?? c.headline ?? 'No description yet. Write one on Property Details.'}</p>
            <div className={s.facts}>
              <Fact label="Listing Agent" value={leadAgent} />
              <Fact label="Responsible Team" value={ws.team ?? 'No team'} />
              <Fact label="Campaign Day" value={campaign} />
            </div>
          </div>
        </div>
      </section>

      <div className={s.pair}>
        <section className={s.card}>
          <div className={s.cardHead}>
            <h2 className={s.cardTitle}>Offers &amp; Negotiation Status</h2>
            <Link href={href('deal')} className={s.linkSm}>Manage offers →</Link>
          </div>
          {ws.offers?.latest.length ? (
            <div className={s.boxes}>
              {ws.offers.latest.map((o) => (
                <div key={o.leadId} className={s.box}>
                  <div>
                    <p className={s.rowMain}>
                      {o.amount !== null ? `${AUD.format(o.amount)} · ` : ''}
                      {o.name}
                    </p>
                    <p className={s.rowSub}>
                      {[`Received ${dayLabel(o.createdAt, tz)}`, termsLine(o), o.offerStatus === 'countered' && o.counterAmount !== null ? `Countered at ${AUD.format(o.counterAmount)}` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <span className={`${s.pill} ${OFFER_STATUS[o.offerStatus].tone}`}>{OFFER_STATUS[o.offerStatus].text}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className={s.empty}>{ws.offers ? 'No offers yet.' : 'Offers are shown to the people allowed to read them.'}</p>
          )}
        </section>

        <section className={s.card}>
          <div className={s.cardHead}>
            <h2 className={s.cardTitle}>Upcoming Inspections</h2>
            <Link href={href('open_homes')} className={s.linkSm}>All sessions →</Link>
          </div>
          {ws.inspections.next.length ? (
            <div className={s.boxes}>
              {ws.inspections.next.map((i) => (
                <div key={i.id} className={s.box}>
                  <div>
                    <p className={s.rowMain}>
                      {KIND[i.kind]} · {dayLabel(i.startsAt, tz)}
                    </p>
                    <p className={s.rowSub}>
                      {timeLabel(i.startsAt, tz)} – {timeLabel(i.endsAt, tz)} · {leadAgent}
                    </p>
                  </div>
                  <span className={`${s.pill} ${i.kind === 'auction' ? s.pWarn : i.kind === 'open' ? s.pBlue : s.pNeutral}`}>{i.kind === 'open' ? 'Open' : i.kind === 'auction' ? 'Auction' : 'Private'}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className={s.empty}>No inspections booked. Add open homes or an auction time on Inspections &amp; Auction.</p>
          )}
        </section>
      </div>

      <div className={s.pair}>
        <section className={s.card}>
          <h2 className={`${s.cardTitle} ${s.cardTitleSolo}`}>Important Alerts &amp; Upcoming Tasks</h2>
          <div className={s.boxes}>
            {alerts.warn ? (
              <div className={s.alertWarn}>
                <strong>{alerts.warn.title}</strong> {alerts.warn.text}
              </div>
            ) : null}
            {alerts.tasks.map((t) => (
              <Link key={t.text} href={t.href} className={`${s.box} ${s.boxSm} ${s.rowLink}`}>
                <span>{t.text}</span>
                <span className={`${s.due} ${t.bad ? s.dueBad : ''}`}>{t.go}</span>
              </Link>
            ))}
            {!alerts.warn && !alerts.tasks.length ? <p className={s.empty}>Nothing needs attention on this listing.</p> : null}
          </div>
        </section>

        <section className={s.card}>
          <div className={s.cardHead}>
            <h2 className={s.cardTitle}>Recent Activity</h2>
            <Link href={href('activity')} className={s.linkSm}>Full history →</Link>
          </div>
          {ws.activity.length ? (
            <div className={s.rows}>
              {ws.activity.map((e, i) => (
                <div key={`${e.at.toISOString()}-${i}`} className={s.row}>
                  <span>{e.text}</span>
                  <span className={s.rowSub} style={{ whiteSpace: 'nowrap' }}>{agoLabel(e.at, tz)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className={s.empty}>Nothing has happened on this listing yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}

/** The persistent rail: the listing in a sentence (from its counts, never a model's) and who owns it. */
export function WorkspaceRail({ ws, href, leadsHref }: { ws: ListingWorkspace; href: Href; leadsHref: string }) {
  const tz = ws.timeZone;
  const c = ws.card;
  const facts = [
    ws.enquiries ? `${N.format(ws.enquiries.total)} ${ws.enquiries.total === 1 ? 'enquiry' : 'enquiries'}` : null,
    `${N.format(ws.inspections.upcoming + ws.inspections.past)} ${ws.inspections.upcoming + ws.inspections.past === 1 ? 'inspection' : 'inspections'}`,
    ws.views ? `${N.format(ws.views.total)} views` : null,
  ].filter(Boolean);
  const links: { text: string; go: string; href: string }[] = [];
  if (ws.enquiries?.fresh) links.push({ text: `${N.format(ws.enquiries.fresh)} ${ws.enquiries.fresh === 1 ? 'enquiry' : 'enquiries'} not replied to`, go: 'View leads →', href: leadsHref });
  if (ws.offers?.top) links.push({ text: `Review the ${AUD.format(ws.offers.top)} offer`, go: 'Open offers →', href: href('deal') });
  if (!ws.photoCount) links.push({ text: 'No photos on this listing', go: 'Photos →', href: href('photos') });
  else if (!ws.inspections.upcoming && (c.status === 'live' || c.status === 'under_offer')) links.push({ text: 'No upcoming inspections', go: 'Schedule →', href: href('open_homes') });
  const co = ws.agents.slice(1).map((a) => a.name).join(', ');

  return (
    <aside aria-label="Listing summary" className={s.rail}>
      <div className={`${s.railCard} ${s.railCardTall}`}>
        <div className={s.between}>
          <div className={s.railTitle}>
            <Icon name="auto_awesome" size={17} />
            <h2 className={s.cardTitle}>Property Summary</h2>
          </div>
          <span className={`${s.pill} ${s.pGhost}`}>From your data</span>
        </div>
        <p className={`${s.railText} ${s.railTextStrong}`}>
          This listing has {facts.join(', ')}.{' '}
          {ws.offers ? (ws.offers.total ? `${N.format(ws.offers.total)} ${ws.offers.total === 1 ? 'offer has' : 'offers have'} been received.` : 'No offers yet.') : ''}
        </p>
        {links.length ? (
          <>
            <p className={s.railNote}>What to look at next, from this listing&apos;s activity:</p>
            <div className={s.railLinks}>
              {links.map((l) => (
                <Link key={l.text} href={l.href} className={s.railLink}>
                  <span>{l.text}</span>
                  <span className={s.railLinkGo}>{l.go}</span>
                </Link>
              ))}
            </div>
          </>
        ) : null}
      </div>

      <div className={s.ownCard}>
        <p className={s.ownKicker}>Listing Ownership</p>
        <div className={s.ownRow}>
          <span>Assigned agent</span>
          <span>{ws.agents[0]?.name ?? 'Nobody'}</span>
        </div>
        {co ? (
          <div className={s.ownRow}>
            <span>Co-agent</span>
            <span>{co}</span>
          </div>
        ) : null}
        {ws.authority ? (
          <div className={s.ownRow}>
            <span>Authority</span>
            <span>{authorityPill(ws.authority).text.replace(/^Authority /, '')}</span>
          </div>
        ) : null}
        {ws.team ? (
          <div className={s.ownRow}>
            <span>Team</span>
            <span>{ws.team}</span>
          </div>
        ) : null}
        {ws.updatedAt ? (
          <div className={s.ownRow}>
            <span>Last updated</span>
            <span>{agoLabel(ws.updatedAt, tz)}</span>
          </div>
        ) : null}
      </div>
    </aside>
  );
}

function WsKpi({ label, value, note, tone }: { label: string; value: string; note: string; tone?: string }) {
  return (
    <div className={s.wsKpi}>
      <p className={s.wsKpiLabel}>{label}</p>
      <p className={s.wsKpiValue}>{value}</p>
      <p className={`${s.wsKpiNote} ${tone ?? ''}`}>{note}</p>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className={s.fact}>
      <p className={s.factLabel}>{label}</p>
      <p className={s.factValue}>{value}</p>
    </div>
  );
}

function clip(text: string | null): string | null {
  const t = text?.trim();
  if (!t) return null;
  return t.length > 320 ? `${t.slice(0, 317).trimEnd()}…` : t;
}

/** What needs doing, from the listing's own state — never a guess about a document it does not have. */
function alertsFor(ws: ListingWorkspace, href: Href, surface: 'agency' | 'agent') {
  const c = ws.card;
  const warn =
    c.status === 'pending' ? { title: 'Waiting for approval:', text: 'an owner or admin publishes it, or sends it back.' } :
    c.status === 'draft' ? { title: 'Draft:', text: 'not on the public site until it is published.' } :
    c.status === 'withdrawn' ? { title: 'Withdrawn:', text: 'off the public site.' } : null;
  const tasks: { text: string; go: string; href: string; bad?: boolean }[] = [];
  // ADR 0139: the authority, from its dates in the agency's clock — only once one is recorded.
  const a = ws.authority;
  const onMarket = c.status !== 'sold' && c.status !== 'withdrawn';
  if (onMarket && a?.status === 'signed' && a.daysLeft !== null && a.daysLeft <= 14) {
    tasks.push({ text: a.daysLeft < 0 ? 'The selling authority has expired' : `Authority expires in ${N.format(a.daysLeft)} ${a.daysLeft === 1 ? 'day' : 'days'}`, go: 'Renew →', href: href('details'), bad: a.daysLeft < 0 });
  } else if (onMarket && a?.status === 'pending') {
    tasks.push({ text: 'The selling authority is not signed yet', go: 'Authority →', href: href('agency') });
  }
  if (ws.enquiries?.fresh) tasks.push({ text: `Reply to ${N.format(ws.enquiries.fresh)} new ${ws.enquiries.fresh === 1 ? 'enquiry' : 'enquiries'}`, go: 'Leads →', href: surface === 'agency' ? '/leads' : '/my-leads' });
  if (!ws.photoCount) tasks.push({ text: 'Add photos', go: 'Missing', href: href('photos'), bad: true });
  if (!ws.description?.trim()) tasks.push({ text: 'Write a description', go: 'Missing', href: href('details'), bad: true });
  if (!ws.inspections.upcoming && (c.status === 'live' || c.status === 'under_offer')) tasks.push({ text: 'Book the next open home', go: 'Schedule →', href: href('open_homes') });
  return { warn, tasks };
}
