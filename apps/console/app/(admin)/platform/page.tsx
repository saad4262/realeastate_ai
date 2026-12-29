import { cache } from 'react';
import { Section } from '@/components/section';
import Link from 'next/link';
import { LocalTime } from '@repo/ui';
import type { Actor } from '@repo/core/permissions';
import { insightSentence, listAgencies, ONLINE_MINUTES, pct, platformAttention, platformIntelligence, platformPeople, platformTotals, siteInsights, type PlatformIntelligence } from '@repo/core/platform';
import { AgencyTable, BarList, ColumnChart, LastSeen, Stat, StatusBadge } from '@/components/admin/tables';
import styles from '@/components/admin/admin.module.css';
import os from '@/components/admin/os.module.css';
import { Stamp } from '@/components/admin/os-time';
import { SkeletonBar } from '@/components/page-skeleton';
import { getConsoleDb } from '@/lib/db';
import { recordPlatformView, requirePlatformAdmin } from '@/lib/require-platform-admin';

const WEEK = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Sydney' });

/** Two sections read the site figures (the stats row and the interest bars); one statement set per request. */
const loadSite = cache((admin: Actor) => siteInsights(getConsoleDb(), admin, 30));

/**
 * The admin home: the platform in numbers, what needs attention, leads per week, where visitors look, newest agencies.
 *
 * The heading paints as soon as the view is recorded; every section below streams in on its own.
 * It used to wait for all fourteen statements behind one Promise.all, so the screen stayed on the
 * skeleton until the slowest had answered — and showed nothing at all if the function was cut off first.
 */
export default async function PlatformHomePage() {
  const { admin } = await requirePlatformAdmin();
  await recordPlatformView(admin, 'overview');

  return (
    <div className={os.page}>
      <div className={os.pageHead}>
        <div>
          <div className={os.headCrumbs}>
            <span>LocalAgentHub Admin</span>
            <span aria-hidden>/</span>
            <span className={os.crumbHere}>Platform Intelligence</span>
          </div>
          <h1 className={os.h1}>Platform Intelligence</h1>
          <p className={os.lede}>Global platform overview · Every figure is live from the platform’s own records</p>
        </div>
        <div className={os.actions}>
          <span className={os.period}>Period: Last 30 Days</span>
          <Link href="/users" className={os.btnPrimary}>
            <span className={os.icon} aria-hidden>person_search</span>
            <span>Explore Search Users</span>
          </Link>
        </div>
      </div>

      <Section fallback={<SectionSkeleton height={540} />}>
        <IntelligenceSection admin={admin} />
      </Section>

      <div className={os.headCrumbs} style={{ marginTop: 8 }}>
        <span className={os.crumbHere}>Platform operations</span>
      </div>
      <div className={styles.wrap}>
        <Section fallback={<SectionSkeleton height={560} />}>
          <PeopleSection admin={admin} />
        </Section>

        <Section fallback={<SectionSkeleton height={74} />}>
          <StatsSection admin={admin} />
        </Section>

        <Section fallback={<SectionSkeleton height={260} />}>
          <AttentionSection admin={admin} />
        </Section>

        <Section fallback={<SectionSkeleton height={260} />}>
          <InterestSection admin={admin} />
        </Section>

        <Section fallback={<SectionSkeleton height={320} />}>
          <NewestAgenciesSection admin={admin} />
        </Section>
      </div>
    </div>
  );
}

const fmt = (v: number) => v.toLocaleString('en-AU');
/** The design's "426k", "18.6k". */
const short = (v: number) => (v >= 1000 ? `${+(v / 1000).toFixed(v >= 100_000 ? 0 : 1)}k` : String(v));
const signed = (v: number | null) => (v === null ? null : `${v >= 0 ? '+' : ''}${v}%`);

const FEED_ICON: Record<PlatformIntelligence['recent'][number]['kind'], { icon: string; tone: string }> = {
  user: { icon: 'person_add', tone: os.blue! },
  agency: { icon: 'corporate_fare', tone: os.good! },
  alert: { icon: 'notifications_active', tone: os.muted! },
  enquiry: { icon: 'mail', tone: os.good! },
};

