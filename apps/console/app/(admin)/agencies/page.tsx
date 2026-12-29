import Link from 'next/link';
import { agencyHealth, agencyParticipation, type AgencyParticipationRow } from '@repo/core/platform';
import os from '@/components/admin/os.module.css';
import { getConsoleDb } from '@/lib/db';
import { recordPlatformView, requirePlatformAdmin } from '@/lib/require-platform-admin';

const PAGE = 50;
const STATUSES = ['active', 'trial', 'suspended'] as const;
type Status = (typeof STATUSES)[number];

const fmt = (v: number) => v.toLocaleString('en-AU');
const PILL = { good: os.pillGood, watch: os.pillWarn, bad: os.pillBad } as const;

/** The plan as the design's subscription pill: a paid plan in blue, a trial in grey. */
function Plan({ r }: { r: AgencyParticipationRow }) {
  const plan = r.plan?.trim() || r.status;
  const label = plan.charAt(0).toUpperCase() + plan.slice(1);
  return <span className={plan === 'trial' ? os.pill : os.pillBlue}>{label}</span>;
}

/**
 * Every agency and how it takes part in the public property search (ADR 0146, the design's Agencies Directory):
 * members, live listings, what the site's visitors open and send it, and its health. Search and status filter, and
 * the page, live in the URL. Figures are the last 30 days; the site records listing views, not search impressions.
 */
export default async function AgenciesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { admin } = await requirePlatformAdmin();
  await recordPlatformView(admin, 'agencies');
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const q = one(sp.q)?.trim() ?? '';
  const rawStatus = one(sp.status);
  const status = STATUSES.includes(rawStatus as Status) ? (rawStatus as Status) : undefined;
  const pageNo = Math.max(1, Number(one(sp.page)) || 1);
  const { rows, total } = await agencyParticipation(getConsoleDb(), admin, {
    ...(q ? { q } : {}),
    ...(status ? { status } : {}),
    limit: PAGE,
    offset: (pageNo - 1) * PAGE,
  });
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const href = (p: number) => `/agencies?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}), page: String(p) })}`;

  return (
    <div className={os.page}>
      <div className={os.pageHead}>
        <div>
          <div className={os.headCrumbs}>
            <span>LocalAgentHub Admin</span>
            <span aria-hidden>/</span>
            <span>Business Accounts</span>
            <span aria-hidden>/</span>
            <span className={os.crumbHere}>Agencies Directory</span>
          </div>
          <h1 className={os.h1}>Agencies Directory &amp; Public Search Participation</h1>
          <p className={os.lede}>
            Shows how each agency participates in the public property-search ecosystem: listing views, enquiries, conversion, and alert exposure
            (last 30 days).
          </p>
        </div>
        <Link href="/agents" className={os.btnPrimary}>
          Open Agents &amp; Staff
        </Link>
      </div>

      <form method="get" action="/agencies" className={os.filterBar}>
        <label className={os.searchBox}>
          <span className={os.icon} aria-hidden>search</span>
          <input className={os.input} type="search" name="q" defaultValue={q} placeholder="Search agency name or phone..." aria-label="Search agencies" />
        </label>
        <select className={os.select} name="status" defaultValue={status ?? ''} aria-label="Status">
          <option value="">Status: All</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
        <button type="submit" className={os.btn}>Apply</button>
        <span className={os.muted}>
          {fmt(total)} {total === 1 ? 'agency' : 'agencies'}
          {q || status ? ' match' : ''}
        </span>
      </form>

      <section id="participation" className={os.tableWrap}>
        {rows.length === 0 ? (
          <p className={os.empty}>No agencies{q || status ? ' match that search' : ' yet'}.</p>
        ) : (
          <table className={os.table} style={{ minWidth: 1200 }}>
            <thead>
              <tr>
                <th>Agency</th>
                <th>Subscription</th>
                <th>Agents</th>
                <th>Staff</th>
                <th>Active Listings</th>
                <th title="Listing pages opened on the public site. The site does not record search impressions.">Listing Views</th>
                <th>Property Enquiries</th>
                <th>Enquiry Conversion</th>
                <th title="Saved-search alert emails that carried one of its live listings">Rec. Exposure</th>
                <th title="Bulk-email recipients sent to">Campaign Perf.</th>
                <th>Online Users</th>
                <th>Agency Health</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const health = agencyHealth(r);
                return (
                  <tr key={r.id}>
                    <td className={`${os.strong} ${os.nowrap}`}>
                      <Link href={`/agencies/${r.id}`} className={os.nameLink}>
                        {r.name}
                      </Link>
                      <div className={os.feedSub} style={{ fontWeight: 400 }}>
                        {[r.owner?.name, r.phone].filter(Boolean).join(' · ') || 'No owner'}
                      </div>
                    </td>
                    <td><Plan r={r} /></td>
                    <td className={os.mono}>{fmt(r.agents)}</td>
                    <td className={os.mono}>{fmt(r.staff)}</td>
                    <td className={os.mono}>{fmt(r.activeListings)}</td>
                    <td className={os.mono}>{fmt(r.views30d)}</td>
                    <td className={os.mono}>{fmt(r.enquiries30d)}</td>
                    <td className={`${os.mono} ${r.conversion !== null && r.conversion >= 3 ? os.good : r.conversion !== null ? os.warn : os.muted}`}>
                      {r.conversion === null ? '—' : `${r.conversion}%`}
                    </td>
                    <td className={os.mono}>{fmt(r.alertExposure30d)}</td>
                    <td>
                      {r.campaignSent30d > 0 ? <span className={os.pillGood}>{fmt(r.campaignSent30d)} sent</span> : <span className={os.pillGrey}>None</span>}
                    </td>
                    <td className={os.mono}>{fmt(r.onlineUsers)}</td>
                    <td><span className={PILL[health.tone]}>{health.label}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {pages > 1 ? (
        <div className={os.pager}>
          {pageNo > 1 ? <Link className={os.btn} href={href(pageNo - 1)}>← Newer</Link> : null}
          <span>Page {pageNo} of {pages}</span>
          {pageNo < pages ? <Link className={os.btn} href={href(pageNo + 1)}>Older →</Link> : null}
        </div>
      ) : null}
    </div>
  );
}
