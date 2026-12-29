import Link from 'next/link';
import type { ReactNode } from 'react';
import { INTEREST_WORD, type SeekerHeader } from '@repo/core/platform';
import { Stamp } from './os-time';
import os from './os.module.css';

/**
 * The seeker profile's frame in the design (ADR 0146): crumbs, the header card with this tab's actions, and the
 * 10-tab bar. A server component: every tab page knows which tab it is, so nothing here needs the browser.
 */

export const SEEKER_TABS = [
  { key: 'overview', path: '', label: 'Overview', crumb: null },
  { key: 'details', path: '/details', label: 'Personal Details', crumb: 'Personal Details' },
  { key: 'preferences', path: '/preferences', label: 'Property Preferences', crumb: 'Property Preferences' },
  { key: 'searches', path: '/searches', label: 'Search History', crumb: 'Search History' },
  { key: 'interactions', path: '/interactions', label: 'Property Interactions', crumb: 'Property Interactions' },
  { key: 'enquiries', path: '/enquiries', label: 'Enquiries', crumb: 'Enquiries' },
  { key: 'recommendations', path: '/recommendations', label: 'Recommendations', crumb: 'Recommendations' },
  { key: 'consent', path: '/consent', label: 'Marketing & Consent', crumb: 'Marketing & Consent' },
  { key: 'activity', path: '/activity', label: 'Activity', crumb: 'Activity Timeline' },
  { key: 'ai', path: '/ai', label: 'AI Intelligence', crumb: 'AI Intelligence' },
] as const;
export type SeekerTab = (typeof SEEKER_TABS)[number]['key'];

const initials = (name: string) =>
  name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('') || '?';

export function isActiveSeeker(h: SeekerHeader): boolean {
  return !h.blocked && Boolean(h.lastActiveAt && Date.now() - h.lastActiveAt.getTime() < 30 * 86_400_000);
}

export function SeekerFrame({
  h,
  tab,
  actions,
  badge,
  children,
}: {
  h: SeekerHeader;
  tab: SeekerTab;
  /** The right side of the header card: this tab's buttons or chip. */
  actions?: ReactNode;
  /** Replaces the interest pill (the AI tab names their intent from its own figures). */
  badge?: ReactNode;
  children: ReactNode;
}) {
  const base = `/users/${h.id}`;
  const current = SEEKER_TABS.find((t) => t.key === tab)!;
  const active = isActiveSeeker(h);
  return (
    <div className={os.page}>
      <div className={os.crumbs}>
        <Link href="/platform">LocalAgentHub Admin</Link>
        <span aria-hidden>/</span>
        <Link href="/users">Property Search Users</Link>
        <span aria-hidden>/</span>
        {current.crumb ? (
          <>
            <Link href={base}>{h.name}</Link>
            <span aria-hidden>/</span>
            <span className={os.crumbHere}>{tab === 'enquiries' ? `Enquiries (${h.counts.enquiries})` : current.crumb}</span>
          </>
        ) : (
          <span className={os.crumbHere}>
            {h.name} ({h.displayId})
          </span>
        )}
      </div>

      <section className={os.profileCard}>
        <div className={os.profileWho}>
          <div className={os.avatar} aria-hidden>
            {initials(h.name)}
            <span className={active ? os.avatarDot : os.avatarDotOff} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className={os.nameRow}>
              <h1 className={os.h1}>{h.name}</h1>
              {h.blocked ? <span className={os.pillBad}>Blocked</span> : active ? <span className={os.pillGood}>Active</span> : <span className={os.pillGrey}>Inactive</span>}
              {badge ??
                (h.interests.length ? (
                  <span className={os.pillBlue}>{h.interests.map((i) => INTEREST_WORD[i]).join(' · ')} interest</span>
                ) : (
                  <span className={os.pillGrey}>No data yet</span>
                ))}
            </div>
            <p className={os.lede}>
              <span className={os.mono}>{h.displayId}</span> · Registered property seeker{h.location ? ` · ${h.location}` : ''} · Registered{' '}
              <Stamp at={h.createdAt} style="date" />
            </p>
          </div>
        </div>
        {actions ? <div className={os.actions}>{actions}</div> : null}
      </section>

      <nav aria-label="Property seeker profile tabs" className={os.tabs}>
        {SEEKER_TABS.map((t) => (
          <Link key={t.key} href={`${base}${t.path}`} className={t.key === tab ? os.tabOn : os.tab} aria-current={t.key === tab ? 'page' : undefined}>
            {t.key === 'enquiries' ? `Enquiries (${h.counts.enquiries})` : t.label}
          </Link>
        ))}
      </nav>

      {children}
    </div>
  );
}

/** A design button this console does not do yet: drawn as the design draws it, does nothing, and says so on hover. */
export function SoonButton({ children, danger = false, primary = false }: { children: ReactNode; danger?: boolean; primary?: boolean }) {
  return (
    <button type="button" className={danger ? os.btnDanger : primary ? os.btnPrimary : os.btn} disabled title="Not available yet">
      {children}
    </button>
  );
}
