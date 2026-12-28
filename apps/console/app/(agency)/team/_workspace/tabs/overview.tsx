import Link from 'next/link';
import {
  listMemberTasks,
  loadMemberListings,
  roleMatrix,
  TASK_STATUS_LABELS,
  type MemberProfile,
} from '@repo/core/team-workspace';
import type { Actor, MembershipRole } from '@repo/core/permissions';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';
import { getConsoleDb } from '../../../../../lib/db';
import { roleLabel } from '../../member-table';
import { Card, day, money, Stat, StatusPill } from './ui';

function accessLine(role: MembershipRole, mfa: boolean): string {
  const rows = roleMatrix(role);
  const leads = rows.find((r) => r.key === 'leads')?.scope ?? 'Hidden';
  const publish = rows.find((r) => r.key === 'listings')?.cells.approve;
  return `Role: ${roleLabel(role)} · Data scope: ${leads} · MFA: ${mfa ? 'Enabled' : 'Not set up'} · Can publish listings: ${publish === 'All' || publish === 'Yes' ? 'Yes' : 'No (an admin approves)'}`;
}

/** What to look at next, from the figures (SQL), not a model. */
function coaching(m: MemberProfile): string[] {
  const out: string[] = [];
  if (m.kind === 'agent') {
    if (m.figures.hotLeads)
      out.push(
        `${m.figures.hotLeads} hot lead${m.figures.hotLeads === 1 ? '' : 's'} (an offer or qualified) to follow up.`,
      );
    if (m.figures.underOffer)
      out.push(
        `${m.figures.underOffer} listing${m.figures.underOffer === 1 ? ' is' : 's are'} under offer.`,
      );
    if (!m.profile.licenceNumber)
      out.push('No licence number recorded — ask them to complete their profile.');
    if (!m.security.mfaEnabled) out.push('Two-factor sign-in is not set up on this account.');
  } else {
    if (m.figures.openTasks)
      out.push(
        `${m.figures.openTasks} open responsibilit${m.figures.openTasks === 1 ? 'y' : 'ies'}.`,
      );
    if (!m.security.mfaEnabled) out.push('Two-factor sign-in is not set up on this account.');
  }
  return out.length ? out : ['Nothing needs attention right now.'];
}

export async function OverviewTab({ actor, m }: { actor: Actor; m: MemberProfile }) {
  const base = `/team/${m.kind === 'staff' ? 'staff' : 'agents'}/${m.userId}`;
  if (m.kind === 'staff') {
    const tasks = (await listMemberTasks(getConsoleDb(), actor, m.userId)).filter(
      (t) => t.status === 'open' || t.status === 'in_progress',
    );
    return (
      <div className={w.cols}>
        <div className={w.stack}>
          <Card
            title="Assigned Responsibilities"
            aside={
              <Link href={`${base}/responsibilities`} className={w.link}>
                All →
              </Link>
            }
            flush
          >
            {tasks.length ? (
              <div className={w.list} style={{ margin: '0 16px 16px' }}>
                {tasks.slice(0, 5).map((t) => (
                  <div key={t.id} className={w.listRow}>
                    <span>
                      {t.title}
                      {t.listing ? (
                        <span className={w.muted} style={{ display: 'block' }}>
                          {t.listing.label}
                        </span>
                      ) : null}
                    </span>
                    <span className={t.status === 'in_progress' ? f.pillBlue : f.pillWarn}>
                      {t.dueAt ? `Due ${day(t.dueAt)}` : TASK_STATUS_LABELS[t.status]}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className={w.empty}>
                Nothing assigned. Give a task from the Responsibilities tab.
              </p>
            )}
          </Card>
          <Card title="Access & Permissions Summary">
            <p className={w.insightText}>{accessLine(m.role, m.security.mfaEnabled)}</p>
          </Card>
        </div>
        <Card title="Workload">
          {coaching(m).map((c) => (
            <p key={c} className={w.insightText}>
              {c}
            </p>
          ))}
        </Card>
      </div>
    );
  }
  const listings = await loadMemberListings(getConsoleDb(), actor, m.userId);
  const licence = m.profile.licenceExpiry
    ? new Date(m.profile.licenceExpiry) < new Date()
      ? 'Expired'
      : 'Current'
    : m.profile.licenceNumber
      ? 'Recorded'
      : 'Pending';
  return (
    <>
      <section className={w.stats}>
        <Stat
          icon="real_estate_agent"
          label="Assigned Listings"
          value={m.figures.activeListings}
          note={`${m.figures.underOffer} under offer`}
        />
        <Stat
          icon="trending_up"
          tone="ok"
          label="Active Opportunities"
          value={m.figures.openLeads}
          note={`${m.figures.hotLeads} hot`}
        />
        <Stat
          icon="payments"
          tone="muted"
          label="Sales Volume (this quarter)"
          value={money(m.figures.quarterVolume)}
          note={`${m.figures.soldLast90} sold in 90 days`}
        />
        <Stat
          icon="verified"
          tone="warn"
          label="Licence Status"
          value={licence}
          note={m.profile.licenceNumber ? `#${m.profile.licenceNumber}` : 'No licence number yet'}
        />
      </section>
      <div className={w.cols}>
        <div className={w.stack}>
          <Card
            title="Assigned Listings & Active Opportunities"
            aside={
              <Link href={`${base}/listings`} className={w.link}>
                All listings →
              </Link>
            }
            flush
          >
            {listings.rows.length ? (
              <div className={w.list} style={{ margin: '0 16px 16px' }}>
                {listings.rows.slice(0, 4).map((l) => (
                  <div key={l.listingId} className={w.listRow}>
                    <span>
                      <Link href={`/live-listings/${l.listingId}/edit?tab=overview`} className={w.name}>
                        {l.address}
                      </Link>
                      {l.number ? <span className={w.mono}> ({l.number})</span> : null}
                      <span className={w.muted} style={{ display: 'block' }}>
                        {[
                          l.priceDisplay,
                          l.offers ? `${l.offers} offer${l.offers === 1 ? '' : 's'}` : null,
                          `${l.enquiries} enquiries`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <StatusPill status={l.status} />
                  </div>
                ))}
              </div>
            ) : (
              <p className={w.empty}>No listings yet.</p>
            )}
          </Card>
          <Card title="Access & Permissions Summary">
            <p className={w.insightText}>{accessLine(m.role, m.security.mfaEnabled)}</p>
          </Card>
        </div>
        <Card
          title="Performance & Coaching"
          sub="From their listings, leads and sign-in — no AI guesswork."
        >
          {coaching(m).map((c) => (
            <p key={c} className={w.insightText}>
              {c}
            </p>
          ))}
        </Card>
      </div>
    </>
  );
}
