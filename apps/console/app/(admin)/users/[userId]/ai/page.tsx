import Link from 'next/link';
import { notFound } from 'next/navigation';
import { budgetWords, getSiteUserChat, INTEREST_WORD, PlatformError, seekerSummary, preferenceProfile, type SiteUserChat } from '@repo/core/platform';
import os from '@/components/admin/os.module.css';
import { Stamp } from '@/components/admin/os-time';
import { SeekerFrame } from '@/components/admin/seeker-frame';
import { loadSiteUser, openSeeker } from '@/lib/admin-seeker';
import { getConsoleDb } from '@/lib/db';

/**
 * AI Intelligence (ADR 0146): what they told the site beside what their activity shows, the audiences they fall in,
 * and their conversations with the property guide (`?c=` opens one; the view is logged as `user_chat`). The summary
 * and every figure are SQL; no model is asked anything here.
 */
export default async function SeekerAiPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { userId } = await params;
  const raw = (await searchParams).c;
  const chatId = (Array.isArray(raw) ? raw[0] : raw)?.trim() || null;
  const { admin, header: h } = await openSeeker(userId, chatId ? 'user_chat' : 'user', chatId ?? undefined);
  const [u, opened] = await Promise.all([
    loadSiteUser(userId),
    chatId
      ? getSiteUserChat(getConsoleDb(), admin, userId, chatId).catch((err: unknown): SiteUserChat => {
          if (err instanceof PlatformError && err.code === 'not_found') notFound();
          throw err;
        })
      : null,
  ]);
  const newest = u.savedSearchRows[0] ?? null;
  const stated = preferenceProfile(newest?.query);
  const value = (label: string) => stated.find((r) => r.label === label)?.value ?? null;
  const NO = <span className={os.muted}>No data yet</span>;
  const budget = budgetWords(newest?.query);
  const type = typeof newest?.query?.propertyType === 'string' ? newest.query.propertyType : null;
  const totalLook = u.topSuburbs.reduce((t, s) => t + s.searches + s.views, 0);
  const top = u.topSuburbs[0] ?? null;
  const share = top && totalLook ? Math.round(((top.searches + top.views) / totalLook) * 100) : null;
  const audiences = [
    h.interests.length && top ? `${h.interests.map((i) => INTEREST_WORD[i]).join(' & ')}s · ${top.suburb}` : null,
    type || budget ? `${value('Minimum / Maximum bedrooms') ? `${value('Minimum / Maximum bedrooms')!.replace(' min', '')}-Bed ` : ''}${type ? `${type.charAt(0).toUpperCase()}${type.slice(1)}` : 'Home'} Seekers${budget ? ` (${budget})` : ''}` : null,
    h.counts.activeAlerts ? 'Active Alert Subscribers' : null,
    h.counts.chats ? 'Property Guide Users' : null,
    h.counts.saved >= 3 ? 'Active Shortlisters' : null,
  ].filter((a): a is string => Boolean(a));

  return (
    <SeekerFrame h={h} tab="ai" actions={<Link href="/site-activity" className={os.btnPrimary}>View Audience Segments</Link>}>
      {opened ? (
        <section className={os.cardCol}>
          <div className={os.cardHead}>
            <h2 className={os.title}>{opened.title}</h2>
            <Link href={`/users/${h.id}/ai`} className={os.link}>Close conversation</Link>
          </div>
          <div className={os.messages}>
            {opened.messages.map((m, i) => (
              <div key={i} className={m.role === 'user' ? os.ask : os.message}>
                <div className={os.messageMeta}>
                  <span className={os.strong}>{m.role === 'user' ? h.name : 'Property guide'}</span>
                  <Stamp at={m.at} style="dayTime" />
                </div>
                <div className={os.messageText}>{m.text}</div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className={os.aiBanner}>
        <div className={os.cardHead} style={{ flexWrap: 'wrap' }}>
          <div className={os.actions}>
            <span className={os.icon} aria-hidden>auto_awesome</span>
            <h2 className={os.title}>AI Seeker Intelligence Summary</h2>
          </div>
          {/* The sentence is built from their records in SQL; no model writes it, so there is no model or confidence to name. */}
          <span className={os.pillLine}>Model: No data yet · Confidence: No data yet</span>
        </div>
        <p className={os.aiText}>
          {seekerSummary(h, { suburbs: u.topSuburbs.map((s) => s.suburb), budget, propertyType: type })}
          {h.counts.chats ? ` They have had ${h.counts.chats} ${h.counts.chats === 1 ? 'conversation' : 'conversations'} with the property guide.` : ''}
        </p>
      </section>

      <section className={os.split2}>
        <div className={os.cardCol}>
          <div className={os.cardHead}>
            <h2 className={os.title}>User-Stated Profile Signals</h2>
            <span className={os.pillGood}>Explicitly Provided</span>
          </div>
          <dl className={os.dlTight}>
            <div><dt>Primary Intent</dt><dd className={os.strong}>{value('Property purpose') ?? NO}</dd></div>
            <div><dt>Stated Budget</dt><dd className={budget ? os.mono : undefined}>{budget ?? NO}</dd></div>
            <div><dt>Target Suburbs</dt><dd className={os.strong}>{value('Preferred locations') ?? NO}</dd></div>
            <div><dt>Bedrooms / Parking</dt><dd className={os.strong}>{[value('Minimum / Maximum bedrooms') ? `${value('Minimum / Maximum bedrooms')!.replace(' min', '+')} Bedrooms` : null, value('Bathrooms / Parking')].filter(Boolean).join(' · ') || NO}</dd></div>
            <div><dt>Marketing Consent</dt><dd className={os.strong}>Email {h.counts.activeAlerts ? 'Opted In' : 'Off'} (SMS: No data yet)</dd></div>
          </dl>
        </div>

        <div className={os.cardCol}>
          <div className={os.cardHead}>
            <h2 className={os.title}>AI-Inferred Behavioural Signals</h2>
            <span className={os.pillBlue}>Inferred</span>
          </div>
          {/* Only the suburb is counted from their records (its share of their searches and views); the rest is not computed. */}
          <dl className={os.dlTight}>
            <div><dt>Buyer Readiness Score</dt><dd>{NO}</dd></div>
            <div><dt>Preferred Suburb Confidence</dt><dd className={os.strong}>{top ? `${top.suburb}${share !== null ? ` (${share}%)` : ''}` : NO}</dd></div>
            <div><dt>Effective Price Sweet Spot</dt><dd>{NO}</dd></div>
            <div><dt>Predicted Decision Window</dt><dd>{NO}</dd></div>
            <div><dt>Channel Engagement</dt><dd>{NO}</dd></div>
          </dl>
        </div>
      </section>

      <section className={os.split2}>
        <div className={os.cardCol}>
          <h2 className={os.title}>Recommended Marketing Audiences</h2>
          {audiences.length === 0 ? (
            <p className={os.note}>No data yet.</p>
          ) : (
            <div className={os.tags} style={{ marginTop: 0 }}>
              {audiences.map((a, i) => (
                <span key={a} className={i === 0 ? os.pillBlue : os.pillLine} style={{ padding: '4px 10px', color: i === 0 ? undefined : '#202124' }}>
                  {a}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className={os.cardCol}>
          <h2 className={os.title}>Suggested Next Platform Actions</h2>
          <p className={os.note}>No data yet.</p>
        </div>
      </section>

      {/* Their conversations with the property guide (ADR 0051): a real record the design has no card for. */}
      <section className={os.cardCol}>
        <div className={os.cardHead}>
          <h2 className={os.title}>Property Guide Conversations</h2>
          <span className={os.tileLabel}>Their AI use, 30 days: US${u.aiCost30d.toFixed(2)}</span>
        </div>
        <div>
          {u.chatRows.length === 0 ? (
            <p className={os.note}>No data yet.</p>
          ) : (
            <div className={os.feed}>
              {u.chatRows.slice(0, 8).map((c) => (
                <div key={c.id} className={os.feedRow} style={{ alignItems: 'center' }}>
                  <div style={{ minWidth: 0 }}>
                    <p className={os.feedTitle}>
                      <Link href={`/users/${h.id}/ai?c=${c.id}`} className={os.nameLink}>{c.title}</Link>
                    </p>
                    <p className={os.feedSub}>{c.messages} {c.messages === 1 ? 'message' : 'messages'}</p>
                  </div>
                  <span className={os.feedTime}><Stamp at={c.lastMessageAt} style="day" /></span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </SeekerFrame>
  );
}
