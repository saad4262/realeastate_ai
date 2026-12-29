import { mediaUrl } from '@repo/core/media/url';
import { seekerInteractions, type SeekerListingLine } from '@repo/core/platform';
import os from '@/components/admin/os.module.css';
import { Stamp } from '@/components/admin/os-time';
import { SeekerFrame } from '@/components/admin/seeker-frame';
import { openSeeker } from '@/lib/admin-seeker';
import { getConsoleDb } from '@/lib/db';

const dwell = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`);

function Status({ l }: { l: SeekerListingLine }) {
  if (l.enquiredAt && l.savedAt) return <span className={os.pillBlue}>Saved &amp; Enquired</span>;
  if (l.enquiredAt) return <span className={os.pillBlue}>Enquired</span>;
  if (l.savedAt && l.views >= 2) return <span className={os.pillGood}>Shortlisted</span>;
  if (l.savedAt) return <span className={os.pillGrey}>Saved</span>;
  return <span className={os.pillGrey}>Viewed</span>;
}

/** Property Interactions (ADR 0146): every listing they saved, opened or enquired about, with views, time spent and open homes. */
export default async function SeekerInteractionsPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const { admin, header: h } = await openSeeker(userId);
  const data = await seekerInteractions(getConsoleDb(), admin, userId);
  const saved = data.lines.filter((l) => l.savedAt);
  const upcoming = data.lines.filter((l) => l.nextInspection && (l.savedAt || l.enquiredAt));
  const enquiredSaved = saved.filter((l) => l.enquiredAt).length;

  return (
    <SeekerFrame
      h={h}
      tab="interactions"
      actions={
        <span className={os.period} style={{ fontSize: 11 }}>
          {h.counts.saved} saved · {h.counts.views} views · {upcoming.length} upcoming open {upcoming.length === 1 ? 'home' : 'homes'}
        </span>
      }
    >
      <section className={os.g4}>
        <div className={os.kpiPanel}>
          <span className={os.eyebrow}>Saved Properties</span>
          <span className={os.kpiValue}>{h.counts.saved}</span>
          <span className={os.kpiFoot} style={{ fontSize: 12, letterSpacing: 0 }}>{enquiredSaved} also enquired</span>
        </div>
        <div className={os.kpiPanel}>
          <span className={os.eyebrow}>Repeat Views (2+)</span>
          <span className={os.kpiValue}>{data.repeatViews}</span>
          <span className={os.kpiFoot} style={{ fontSize: 12, letterSpacing: 0 }}>
            Up to {Math.max(0, ...data.lines.map((l) => l.views))}× views per listing
          </span>
        </div>
        <div className={os.kpiPanel}>
          <span className={os.eyebrow}>Avg. Time on Listing</span>
          <span className={os.kpiValue}>{data.avgDwellSeconds === null ? '—' : dwell(data.avgDwellSeconds)}</span>
          <span className={os.kpiFoot} style={{ fontSize: 12, letterSpacing: 0 }}>Where the page recorded it</span>
        </div>
        <div className={os.kpiPanel}>
          <span className={os.eyebrow}>Upcoming Open Homes</span>
          <span className={os.kpiValue}>{upcoming.length}</span>
          <span className={os.kpiFoot} style={{ fontSize: 12, letterSpacing: 0 }}>
            {upcoming[0]?.nextInspection ? <>Next <Stamp at={upcoming[0].nextInspection} style="dayTime" /></> : 'On listings they saved'}
          </span>
        </div>
      </section>

      <section className={os.cardFlush}>
        <div className={os.cardBarPanel}>
          <div>
            <h2 className={os.title}>Saved &amp; Shortlisted Properties</h2>
            <p className={os.note}>Listings saved, compared, or revisited by {h.name} across agencies</p>
          </div>
          <span className={os.tileLabel}>Showing top {Math.min(4, saved.length)} of {saved.length} saved</span>
        </div>
        {saved.length === 0 ? (
          <p className={os.empty}>Nothing saved yet.</p>
        ) : (
          <div className={os.propGrid}>
            {saved.slice(0, 4).map((l) => {
              const photo = mediaUrl(l.photo);
              return (
                <div key={l.listingId} className={os.propCard}>
                  {photo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- the media host's URL
                    <img src={photo} alt={l.address ?? 'Listing'} className={os.propThumb} loading="lazy" />
                  ) : (
                    <div className={os.propThumb} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }} aria-hidden>
                      <span className={`${os.icon} ${os.muted}`} style={{ fontSize: 26 }}>home</span>
                    </div>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className={os.propHead}>
                      <p className={os.propTitle}>{l.address ?? 'A listing'}</p>
                      <Status l={l} />
                    </div>
                    <p className={os.note} style={{ marginTop: 2 }}>
                      {[l.priceDisplay, l.specs, l.agencyName].filter(Boolean).join(' · ')}
                    </p>
                    <div className={os.tags}>
                      <span className={`${os.tag} ${os.mono}`}>{l.views}× views</span>
                      {l.dwellSeconds ? <span className={os.tag}>{dwell(l.dwellSeconds)} on page</span> : null}
                      {l.nextInspection ? (
                        <span className={os.tagBlue}>Open home <Stamp at={l.nextInspection} style="dayTime" /></span>
                      ) : null}
                      {l.enquiredAt ? <span className={os.tagGood}>Enquiry sent</span> : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className={os.cardFlush} style={{ fontSize: 12, lineHeight: '17px' }}>
        <div className={os.cardBarPanel}>
          <h2 className={os.title}>Listing Interaction &amp; Inspection Log</h2>
        </div>
        {data.lines.length === 0 ? (
          <p className={os.empty}>No listing opened yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className={`${os.table} ${os.tableWide}`} style={{ minWidth: 960 }}>
              <thead>
                <tr><th>Listing</th><th>Agency</th><th>Views</th><th>Time Spent</th><th>Last Viewed</th><th>Open Home</th><th>Status</th></tr>
              </thead>
              <tbody>
                {data.lines.map((l) => (
                  <tr key={l.listingId}>
                    <td className={os.strong}>{l.address ?? 'A listing'}</td>
                    <td>{l.agencyName ?? '—'}</td>
                    <td className={os.mono}>{l.views}</td>
                    <td className={os.mono}>{l.dwellSeconds ? dwell(l.dwellSeconds) : '—'}</td>
                    <td className={os.mono}>{l.lastViewedAt ? <Stamp at={l.lastViewedAt} style="dayTime" /> : '—'}</td>
                    <td className={l.nextInspection ? '' : os.muted}>{l.nextInspection ? <Stamp at={l.nextInspection} style="dayTime" /> : 'None scheduled'}</td>
                    <td><Status l={l} /></td>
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
