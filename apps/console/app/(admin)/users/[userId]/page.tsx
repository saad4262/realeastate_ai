import Link from 'next/link';
import { redirect } from 'next/navigation';
import { budgetWords, channelWord, INTEREST_WORD, preferenceProfile, seekerConsent, seekerSummary } from '@repo/core/platform';
import os from '@/components/admin/os.module.css';
import { Stamp } from '@/components/admin/os-time';
import { SeekerFrame, SoonButton } from '@/components/admin/seeker-frame';
import { loadSiteUser, openSeeker } from '@/lib/admin-seeker';
import { getConsoleDb } from '@/lib/db';

/**
 * A site user's profile — Overview (ADR 0146; ADR 0051 before it): the summary sentence, six figures, the account, what
 * their newest saved search asks for, and their latest enquiries and saved searches. `?c=` (a guide conversation)
 * moved to the AI Intelligence tab.
 */
export default async function SeekerOverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { userId } = await params;
  const c = (await searchParams).c;
  const chatId = (Array.isArray(c) ? c[0] : c)?.trim();
  if (chatId) redirect(`/users/${userId}/ai?c=${encodeURIComponent(chatId)}`);

  const { admin, header: h } = await openSeeker(userId);
  const [u, consent] = await Promise.all([loadSiteUser(userId), seekerConsent(getConsoleDb(), admin, userId)]);
  const newest = u.savedSearchRows[0] ?? null;
  const pref = Object.fromEntries(preferenceProfile(newest?.query).map((r) => [r.label, r.value]));
  const both = (...v: (string | null | undefined)[]) => v.filter(Boolean).join(' · ') || null;
  // The design's seven rows; a row their saved search does not set says so.
  const stated: [string, string | null][] = [
    ['Property Purpose', pref['Property purpose'] ?? null],
    ['Property Type', pref['Property type'] ?? null],
    ['Preferred Locations', pref['Preferred locations'] ?? null],
    ['Bedrooms / Baths / Car', both(pref['Minimum / Maximum bedrooms'], pref['Bathrooms / Parking'])],
    ['Stated Budget', pref['Budget minimum / maximum'] ?? null],
    ['Land Size & Condition', both(pref['Land size'], pref['Property condition'])],
    ['Purchase Timeframe', pref['Purchase timeframe'] ?? null],
  ];
  const NO = <span className={os.muted}>No data yet</span>;
  const profileOn = consent.switches.find((s) => s.key === 'personal_profile')?.on ?? false;
  const summary = seekerSummary(h, {
    suburbs: u.topSuburbs.map((s) => s.suburb),
    budget: budgetWords(newest?.query),
    propertyType: typeof newest?.query?.propertyType === 'string' ? newest.query.propertyType : null,
  });
  const latest = u.enquiryRows[0] ?? null;

  return (
    <SeekerFrame
      h={h}
      tab="overview"
      actions={
        <>
          <Link href={`/users/${h.id}/consent`} className={os.btn}>Consent &amp; Privacy</Link>
          <Link href={`/emails?kind=user&userId=${h.id}`} className={os.btn}>Send Email</Link>
          <SoonButton primary>Export User Record (OAIC)</SoonButton>
        </>
      }
    >
      <section className={os.aiBanner}>
        <div className={os.cardHead} style={{ flexWrap: 'wrap' }}>
          <div className={os.actions}>
            <span className={os.icon} aria-hidden>auto_awesome</span>
            <h2 className={os.title}>AI Property Seeker Summary</h2>
          </div>
          <div className={os.actions} style={{ gap: 8 }}>
            <span className={os.pillLine} style={{ color: '#202124' }}>
              User-Stated: {newest ? `${u.savedSearchRows.length} saved ${u.savedSearchRows.length === 1 ? 'search' : 'searches'}` : 'No data yet'}
            </span>
            <span className={os.pillLine}>Inferred: {h.interests.length ? h.interests.map((i) => INTEREST_WORD[i]).join(', ') : 'No data yet'}</span>
          </div>
        </div>
        <p className={os.aiText}>{summary}</p>
      </section>

      <section className={os.g6}>
        <div className={os.kpiSm}>
          <span className={os.tileLabel}>Saved Properties</span>
          <span className={os.kpiValueTight}>{h.counts.saved}</span>
        </div>
        <div className={os.kpiSm}>
          <span className={os.tileLabel}>Active Property Alerts</span>
          <span className={os.kpiValueTight}>{h.counts.activeAlerts}</span>
        </div>
        <div className={os.kpiSm}>
          <span className={os.tileLabel}>Submitted Enquiries</span>
          <span className={`${os.kpiValueTight} ${os.blue}`}>{h.counts.enquiries}</span>
        </div>
        <div className={os.kpiSm}>
          <span className={os.tileLabel}>Recently Viewed</span>
          <span className={os.kpiValueTight}>{h.counts.views30d}</span>
        </div>
        <div className={os.kpiSm}>
          <span className={os.tileLabel}>Personalisation</span>
          <span className={profileOn ? os.pillGood : os.pillGrey} style={{ marginTop: 4 }}>{profileOn ? 'Enabled' : 'Off'}</span>
        </div>
        <div className={os.kpiSm}>
          <span className={os.tileLabel}>Marketing Consent</span>
          {/* Email is their alert emails; the site keeps no SMS consent. */}
          <span className={h.counts.activeAlerts ? os.pillBlue : os.pillGrey} style={{ marginTop: 4 }}>
            Email {h.counts.activeAlerts ? 'On' : 'Off'} · SMS: No data yet
          </span>
        </div>
      </section>

      <div className={os.split3}>
        <section className={os.card}>
          <h2 className={os.title} style={{ marginBottom: 12 }}>Account &amp; Verification</h2>
          <dl className={os.dl}>
            <div className={os.dlRow}><dt>Unique User ID</dt><dd className={os.mono}>{h.displayId}</dd></div>
            <div className={os.dlRow}><dt>Registration Date</dt><dd className={os.mono}><Stamp at={h.createdAt} style="date" /></dd></div>
            <div className={os.dlRow}>
              <dt>Email Verification</dt>
              <dd className={h.verifiedEmail ? `${os.good} ${os.strong}` : os.muted}>{h.verifiedEmail ? 'Verified' : 'Not verified'}</dd>
            </div>
            <div className={os.dlRow}><dt>Phone Verification</dt><dd>{NO}</dd></div>
            <div className={os.dlRow}>
              <dt>Classification</dt>
              <dd className={os.strong}>{h.interests.length ? h.interests.map((i) => INTEREST_WORD[i]).join(' · ') : NO}</dd>
            </div>
            <div className={os.dlRow}><dt>User-Provided Location</dt><dd>{NO}</dd></div>
            <div className={os.dlRow}><dt>Preferred Contact</dt><dd>{NO}</dd></div>
            <div className={os.dlRow}>
              <dt>Last Activity</dt>
              <dd className={os.mono}>{h.lastActiveAt ? <Stamp at={h.lastActiveAt} style="relativeDay" /> : NO}</dd>
            </div>
          </dl>
        </section>

        <section className={os.card}>
          <div className={os.cardHead} style={{ marginBottom: 12 }}>
            <h2 className={os.title}>Current Search Preferences</h2>
            <span className={os.pillGood}>Explicitly Stated</span>
          </div>
          <dl className={os.dl}>
            {stated.map(([label, value]) => (
              <div key={label} className={os.dlRow}>
                <dt>{label}</dt>
                <dd className={value ? os.strong : undefined}>{value ?? NO}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className={os.cardCol} style={{ fontSize: 12, lineHeight: '17px' }}>
          <div className={os.cardHead}>
            <h2 className={os.title}>Recent Enquiries &amp; Saved</h2>
            <span className={os.tileLabel}>Agency CRM linked</span>
          </div>
          {latest ? (
            <div className={os.panelLine} style={{ background: '#f7f7f7', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <div className={os.propThumbSm} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }} aria-hidden>
                <span className={`${os.icon} ${os.muted}`} style={{ fontSize: 22 }}>home</span>
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <p className={os.propTitle} style={{ fontSize: 12, lineHeight: '17px', fontWeight: 500 }}>{latest.address ?? 'A listing'}</p>
                <p className={os.feedSub}>{latest.agencyName}</p>
                <div style={{ marginTop: 6 }}>
                  <span className={latest.status === 'new' ? os.pillWarn : os.pillGood}>
                    {latest.kind.charAt(0).toUpperCase() + latest.kind.slice(1)} · {latest.status === 'new' ? 'Awaiting reply' : latest.status}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <p className={os.note}>No data yet.</p>
          )}
          <div className={os.feed}>
            {u.savedSearchRows.slice(0, 3).map((s) => (
              <div key={s.id} className={os.feedRow} style={{ alignItems: 'center' }}>
                <div>
                  <p className={os.feedTitle}>{s.name}</p>
                  <p className={os.feedSub}>
                    {s.status === 'active' ? 'Search alert active' : 'Saved search'} · {s.cadence}
                    {s.query && typeof s.query.channel === 'string' ? ` · ${channelWord(s.query.channel)}` : ''}
                  </p>
                </div>
                <span className={os.feedTime}><Stamp at={s.createdAt} style="day" /></span>
              </div>
            ))}
            {u.saved.slice(0, Math.max(0, 3 - u.savedSearchRows.length)).map((s) => (
              <div key={s.listingId} className={os.feedRow} style={{ alignItems: 'center' }}>
                <div>
                  <p className={os.feedTitle}>{s.address ?? 'A listing'}</p>
                  <p className={os.feedSub}>Saved property · {s.agencyName}</p>
                </div>
                <span className={os.feedTime}><Stamp at={s.at} style="day" /></span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </SeekerFrame>
  );
}
