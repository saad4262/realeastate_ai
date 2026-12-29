import Link from 'next/link';
import { notFound } from 'next/navigation';
import { budgetWords, getSiteUserChat, INTEREST_WORD, PlatformError, seekerSummary, statedPreferences, type SiteUserChat } from '@repo/core/platform';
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
  const stated = statedPreferences(newest?.query);
  const value = (label: string) => stated.find((r) => r.label === label)?.value ?? null;
  const budget = budgetWords(newest?.query);
  const type = typeof newest?.query?.propertyType === 'string' ? newest.query.propertyType : null;
  const totalLook = u.topSuburbs.reduce((t, s) => t + s.searches + s.views, 0);
  const top = u.topSuburbs[0] ?? null;
  const share = top && totalLook ? Math.round(((top.searches + top.views) / totalLook) * 100) : null;
  const audiences = [
    h.interests.length && top ? `${h.interests.map((i) => INTEREST_WORD[i]).join(' & ')}s · ${top.suburb}` : null,
    type || budget ? `${value('Minimum bedrooms') ? `${value('Minimum bedrooms')!.replace('+', '')}-Bed ` : ''}${type ? `${type.charAt(0).toUpperCase()}${type.slice(1)}` : 'Home'} Seekers${budget ? ` (${budget})` : ''}` : null,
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
            <h2 className={os.title}>Seeker Intelligence Summary</h2>
          </div>
          <span className={os.pillLine}>From their own activity · no model used</span>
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
            <div><dt>Primary Intent</dt><dd className={os.strong}>{value('Property purpose') ?? '—'}</dd></div>
            <div><dt>Stated Budget</dt><dd className={os.mono}>{budget ?? '—'}</dd></div>
            <div><dt>Target Suburbs</dt><dd className={os.strong}>{value('Preferred locations') ?? '—'}</dd></div>
            <div><dt>Bedrooms / Parking</dt><dd className={os.strong}>{[value('Minimum bedrooms') ? `${value('Minimum bedrooms')} Bedrooms` : null, value('Bathrooms / Parking')].filter(Boolean).join(' · ') || '—'}</dd></div>
            <div><dt>Marketing Consent</dt><dd className={os.strong}>{h.counts.activeAlerts ? `Alert emails on (${h.counts.activeAlerts})` : 'No alert emails'}</dd></div>
          </dl>
        </div>

        <div className={os.cardCol}>
          <div className={os.cardHead}>
            <h2 className={os.title}>Activity Signals</h2>
            <span className={os.pillBlue}>Counted · Unconfirmed</span>
          </div>
          <dl className={os.dlTight}>
            <div><dt>Most-Looked-At Suburb</dt><dd className={os.strong}>{top ? `${top.suburb}${share !== null ? ` (${share}%)` : ''}` : '—'}</dd></div>
            <div><dt>Searches (30 days)</dt><dd className={os.mono}>{h.counts.searches30d}</dd></div>
            <div><dt>Listings Opened (30 days)</dt><dd className={os.mono}>{h.counts.views30d}</dd></div>
            <div><dt>Agency Most Engaged</dt><dd className={os.strong}>{u.topAgencies[0]?.name ?? '—'}</dd></div>
            <div><dt>Their AI Use (30 days)</dt><dd className={os.mono}>US${u.aiCost30d.toFixed(2)}</dd></div>
          </dl>
        </div>
      </section>

      <section className={os.split2}>
        <div className={os.cardCol}>
          <h2 className={os.title}>Recommended Marketing Audiences</h2>
          {audiences.length === 0 ? (
            <p className={os.note}>Not enough activity to place them in an audience.</p>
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
          <h2 className={os.title}>Property Guide Conversations</h2>
          {u.chatRows.length === 0 ? (
            <p className={os.note}>No conversations with the property guide.</p>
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
