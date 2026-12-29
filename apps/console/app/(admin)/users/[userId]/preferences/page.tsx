import { statedPreferences } from '@repo/core/platform';
import os from '@/components/admin/os.module.css';
import { Stamp } from '@/components/admin/os-time';
import { SeekerFrame } from '@/components/admin/seeker-frame';
import { loadSiteUser, openSeeker } from '@/lib/admin-seeker';

/**
 * Property Preferences (ADR 0146): what they stated — the filters of their own saved searches, newest first — beside
 * what their activity suggests, kept apart and marked unconfirmed. The buyer's learnt profile (ADR 0080) is theirs
 * alone and is not read here.
 */
export default async function SeekerPreferencesPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const { header: h } = await openSeeker(userId);
  const u = await loadSiteUser(userId);
  const newest = u.savedSearchRows[0] ?? null;
  const rows = statedPreferences(newest?.query);
  const channels = new Set(u.savedSearchRows.map((s) => (typeof s.query?.channel === 'string' ? s.query.channel : null)));
  const activeProfile = newest && typeof newest.query?.channel === 'string' ? newest.query.channel : null;
  const purposes: { key: string; label: string; set: boolean }[] = [
    { key: 'sale', label: 'Buying', set: channels.has('sale') },
    { key: 'rent', label: 'Renting', set: channels.has('rent') },
    { key: 'investment', label: 'Investment', set: false },
    { key: 'selling', label: 'Selling', set: h.interests.includes('seller') },
    { key: 'leasing', label: 'Leasing Out', set: false },
    { key: 'commercial', label: 'Commercial', set: false },
  ];
  const statedSuburbs = new Set(rows.find((r) => r.label === 'Preferred locations')?.value.split(', ').map((s) => s.toLowerCase()) ?? []);
  const unstated = u.topSuburbs.filter((s) => !statedSuburbs.has(s.suburb.toLowerCase())).slice(0, 2);

  return (
    <SeekerFrame
      h={h}
      tab="preferences"
      actions={
        <>
          <span className={os.pillGood} style={{ padding: '4px 10px' }}>User-Entered Confirmed</span>
          <span className={os.pillWarn} style={{ padding: '4px 10px' }}>From Activity (Unconfirmed)</span>
        </>
      }
    >
      <section className={os.views} aria-label="Purpose profiles">
        {purposes.map((p) => (
          <span key={p.key} className={p.key === activeProfile ? os.purposeOn : os.purpose}>
            {p.label} ({p.key === activeProfile ? 'Active Profile' : p.set ? 'Set' : 'Not set'})
          </span>
        ))}
      </section>

      <div className={os.split3}>
        <section className={`${os.cardFlush} ${os.span2}`} style={{ fontSize: 12, lineHeight: '17px' }}>
          <div className={os.cardBar}>
            <h2 className={os.title}>Structured {activeProfile === 'rent' ? 'Renting' : 'Buying'} Preference Profile</h2>
            <span className={os.tileLabel}>
              {newest ? <>From their saved search “{newest.name}”, <Stamp at={newest.createdAt} style="day" /></> : 'Explicitly entered by user'}
            </span>
          </div>
          {rows.length === 0 ? (
            <p className={os.empty}>They have not saved a search, so they have stated no preferences.</p>
          ) : (
            <table className={`${os.table} ${os.tableWide}`}>
              <thead>
                <tr><th>Preference</th><th>Value</th><th>Source</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label}>
                    <td className={os.muted} style={{ paddingTop: 8, paddingBottom: 8 }}>{r.label}</td>
                    <td className={os.strong}>{r.value}</td>
                    <td><span className={os.pillGood}>User-Stated</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className={os.cardCol} style={{ fontSize: 12, lineHeight: '17px' }}>
          <div className={os.cardHead}>
            <h2 className={os.title}>Estimated From Activity</h2>
            <span className={os.pillWarn}>Unconfirmed</span>
          </div>
          <p className={os.note}>Counted from the searches and listings they opened. Never promoted to a stated preference.</p>
          {unstated.length === 0 && u.topAgencies.length === 0 ? <p className={os.note}>Not enough activity yet.</p> : null}
          {unstated.map((s) => (
            <div key={s.suburb} className={os.tile}>
              <p className={os.strong} style={{ margin: 0 }}>Suburb Signal: {s.suburb}</p>
              <p className={os.feedSub} style={{ marginTop: 2 }}>
                {s.searches} {s.searches === 1 ? 'search' : 'searches'} and {s.views} listing {s.views === 1 ? 'view' : 'views'}; not in a saved search.
              </p>
            </div>
          ))}
          {u.topAgencies.slice(0, 1).map((a) => (
            <div key={a.agencyId} className={os.tile}>
              <p className={os.strong} style={{ margin: 0 }}>Agency Signal: {a.name}</p>
              <p className={os.feedSub} style={{ marginTop: 2 }}>
                {a.views} listing {a.views === 1 ? 'view' : 'views'} · {a.saved} saved · {a.enquiries} {a.enquiries === 1 ? 'enquiry' : 'enquiries'}
              </p>
            </div>
          ))}
        </section>
      </div>
    </SeekerFrame>
  );
}
