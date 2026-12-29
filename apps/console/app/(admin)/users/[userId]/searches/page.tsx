import { budgetWords, channelWord, searchPattern, sortWord } from '@repo/core/platform';
import os from '@/components/admin/os.module.css';
import { Stamp } from '@/components/admin/os-time';
import { SeekerFrame } from '@/components/admin/seeker-frame';
import { loadSiteUser, openSeeker } from '@/lib/admin-seeker';

const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);

/** Search History (ADR 0146): every search they ran on the site with its filters, the pattern across them, and their saved searches. */
export default async function SeekerSearchesPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const { header: h } = await openSeeker(userId);
  const u = await loadSiteUser(userId);
  const searches = u.activity.filter((a) => a.kind === 'search');
  const pattern = searchPattern(searches);
  const savedSuburbs = new Set(
    u.savedSearchRows.flatMap((s) => (typeof s.query?.suburb === 'string' ? [s.query.suburb.toLowerCase()] : [])),
  );
  const alertSuburbs = new Set(
    u.savedSearchRows.filter((s) => s.status === 'active').flatMap((s) => (typeof s.query?.suburb === 'string' ? [s.query.suburb.toLowerCase()] : [])),
  );

  return (
    <SeekerFrame
      h={h}
      tab="searches"
      actions={<span className={os.period} style={{ fontSize: 11 }}>{h.counts.searches30d} {h.counts.searches30d === 1 ? 'search' : 'searches'} in last 30 days</span>}
    >
      <section className={os.aiRow}>
        <span className={os.icon} style={{ marginTop: 2 }} aria-hidden>auto_awesome</span>
        <div>
          <p className={os.strong}>AI Search Pattern Summary</p>
          <p style={{ marginTop: 2 }}>{pattern ?? 'No data yet.'}</p>
        </div>
      </section>

      <section className={os.tableWrap}>
        {searches.length === 0 ? (
          <p className={os.empty}>No data yet.</p>
        ) : (
          <table className={`${os.table} ${os.tableWide}`} style={{ minWidth: 1000 }}>
            <thead>
              <tr>
                <th>Date</th>
                <th>Location</th>
                <th>Category &amp; Mode</th>
                <th>Price Range</th>
                <th>Beds &amp; Features</th>
                <th>Sorting</th>
                <th title="The site does not record how many results a search returned">Results</th>
                <th>Saved / Alert</th>
              </tr>
            </thead>
            <tbody>
              {searches.map((s, i) => {
                const q = s.query ?? {};
                const type = typeof q.propertyType === 'string' ? cap(q.propertyType) : 'Homes';
                const feats = [q.bedrooms ? `${q.bedrooms} Bed` : null, q.bathrooms ? `${q.bathrooms} Bath` : null, q.carSpaces ? `${q.carSpaces} Car` : null]
                  .filter(Boolean)
                  .join(' · ');
                const words = Array.isArray(q.mustMention) ? (q.mustMention as string[]).join(', ') : null;
                const key = s.suburb?.toLowerCase() ?? '';
                return (
                  <tr key={`${s.at.toISOString()}-${i}`}>
                    <td className={os.mono}><Stamp at={s.at} style="day" /></td>
                    <td className={os.strong}>{s.suburb ?? 'Anywhere'}</td>
                    <td>{type}{s.channel ? ` · ${channelWord(s.channel)}` : ''}</td>
                    <td className={os.mono}>{budgetWords(q) ?? 'Any'}</td>
                    <td>{[feats, words].filter(Boolean).join(' · ') || <span className={os.muted}>Any</span>}</td>
                    <td className={os.muted}>{sortWord(q.sort) ?? 'Relevance'}</td>
                    <td className={os.muted}>No data yet</td>
                    <td>
                      {alertSuburbs.has(key) ? (
                        <span className={os.pillBlue}>Alert Active</span>
                      ) : savedSuburbs.has(key) ? (
                        <span className={os.pillGrey}>Saved Search</span>
                      ) : (
                        <span className={os.pillGrey}>Not Saved</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className={os.cardFlush}>
        <div className={os.cardBarPanel}>
          <h2 className={os.title}>Saved Searches &amp; Alerts</h2>
          <span className={os.tileLabel}>{u.savedSearchRows.length} saved</span>
        </div>
        {u.savedSearchRows.length === 0 ? (
          <p className={os.empty}>No data yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className={`${os.table} ${os.tableWide}`} style={{ fontSize: 12, minWidth: 760 }}>
              <thead>
                <tr><th>Saved</th><th>Name</th><th>What They Asked</th><th>Cadence</th><th>Last Sent</th><th>Status</th></tr>
              </thead>
              <tbody>
                {u.savedSearchRows.map((s) => (
                  <tr key={s.id}>
                    <td className={os.mono}><Stamp at={s.createdAt} style="day" /></td>
                    <td className={os.strong}>{s.name}</td>
                    <td>{s.prompt}</td>
                    <td>{cap(s.cadence)}</td>
                    <td className={os.mono}>{s.lastRunAt ? <Stamp at={s.lastRunAt} style="day" /> : '—'}</td>
                    <td><span className={s.status === 'active' ? os.pillGood : os.pillGrey}>{cap(s.status)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </SeekerFrame>
  );
}
