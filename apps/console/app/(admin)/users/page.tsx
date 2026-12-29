import Link from 'next/link';
import {
  INTEREST_WORD,
  ONLINE_MINUTES,
  SEEKER_BUDGETS,
  SEEKER_CONSENT_LEVELS,
  SEEKER_TYPES,
  SEEKER_VIEWS,
  seekerDirectory,
  seekerKpis,
  type SeekerBudget,
  type SeekerConsentLevel,
  type SeekerRow,
  type SeekerView,
} from '@repo/core/platform';
import os from '@/components/admin/os.module.css';
import { Stamp } from '@/components/admin/os-time';
import { getConsoleDb } from '@/lib/db';
import { recordPlatformView, requirePlatformAdmin } from '@/lib/require-platform-admin';

const PAGE = 50;
const fmt = (v: number) => v.toLocaleString('en-AU');

/** The design's saved views, in its order. The site cannot tell an investor apart, so that view lists no one: "No data yet". */
const VIEW_LABELS: { view: SeekerView | 'investors' | 'anonymous'; label: string }[] = [
  { view: 'all', label: 'All Property Search Users' },
  { view: 'online', label: 'Online Now' },
  { view: 'recent', label: 'Recently Active' },
  { view: 'new', label: 'New Registrations' },
  { view: 'buyers', label: 'Buyers' },
  { view: 'renters', label: 'Renters' },
  { view: 'investors', label: 'Investors' },
  { view: 'sellers', label: 'Sellers / Landlords' },
  { view: 'saved', label: 'Users With Saved Properties' },
  { view: 'alerts', label: 'Users With Active Search Alerts' },
  { view: 'enquired', label: 'Users Who Have Enquired' },
  { view: 'inactive', label: 'Users With No Recent Activity' },
  { view: 'anonymous', label: 'Anonymous Visitors' },
];

const BUDGET_LABEL: Record<SeekerBudget, string> = {
  u600: 'Under $600k',
  '600-800': '$600k–$800k',
  '800-950': '$800k–$950k',
  '950-1m5': '$950k–$1.5M',
  o1m5: '$1.5M+',
};

const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);
const online = (at: Date | null) => Boolean(at && Date.now() - at.getTime() < ONLINE_MINUTES * 60_000);

const CONSENT_LABEL: Record<SeekerConsentLevel, string> = { full: 'Personalisation + Marketing', personalisation: 'Personalisation Only', essential: 'Essential Only' };

/** Personalisation is their Personal Property AI switch; email is an alert email they still receive. */
function Consent({ r }: { r: SeekerRow }) {
  const email = r.activeAlerts > 0;
  if (r.personalisation && email) return <span className={os.pillBlue}>Pers + Email</span>;
  if (r.personalisation) return <span className={os.pillGood}>Personalisation Only</span>;
  if (email) return <span className={os.pillBlue}>Email Only</span>;
  return <span className={os.pillGrey}>Essential Only</span>;
}

function Status({ r }: { r: SeekerRow }) {
  if (r.blocked) return <span className={os.pillBad}>Blocked</span>;
  if (r.lastActiveAt && Date.now() - r.lastActiveAt.getTime() < 30 * 86_400_000) return <span className={os.pillGood}>Active</span>;
  return <span className={os.pillGrey}>Inactive</span>;
}

/**
 * Property Search Users — the master directory (ADR 0146): everyone with a public-site account, what they look for,
 * and the design's saved views and filter bar, all in the URL. Anonymous visitors have their own page
 * (/users/visitors, ADR 0111), linked from the views.
 */