async function IntelligenceSection({ admin }: { admin: Actor }) {
  const pi = await platformIntelligence(getConsoleDb(), admin);
  const ps = pi.publicSearch;
  const signedInShare = pct(ps.signedInVisitors30d, ps.visitors30d);
  const i = pi.insights;
  return (
    <>
      <div className={os.split3}>
        <section className={os.cardSplit}>
          <div className={os.cardHead}>
            <div>
              <span className={os.eyebrow}>Business Platform</span>
              <h2 className={os.titleUnder}>Agency Platform</h2>
            </div>
            <Link href="/agencies" className={os.link}>Directory →</Link>
          </div>
          <div className={os.g2}>
            <div className={os.tile}>
              <span className={os.tileLabel}>Agencies</span>
              <span className={os.tileValue}>{fmt(pi.agencies.total)}</span>
              <span className={`${os.tileFoot} ${os.good}`}>
                {pi.agencies.growth30d === null ? 'No data yet' : `${signed(pi.agencies.growth30d)} this month`}
              </span>
            </div>
            <div className={os.tile}>
              <span className={os.tileLabel}>Agency Accounts Users</span>
              <span className={os.tileValue}>{fmt(pi.agencies.agencyUsers)}</span>
              <span className={os.tileFoot}>{fmt(pi.agencies.agents)} Agents · {fmt(pi.agencies.staff)} Staff</span>
            </div>
          </div>
          <p className={os.note}>
            Agency accounts are isolated from public property seeker profiles; data connects only via listings, saved-search alerts and the enquiries
            seekers choose to send.
          </p>
        </section>

        <section className={`${os.cardSplit} ${os.span2}`}>
          <div className={os.cardHead}>
            <div>
              <span className={os.eyebrow}>Public Consumer Platform</span>
              <h2 className={os.titleUnder}>Public Property Search</h2>
            </div>
            <Link href="/users" className={os.link}>View Master Directory →</Link>
          </div>
          <div className={os.g4}>
            <div className={os.tile}>
              <span className={os.tileLabel}>Monthly Visitors</span>
              <span className={os.tileValue}>{fmt(ps.visitors30d)}</span>
              <span className={`${os.tileFoot} ${os.good}`}>Pseudonymous + Reg</span>
            </div>
            <div className={os.tile}>
              <span className={os.tileLabel}>Registered Search Users</span>
              <span className={os.tileValue}>{fmt(ps.registeredUsers)}</span>
              <span className={`${os.tileFoot} ${os.blue}`}>{signedInShare === null ? 'No data yet' : `${signedInShare}% registered`}</span>
            </div>
            <div className={os.tile}>
              <span className={os.tileLabel}>Active Visitors Today</span>
              <span className={os.tileValue}>{fmt(ps.activeToday)}</span>
              <span className={`${os.tileFoot} ${os.good}`}>{fmt(ps.onlineNow)} online now</span>
            </div>
            <div className={os.tile}>
              <span className={os.tileLabel}>Property Enquiries Today</span>
              <span className={os.tileValue}>{fmt(ps.enquiriesToday)}</span>
              <span className={`${os.tileFoot} ${os.good}`}>Sent to agencies</span>
            </div>
          </div>
          <div className={os.statRow}>
            <div className={os.miniStat}><span>Property Views</span><span className={os.miniValue}>{short(ps.views30d)}</span></div>
            <div className={os.miniStat}><span>Property Saves</span><span className={os.miniValue}>{short(ps.saves30d)}</span></div>
            <div className={os.miniStat}><span>Search Alerts</span><span className={os.miniValue}>{short(ps.activeAlerts)}</span></div>
            {/* The platform does not grade enquiries, so none is "qualified". */}
            <div className={os.miniStat}><span>Qualified Enquiries</span><span className={`${os.miniValue} ${os.muted}`}>No data yet</span></div>
          </div>
        </section>
      </div>

      <div className={os.split3}>
        <section className={`${os.cardCol} ${os.span2}`} style={{ gap: 16 }}>
          <div className={os.cardHead}>
            <div className={os.actions}>
              <span className={`${os.icon} ${os.blue}`} style={{ fontSize: 18 }} aria-hidden>auto_awesome</span>
              <h2 className={os.title}>AI Platform Insights</h2>
            </div>
            <span className={os.pillBlue}>Aggregated &amp; Authorised Data Only</span>
          </div>
          <div className={os.insight}>{insightSentence(i)}</div>
          <div className={os.cols3}>
            <div className={os.panelLine}>
              <span className={os.tileLabel}>Top Demand Segment</span>
              <span className={os.strong} style={{ display: 'block', marginTop: 2 }}>{i.topSuburb ? i.topSuburb.suburb : 'No data yet'}</span>
              <span className={`${os.tileFoot} ${i.topSuburb?.change !== null && (i.topSuburb?.change ?? 0) < 0 ? os.warn : os.good}`}>
                {i.topSuburb ? (i.topSuburb.change === null ? `${fmt(i.topSuburb.searches)} searches` : `${signed(i.topSuburb.change)} search volume`) : 'No data yet'}
              </span>
            </div>
            <div className={os.panelLine}>
              <span className={os.tileLabel}>Saved-Property Momentum</span>
              <span className={os.strong} style={{ display: 'block', marginTop: 2 }}>
                {fmt(i.saves.now)} saves{i.saves.change === null ? '' : ` (${signed(i.saves.change)} MoM)`}
              </span>
              <span className={`${os.tileFoot} ${os.blue}`}>{fmt(i.saves.activeAlerts)} active alerts</span>
            </div>
            <div className={os.panelLine}>
              <span className={os.tileLabel}>Conversion Watch</span>
              <span className={os.strong} style={{ display: 'block', marginTop: 2 }}>Listing views → enquiries</span>
              <span className={`${os.tileFoot} ${i.conversion.now !== null && i.conversion.before !== null && i.conversion.now < i.conversion.before ? os.warn : os.good}`}>
                {i.conversion.now === null ? 'No data yet' : `${i.conversion.now}% enquiry conversion${i.conversion.before === null ? '' : ` (was ${i.conversion.before}%)`}`}
              </span>
            </div>
          </div>
        </section>

        <section id="live-activity" className={os.cardCol}>
          <div className={os.cardHead}>
            <h2 className={os.title}>Recent Activity</h2>
            <span className={`${os.tileLabel}`}>Live feed</span>
          </div>
          {pi.recent.length === 0 ? (
            <p className={os.empty}>No data yet.</p>
          ) : (
            <div className={os.feed}>
              {pi.recent.map((r, k) => (
                <div key={k} className={os.feedRow}>
                  <div className={os.feedMain}>
                    <span className={`${os.icon} ${FEED_ICON[r.kind].tone}`} aria-hidden>{FEED_ICON[r.kind].icon}</span>
                    <div>
                      <p className={os.feedTitle}>{r.href ? <Link href={r.href}>{r.title}</Link> : r.title}</p>
                      <p className={os.feedSub}>{r.detail}</p>
                    </div>
                  </div>
                  <span className={os.feedTime}><Stamp at={r.at} style="ago" /></span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function SectionSkeleton({ height }: { height: number }) {
  return <SkeletonBar height={height} radius="0.75rem" />;
}

async function PeopleSection({ admin }: { admin: Actor }) {
  const people = await platformPeople(getConsoleDb(), admin);
  return (
    <>
      <div className={styles.peopleGrid}>
        <Link href="/agencies" className={styles.peopleCard}>
          <span className={styles.statLabel}>Agencies</span>
          <span className={styles.statValue}>{people.agencies.total.toLocaleString('en-AU')}</span>
          <span className={styles.statOnline}>{people.agencies.online} online</span>
          <span className={styles.muted}>{people.agencies.suspended} suspended</span>
        </Link>
        <Link href="/agents" className={styles.peopleCard}>
          <span className={styles.statLabel}>Agents</span>
          <span className={styles.statValue}>{people.agents.total.toLocaleString('en-AU')}</span>
          <span className={styles.statOnline}>{people.agents.online} online</span>
          <span className={styles.muted}>{people.agents.blocked} blocked</span>
        </Link>
        <Link href="/users" className={styles.peopleCard}>
          <span className={styles.statLabel}>Users</span>
          <span className={styles.statValue}>{people.users.total.toLocaleString('en-AU')}</span>
          <span className={styles.statOnline}>{people.users.online} online</span>
          <span className={styles.muted}>{people.users.blocked} blocked</span>
        </Link>
        <Link href="/users/visitors" className={styles.peopleCard}>
          <span className={styles.statLabel}>Visitors (not signed in)</span>
          <span className={styles.statValue}>{people.visitors.total.toLocaleString('en-AU')}</span>
          <span className={styles.statOnline}>{people.visitors.online} online</span>
          <span className={styles.muted}>{people.visitors.joined} became users</span>
        </Link>
        <Link href="/emails" className={styles.peopleCard}>
          <span className={styles.statLabel}>Email</span>
          <span className={styles.h2}>Write to everyone →</span>
          <span className={styles.muted}>agencies, agents or users</span>
        </Link>
      </div>

      <div className={styles.grid2}>
        <section className={styles.card}>
          <div className={styles.cardBody}>
            <h2 className={styles.h2}>Online now</h2>
            <p className={styles.sub}>Seen in the last {ONLINE_MINUTES} minutes.</p>
          </div>
          {people.onlineNow.length === 0 ? (
            <p className={styles.empty}>Nobody right now.</p>
          ) : (
            <ul className={styles.attention}>
              {people.onlineNow.map((p) => (
                <li key={p.userId}>
                  <span className={styles.online}>{p.kind === 'member' ? 'Agent' : 'User'}</span>
                  <Link href={p.kind === 'member' && p.agencyId ? `/agencies/${p.agencyId}/agents/${p.userId}` : `/users/${p.userId}`}>{p.name}</Link>
                  <span className={styles.muted}>{p.agencyName ? `${p.agencyName}${p.role ? ` · ${p.role}` : ''}` : p.email}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={styles.card}>
          <div className={styles.cardBody}>
            <h2 className={styles.h2}>New members</h2>
          </div>
          {people.recentMembers.length === 0 ? (
            <p className={styles.empty}>None yet.</p>
          ) : (
            <table className={styles.table}>
              <tbody>
                {people.recentMembers.map((m) => (
                  <tr key={`${m.agencyId}-${m.userId}`}>
                    <td>
                      <Link className={styles.name} href={`/agencies/${m.agencyId}/agents/${m.userId}`}>{m.name}</Link>
                      <div className={styles.muted}>{m.role} · {m.agencyName}</div>
                    </td>
                    <td data-label="Joined"><LocalTime iso={m.joinedAt.toISOString()} style="date" /></td>
                    <td data-label="Last seen"><LastSeen at={m.lastSeenAt} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <div className={styles.grid2}>
        <section className={styles.card}>
          <div className={styles.cardBody}>
            <h2 className={styles.h2}>New agencies</h2>
          </div>
          {people.recentAgencies.length === 0 ? (
            <p className={styles.empty}>None yet.</p>
          ) : (
            <table className={styles.table}>
              <tbody>
                {people.recentAgencies.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <Link className={styles.name} href={`/agencies/${a.id}`}>{a.name}</Link>
                      <div className={styles.muted}>{a.owner ?? 'No owner'}</div>
                    </td>
                    <td data-label="Status"><StatusBadge status={a.status} /></td>
                    <td data-label="Joined"><LocalTime iso={a.createdAt.toISOString()} style="date" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className={styles.card}>
          <div className={styles.cardBody}>
            <h2 className={styles.h2}>New users</h2>
          </div>
          {people.recentUsers.length === 0 ? (
            <p className={styles.empty}>None yet.</p>
          ) : (
            <table className={styles.table}>
              <tbody>
                {people.recentUsers.map((u) => (
                  <tr key={u.userId}>
                    <td>
                      <Link className={styles.name} href={`/users/${u.userId}`}>{u.name}</Link>
                      {u.blocked ? <> <span className={styles.badgeBad}>Blocked</span></> : null}
                      <div className={styles.muted}>{u.email}</div>
                    </td>
                    <td data-label="Joined"><LocalTime iso={u.createdAt.toISOString()} style="date" /></td>
                    <td data-label="Last seen"><LastSeen at={u.lastSeenAt} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}

async function StatsSection({ admin }: { admin: Actor }) {
  const [totals, site] = await Promise.all([platformTotals(getConsoleDb(), admin), loadSite(admin)]);
  return (
    <div className={styles.stats}>
      <Stat label="Live listings" value={totals.liveListings} />
      <Stat label="Leads (7 days)" value={totals.leads7d} />
      <Stat label="Leads (30 days)" value={totals.leads30d} />
      <Stat label="Meetings next 7 days" value={totals.meetingsNext7d} />
      <Stat label="Site searches (30 days)" value={site.totals.searches + site.totals.guideSearches} />
    </div>
  );
}

async function AttentionSection({ admin }: { admin: Actor }) {
  const { attention, weeklyLeads } = await platformAttention(getConsoleDb(), admin);
  const nothingNeedsYou =
    attention.trialsEnding.length === 0 && attention.suspended.length === 0 && attention.failedMail.length === 0 && attention.blockedMembers === 0;
  return (
    <div className={styles.grid2}>
      <section className={styles.card}>
        <div className={styles.cardBody}>
          <h2 className={styles.h2}>Needs your attention</h2>
        </div>
        {nothingNeedsYou ? (
          <p className={styles.empty}>Nothing — no trial ending in the next 14 days, nothing suspended, no failed email today.</p>
        ) : (
          <ul className={styles.attention}>
            {attention.trialsEnding.map((a) => (
              <li key={`t-${a.agencyId}`}>
                <span className={styles.badgeWarn}>Trial ends</span>
                <Link href={`/agencies/${a.agencyId}`}>{a.name}</Link>
                <span className={styles.muted}><LocalTime iso={a.trialEndsAt.toISOString()} style="date" /></span>
              </li>
            ))}
            {attention.suspended.map((a) => (
              <li key={`s-${a.agencyId}`}>
                <span className={styles.badgeBad}>Suspended</span>
                <Link href={`/agencies/${a.agencyId}`}>{a.name}</Link>
                {a.reason ? <span className={styles.muted}>{a.reason}</span> : null}
              </li>
            ))}
            {attention.failedMail.map((a) => (
              <li key={`f-${a.agencyId}`}>
                <span className={styles.badgeBad}>{a.failed} failed {a.failed === 1 ? 'email' : 'emails'} today</span>
                <Link href={`/agencies/${a.agencyId}/emails?days=7`}>{a.name}</Link>
              </li>
            ))}
            {attention.blockedMembers > 0 ? (
              <li>
                <span className={styles.badge}>{attention.blockedMembers} blocked {attention.blockedMembers === 1 ? 'member' : 'members'}</span>
                <Link href="/agents">See agents</Link>
              </li>
            ) : null}
          </ul>
        )}
      </section>

      <section className={styles.card}>
        <div className={styles.cardBody}>
          <h2 className={styles.h2}>Leads per week</h2>
          <p className={styles.sub}>Every agency, the last 12 weeks.</p>
        </div>
        <ColumnChart
          label="Leads per week, last 12 weeks"
          points={weeklyLeads.map((w) => ({
            key: w.weekStart.toISOString(),
            tick: WEEK.format(w.weekStart),
            title: `Week of ${WEEK.format(w.weekStart)}`,
            value: w.leads,
          }))}
        />
      </section>
    </div>
  );
}

async function InterestSection({ admin }: { admin: Actor }) {
  const site = await loadSite(admin);
  return (
    <div className={styles.grid2}>
      <section className={styles.card}>
        <div className={styles.cardBody}>
          <div className={styles.head}>
            <h2 className={styles.h2}>Where visitors look (30 days)</h2>
            <Link href="/site-activity" className={styles.btn}>Site activity →</Link>
          </div>
        </div>
        <BarList
          empty="No searches recorded yet."
          rows={site.suburbs.slice(0, 6).map((r) => ({
            key: `${r.suburb}-${r.state}`,
            label: `${r.suburb}${r.state ? `, ${r.state}` : ''}`,
            title: r.suburb,
            value: r.searches + r.guideSearches + r.views,
            detail: `${r.searches + r.guideSearches + r.views}`,
          }))}
        />
      </section>
      <section className={styles.card}>
        <div className={styles.cardBody}>
          <h2 className={styles.h2}>Agencies drawing the most interest (30 days)</h2>
        </div>
        <BarList
          empty="No listing views recorded yet."
          rows={site.topAgencies.slice(0, 6).map((r) => ({
            key: r.agencyId,
            label: <Link href={`/agencies/${r.agencyId}`}>{r.name}</Link>,
            title: r.name,
            value: r.views,
            detail: `${r.views} views`,
          }))}
        />
      </section>
    </div>
  );
}

async function NewestAgenciesSection({ admin }: { admin: Actor }) {
  const newest = await listAgencies(getConsoleDb(), admin, { limit: 8 });
  return (
    <section className={styles.card}>
      <div className={styles.cardBody}>
        <div className={styles.head}>
          <h2 className={styles.h2}>Newest agencies</h2>
          <Link href="/agencies" className={styles.btn}>All agencies →</Link>
        </div>
      </div>
      <AgencyTable rows={newest.rows} />
    </section>
  );
}
