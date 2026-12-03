import Link from 'next/link';
import { consumerSkillOffMessage } from '@repo/core/consumer-skills';
import { describeCadence, type listRunsForUser, type listSchedules } from '@repo/core/schedules';
import { priceLabel } from '@repo/core/listings/format';
import type { PublicListingSummary } from '@repo/core/listings';
import { ScheduleRow } from './schedule-row';
import styles from './alerts.module.css';

type Schedules = Awaited<ReturnType<typeof listSchedules>>;
type Runs = Awaited<ReturnType<typeof listRunsForUser>>;

/**
 * What /alerts was (ADR 0110): the saved searches emailed on a schedule, each with its details, on/off, edit and
 * delete, and everything sent. It lives on Automations now — one place for whatever a person has set up. The page
 * reads the data (it already reads the schedules for its own form), so this adds no query of its own.
 */
export function AlertSections({ schedules, runs, alertsBlock }: { schedules: Schedules; runs: Runs; alertsBlock: string | undefined }) {
  /**
   * What was emailed, not what was `delivered`.
   *
   * A run that finds nothing new is still recorded `empty` — that is what the SEARCH found — but it now sends an
   * email anyway, so the page lists what was sent. Old empty runs recorded `email_status: 'skipped'` and stay hidden,
   * because no email was sent for them either.
   */
  const delivered = runs.filter((run) => run.emailStatus === 'sent');

  return (
    <>
      <section className={styles.section}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={styles.sectionLabel}>New listing alerts</h2>
          {/* The guide, not /search: a schedule is created by ASKING for one ("send me this daily"), and the
              confirmation card in the chat is the only place a cadence can be named. See draft_schedule. */}
          <Link href="/chat" className={styles.cta} prefetch={false}>
            Save a new search
          </Link>
        </div>

        {/* ADR 0080: with Smart Alerts off or paused, nothing below is sent — say so above the list, not after a silent week. */}
        {alertsBlock === 'switched_off' || alertsBlock === 'paused' ? (
          <p role="status" className="mt-3 rounded-xl border border-line bg-card px-4 py-3 text-sm text-ink">
            {consumerSkillOffMessage('smart_alerts', alertsBlock)} Until then, none of these searches are emailed.{' '}
            {alertsBlock === 'switched_off' ? (
              <Link href="/account/skills" className="font-semibold underline">
                Open Skills
              </Link>
            ) : null}
          </p>
        ) : null}

        {schedules.length === 0 ? (
          <div className={styles.emptyDashed}>
            <p className={styles.emptyTitle}>You have no saved searches yet</p>
            <p className={styles.emptyBody}>
              Tell the guide what you are after, then ask it to keep watching — &ldquo;send me this every morning&rdquo;.
              We will run it for you and email you what is new.
            </p>
            <Link href="/chat" className={styles.emptyCta} prefetch={false}>
              Ask the guide
            </Link>
          </div>
        ) : (
          <ul className={styles.list}>
            {schedules.map((schedule) => (
              <ScheduleRow
                key={schedule.id}
                id={schedule.id}
                name={schedule.name}
                description={schedule.description}
                searchPath={schedule.searchPath}
                status={schedule.status}
                cadence={describeCadence(schedule)}
                nextRunAt={schedule.nextRunAt.toISOString()}
                failures={schedule.consecutiveFailures}
                timing={{
                  cadence: schedule.cadence,
                  sendAtMinute: schedule.sendAtMinute,
                  sendOnWeekday: schedule.sendOnWeekday,
                  intervalMinutes: schedule.intervalMinutes,
                  timezone: schedule.timezone,
                }}
              />
            ))}
          </ul>
        )}
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionLabel}>Recently sent</h2>

        {delivered.length === 0 ? (
          <p className={styles.empty}>
            Nothing has been sent yet. A saved search emails you the first time it finds something new — not before.
          </p>
        ) : (
          <ul className={styles.list}>
            {delivered.map((run) => {
              // The snapshot is what was true when the run went out and is never re-read from the live tables,
              // so a listing withdrawn since still shows as sent.
              const listings = (run.listings ?? []) as unknown as PublicListingSummary[];
              const ranAt = new Date(run.createdAt);

              return (
                <li key={run.id} className="rounded-2xl border border-line bg-card p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold text-ink">
                      {run.newCount} new {run.newCount === 1 ? 'listing' : 'listings'}
                    </p>
                    <time dateTime={ranAt.toISOString()} className="text-xs text-ink-faint" suppressHydrationWarning>
                      {ranAt.toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })}
                    </time>
                  </div>

                  {run.summary ? <p className="mt-2 text-sm leading-relaxed text-ink-soft">{run.summary}</p> : null}
                  {run.summarySource === 'model' ? <p className="mt-1 text-xs text-ink-faint">Written by the property guide</p> : null}

                  {listings.length > 0 ? (
                    <ul className="mt-3 list-none space-y-1.5 border-t border-line-subtle p-0 pt-3">
                      {listings.slice(0, 4).map((listing) => (
                        <li key={listing.id} className="text-sm">
                          <Link href={`/listing/${listing.id}`} className="text-ink hover:underline">
                            <span className="font-semibold">{priceLabel(listing)}</span>
                            <span className="text-ink-soft">
                              {' '}
                              — {listing.address}, {listing.suburb}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                    <Link
                      href={`/chat?alert=${run.id}`}
                      className="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-brand-ink hover:bg-brand-deep"
                    >
                      Continue this search
                    </Link>
                    {run.emailStatus === 'failed' ? (
                      <span className="text-notice">The email did not send — these results are still here.</span>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
