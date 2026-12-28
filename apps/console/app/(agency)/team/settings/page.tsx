import Link from 'next/link';
import { loadAgencySettingsSummary } from '@repo/core/team-workspace';
import f from '@/components/team/stitch-forms.module.css';
import w from '@/components/team/workspace.module.css';
import { getConsoleDb } from '../../../../lib/db';
import { requireConsoleAccess } from '../../../../lib/require-console-access';
import { day, when } from '../_workspace/tabs/ui';

/**
 * ADR 0144: Agency Profile, Security & Settings — the Stitch tab. A summary of the agency's real settings with a link
 * to each page that edits them; nothing here is a second copy of a setting.
 */
export default async function TeamSettingsPage() {
  const { actor } = await requireConsoleAccess('agency');
  const s = await loadAgencySettingsSummary(getConsoleDb(), actor);
  const card = (title: string, body: React.ReactNode, href: string, cta: string) => (
    <section className={w.card}>
      <div className={w.cardHead}>
        <h2 className={w.cardTitle}>{title}</h2>
        <Link href={href} className={w.link}>
          {cta} →
        </Link>
      </div>
      <div className={w.cardBody}>{body}</div>
    </section>
  );
  return (
    <div className={`${f.root} ${w.page}`}>
      <header className={w.head}>
        <div>
          <h1 className={w.h1}>Agency Profile, Security &amp; Settings</h1>
          <p className={w.sub}>
            {s.name} — licensing, sign-in security, audit log, plan and the AI rules every member
            works under.
          </p>
        </div>
      </header>
      <div className={w.cols} style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' }}>
        {card(
          'Agency Profile',
          <p className={w.insightText}>
            {[
              s.name,
              s.abn ? `ABN ${s.abn}` : null,
              s.office
                ? `${s.office.name}${s.office.address ? `, ${s.office.address}` : ''}`
                : null,
              `Time zone ${s.timeZone}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>,
          '/settings/profile',
          'Edit profile',
        )}
        {card(
          'Subscription & User Limits',
          <p className={w.insightText}>
            {s.plan ? `Plan: ${s.plan}` : 'Trial'}
            {` · ${s.seatsUsed}${s.seatLimit !== null ? ` / ${s.seatLimit}` : ''} seats used`}
            {s.trialEndsAt ? ` · Trial ends ${day(s.trialEndsAt)}` : ''}
            {s.currentPeriodEnd ? ` · Next billing ${day(s.currentPeriodEnd)}` : ''}
            {s.billingStatus && s.billingStatus !== 'active'
              ? ` · Billing: ${s.billingStatus}`
              : ''}
          </p>,
          '/settings',
          'Settings',
        )}
        {card(
          'Sign-in Security',
          <p className={w.insightText}>
            Two-factor sign-in set up by {s.mfaMembers} of {s.members} active member
            {s.members === 1 ? '' : 's'}. Team pages ask for a recent second factor before changes.
            {s.sendsPaused ? ' Outgoing sends are paused.' : ''}
          </p>,
          '/security',
          'Your security',
        )}
        {card(
          'AI & Automation Policy',
          <p className={w.insightText}>
            AI writes drafts and summaries; listing copy is never published without a person, and
            offers are never accepted by AI. Each skill can be switched on or off for the agency.
          </p>,
          '/skills',
          'Skills',
        )}
      </div>
      <section className={w.card}>
        <div className={`${w.cardHead} ${w.cardHeadRule}`}>
          <h2 className={w.cardTitle}>Recent Access &amp; Audit Log</h2>
          <Link href="/settings/audit" className={w.link}>
            Full log →
          </Link>
        </div>
        {s.audit.length ? (
          <ul className={w.timeline}>
            {s.audit.map((a, i) => (
              <li key={`${a.at}-${i}`}>
                <span className={w.tlDot} aria-hidden />
                <span className={w.fieldValue}>
                  {a.who ? `${a.who}: ` : ''}
                  {a.text}
                </span>
                <span className={`${w.muted} ${w.nowrap}`}>{when(a.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={w.empty}>Nothing in the audit log yet.</p>
        )}
      </section>
    </div>
  );
}