export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { admin } = await requirePlatformAdmin();
  await recordPlatformView(admin, 'users');
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  const q = one(sp.q);
  const investors = one(sp.view) === 'investors';
  const view = (SEEKER_VIEWS as readonly string[]).includes(one(sp.view) ?? '') ? (one(sp.view) as SeekerView) : 'all';
  const suburb = one(sp.suburb);
  const propertyType = (SEEKER_TYPES as readonly string[]).includes(one(sp.type) ?? '') ? one(sp.type) : undefined;
  const budget = one(sp.budget) && one(sp.budget)! in SEEKER_BUDGETS ? (one(sp.budget) as SeekerBudget) : undefined;
  const frequency = one(sp.freq) === 'daily' || one(sp.freq) === 'weekly' ? (one(sp.freq) as 'daily' | 'weekly') : undefined;
  const enquiry = one(sp.enquiry) === 'yes' || one(sp.enquiry) === 'no' ? (one(sp.enquiry) as 'yes' | 'no') : undefined;
  const alerts = (SEEKER_CONSENT_LEVELS as readonly string[]).includes(one(sp.consent) ?? '') ? (one(sp.consent) as SeekerConsentLevel) : undefined;
  const pageNo = Math.max(1, Number(one(sp.page)) || 1);

  const db = getConsoleDb();
  const [kpis, { rows, total }] = await Promise.all([
    seekerKpis(db, admin),
    investors ? { rows: [] as SeekerRow[], total: 0 } : seekerDirectory(db, admin, {
      ...(q ? { q } : {}),
      view,
      ...(suburb ? { suburb } : {}),
      ...(propertyType ? { propertyType } : {}),
      ...(budget ? { budget } : {}),
      ...(frequency ? { frequency } : {}),
      ...(enquiry ? { enquiry } : {}),
      ...(alerts ? { consent: alerts } : {}),
      limit: PAGE,
      offset: (pageNo - 1) * PAGE,
    }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const filters = {
    ...(q ? { q } : {}),
    ...(suburb ? { suburb } : {}),
    ...(propertyType ? { type: propertyType } : {}),
    ...(budget ? { budget } : {}),
    ...(frequency ? { freq: frequency } : {}),
    ...(enquiry ? { enquiry } : {}),
    ...(alerts ? { consent: alerts } : {}),
  };
  const viewHref = (v: SeekerView | 'investors') => `/users?${new URLSearchParams({ ...filters, ...(v === 'all' ? {} : { view: v }) })}`;
  const pageHref = (p: number) => `/users?${new URLSearchParams({ ...filters, ...(view === 'all' ? {} : { view }), page: String(p) })}`;

  return (
    <div className={os.page}>
      <div className={os.pageHead}>
        <div>
          <div className={os.headCrumbs}>
            <span>LocalAgentHub Admin</span>
            <span aria-hidden>/</span>
            <span>Property Search Audience</span>
            <span aria-hidden>/</span>
            <span className={os.crumbHere}>Property Search Users</span>
          </div>
          <h1 className={os.h1}>Property Search Users — Master Directory</h1>
          <p className={os.lede}>Central directory of registered property seekers and pseudonymous anonymous visitors across the public site.</p>
        </div>
        <div className={os.actions}>
          <Link href="/users/visitors" className={os.btn}>Visitor Intelligence</Link>
          <Link href="/site-activity" className={os.btnPrimary}>Audience Segments</Link>
        </div>
      </div>

      <section className={os.g6}>
        <div className={os.kpi}>
          <span className={os.tileLabel}>Total Registered Users</span>
          <span className={os.kpiValue}>{fmt(kpis.total)}</span>
          <span className={os.kpiFoot}>Property-search accounts</span>
        </div>
        <div className={os.kpi}>
          <span className={os.tileLabel}>Active Users</span>
          <span className={os.kpiValue}>{fmt(kpis.active30d)}</span>
          <span className={`${os.kpiFoot} ${os.good}`}>Active in last 30 days</span>
        </div>
        <div className={os.kpi}>
          <span className={os.tileLabel}>Online Now</span>
          <span className={`${os.kpiValue} ${os.good}`}>{fmt(kpis.online)}</span>
          <span className={os.kpiFoot}>Active session</span>
        </div>
        <div className={os.kpi}>
          <span className={os.tileLabel}>Anonymous Visitors</span>
          <span className={os.kpiValue}>{fmt(kpis.anonymous)}</span>
          <span className={os.kpiFoot}>Pseudonymous IDs</span>
        </div>
        <div className={os.kpi}>
          <span className={os.tileLabel}>New Registrations</span>
          <span className={`${os.kpiValue} ${os.blue}`}>{fmt(kpis.new7d)}</span>
          <span className={os.kpiFoot}>Last 7 days</span>
        </div>
        <div className={os.kpi}>
          <span className={os.tileLabel}>Enquiries Submitted</span>
          <span className={os.kpiValue}>{fmt(kpis.enquiries30d)}</span>
          <span className={os.kpiFoot}>Last 30 days</span>
        </div>
      </section>

      <nav className={os.views} aria-label="Saved views">
        {VIEW_LABELS.map(({ view: v, label }) =>
          v === 'investors' ? (
            <Link key={v} href={viewHref('investors')} className={investors ? os.viewOn : os.view} aria-current={investors ? 'page' : undefined}>
              {label}
            </Link>
          ) : v === 'anonymous' ? (
            <Link key={v} href="/users/visitors" className={os.view}>{label}</Link>
          ) : (
            <Link key={v} href={viewHref(v)} className={v === view && !investors ? os.viewOn : os.view} aria-current={v === view && !investors ? 'page' : undefined}>
              {label}
            </Link>
          ),
        )}
      </nav>

      <form method="get" action="/users" className={os.filterBar}>
        {view !== 'all' ? <input type="hidden" name="view" value={view} /> : null}
        <label className={os.searchBox}>
          <span className={os.icon} aria-hidden>search</span>
          <input className={os.input} type="search" name="q" defaultValue={q ?? ''} placeholder="Search name, PSU ID, anonymous ID, or suburb..." aria-label="Search users" />
        </label>
        <input className={os.select} name="suburb" defaultValue={suburb ?? ''} placeholder="Location: All Suburbs" aria-label="Suburb" style={{ width: 170 }} />
        <select className={os.select} name="type" defaultValue={propertyType ?? ''} aria-label="Property type">
          <option value="">Property Type: All</option>
          {SEEKER_TYPES.map((t) => <option key={t} value={t}>{cap(t)}</option>)}
        </select>
        <select className={os.select} name="budget" defaultValue={budget ?? ''} aria-label="Budget">
          <option value="">Budget: Any</option>
          {(Object.keys(BUDGET_LABEL) as SeekerBudget[]).map((b) => <option key={b} value={b}>{BUDGET_LABEL[b]}</option>)}
        </select>
        <select className={os.select} name="freq" defaultValue={frequency ?? ''} aria-label="Search frequency">
          <option value="">Search Frequency: Any</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
        </select>
        <select className={os.select} name="enquiry" defaultValue={enquiry ?? ''} aria-label="Enquiry status">
          <option value="">Enquiry Status: All</option>
          <option value="yes">Has Enquired</option>
          <option value="no">No Enquiries</option>
        </select>
        <select className={os.select} name="consent" defaultValue={alerts ?? ''} aria-label="Alert email consent">
          <option value="">Consent: All</option>
          {SEEKER_CONSENT_LEVELS.map((c) => <option key={c} value={c}>{CONSENT_LABEL[c]}</option>)}
        </select>
        <button type="submit" className={os.btn}>Apply</button>
      </form>

      <section className={os.tableWrap}>
        {rows.length === 0 ? (
          <p className={os.empty}>{investors ? 'No data yet.' : `No users${q || view !== 'all' || suburb || propertyType || budget || frequency || enquiry || alerts ? ' match these filters' : ' yet'}.`}</p>
        ) : (
          <table className={os.table} style={{ minWidth: 1160 }}>
            <thead>
              <tr>
                <th>User</th>
                <th>User ID</th>
                <th>Account</th>
                <th>Location</th>
                <th>Property Interest</th>
                <th>Budget</th>
                <th>Preferred Locations</th>
                <th>Property Type</th>
                <th>Saved</th>
                <th>Enquiries</th>
                <th>Last Active</th>
                <th>Consent</th>
                <th>Status</th>
                <th className={os.right}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className={os.strong}>
                    <Link href={`/users/${r.id}`} className={os.nameLink}>{r.name}</Link>
                  </td>
                  <td className={os.mono}>{r.displayId}</td>
                  <td><span className={os.pillGood}>Registered</span></td>
                  <td>{r.location ?? <span className={os.muted}>No data yet</span>}</td>
                  <td>{r.interests.length ? r.interests.map((i) => INTEREST_WORD[i]).join(' · ') : <span className={os.muted}>No data yet</span>}</td>
                  <td className={os.mono}>{r.budget ?? <span className={os.muted}>No data yet</span>}</td>
                  <td>{r.preferredLocations.length ? r.preferredLocations.join(', ') : <span className={os.muted}>No data yet</span>}</td>
                  <td>{r.propertyType ? cap(r.propertyType) : <span className={os.muted}>No data yet</span>}</td>
                  <td className={os.mono}>{r.saved}</td>
                  <td className={os.mono}>{r.enquiries}</td>
                  <td className={os.muted}>
                    {online(r.lastSeenAt) ? 'Online now' : r.lastActiveAt ? <Stamp at={r.lastActiveAt} style="relativeDay" /> : 'Never'}
                  </td>
                  <td><Consent r={r} /></td>
                  <td><Status r={r} /></td>
                  <td className={`${os.right} ${os.nowrap}`}>
                    <Link href={`/users/${r.id}`} className={os.rowLink}>Profile</Link>
                    <Link href={`/users/${r.id}/consent`} className={os.rowLinkMuted}>Privacy</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {pages > 1 ? (
        <div className={os.pager}>
          {pageNo > 1 ? <Link className={os.btn} href={pageHref(pageNo - 1)}>← Previous</Link> : null}
          <span>Page {pageNo} of {pages} · {fmt(total)} users</span>
          {pageNo < pages ? <Link className={os.btn} href={pageHref(pageNo + 1)}>Next →</Link> : null}
        </div>
      ) : null}
    </div>
  );
}
