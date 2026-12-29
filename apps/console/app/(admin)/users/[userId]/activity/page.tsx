import Link from 'next/link';
import { channelWord, seekerTimeline, TIMELINE_FILTERS, type SeekerEvent, type TimelineFilter } from '@repo/core/platform';
import { searchWords } from '@repo/core/activity';
import os from '@/components/admin/os.module.css';
import { Stamp } from '@/components/admin/os-time';
import { SeekerFrame } from '@/components/admin/seeker-frame';
import { openSeeker } from '@/lib/admin-seeker';
import { getConsoleDb } from '@/lib/db';

const FILTER_LABEL: Record<TimelineFilter, string> = { all: 'All Events', searches: 'Searches', saves: 'Saves & Views', enquiries: 'Enquiries', consent: 'Consent' };

const ICON: Record<SeekerEvent['kind'], { icon: string; tone: string }> = {
  search: { icon: 'search', tone: os.muted! },
  suburb: { icon: 'map', tone: os.muted! },
  view: { icon: 'visibility', tone: os.muted! },
  saved: { icon: 'bookmark', tone: os.muted! },
  enquiry: { icon: 'mail', tone: os.blue! },
  alert: { icon: 'notifications_active', tone: os.blue! },
  unsubscribed: { icon: 'verified_user', tone: os.muted! },
  switch: { icon: 'verified_user', tone: os.muted! },
  chat: { icon: 'auto_awesome', tone: os.blue! },
  registered: { icon: 'person_add', tone: os.good! },
};

function line(e: SeekerEvent): { title: string; detail: string | null } {
  switch (e.kind) {
    case 'search':
      return { title: `Searched ${e.detail ? `to ${channelWord(e.detail)?.toLowerCase()} ` : ''}in ${e.title || 'anywhere'}`, detail: searchWords(e.query) || null };
    case 'suburb':
      return { title: `Looked at the ${e.title || 'suburb'} market`, detail: null };
    case 'view':
      return { title: `Opened ${e.title || 'a listing'}`, detail: e.detail };
    case 'saved':
      return { title: `Saved ${e.title || 'a listing'}`, detail: e.detail };
    case 'enquiry':
      return { title: `Submitted an enquiry for ${e.title || 'a listing'}`, detail: e.detail };
    case 'alert':
      return { title: `Created the alert “${e.title}”`, detail: e.detail ? `${e.detail} emails` : null };
    case 'unsubscribed':
      return { title: `Unsubscribed from “${e.title}”`, detail: 'From the alert email' };
    case 'switch':
      return { title: `Turned ${e.detail} ${e.title}`, detail: 'Their own settings' };
    case 'chat':
      return { title: `Asked the property guide: ${e.title}`, detail: null };
    case 'registered':
      return { title: 'Registered a property search account', detail: null };
  }
}

/** Activity (ADR 0146): everything they did on the site, newest first, filtered by the design's pills. */
export default async function SeekerActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { userId } = await params;
  const raw = (await searchParams).f;
  const f = (Array.isArray(raw) ? raw[0] : raw) ?? 'all';
  const filter: TimelineFilter = (TIMELINE_FILTERS as readonly string[]).includes(f) ? (f as TimelineFilter) : 'all';
  const { admin, header: h } = await openSeeker(userId);
  const events = await seekerTimeline(getConsoleDb(), admin, userId, filter);

  return (
    <SeekerFrame
      h={h}
      tab="activity"
      actions={
        <nav className={os.views} aria-label="Event filter">
          {TIMELINE_FILTERS.map((k) => (
            <Link
              key={k}
              href={k === 'all' ? `/users/${h.id}/activity` : `/users/${h.id}/activity?f=${k}`}
              className={k === filter ? os.viewOn : os.view}
              aria-current={k === filter ? 'page' : undefined}
              style={{ color: k === filter ? '#fff' : '#202124' }}
            >
              {FILTER_LABEL[k]}
            </Link>
          ))}
        </nav>
      }
    >
      <section className={os.timeline}>
        {events.length === 0 ? (
          <p className={os.empty}>Nothing recorded{filter === 'all' ? ' yet' : ' of this kind'}.</p>
        ) : (
          events.map((e, i) => {
            const t = line(e);
            return (
              <div key={`${e.at.toISOString()}-${i}`} className={os.tlRow}>
                <div className={os.tlMain}>
                  <span className={`${os.icon} ${ICON[e.kind].tone}`} aria-hidden>{ICON[e.kind].icon}</span>
                  <div>
                    <p className={os.feedTitle}>{t.title}</p>
                    {t.detail ? <p className={os.feedSub}>{t.detail}</p> : null}
                  </div>
                </div>
                <span className={os.feedTime}><Stamp at={e.at} style="dayTime" /></span>
              </div>
            );
          })
        )}
      </section>
    </SeekerFrame>
  );
}
