import type { Metadata } from 'next';
import Link from 'next/link';
import { hubActivity, type HubActivity, type HubActivityKind } from '@repo/core/hub';
import { Icon, type IconName } from '../../../../../components/icons';
import { ensureConsumerAccount } from '../../../../../lib/account';
import { getWebDb } from '../../../../../lib/db';
import { requireWebUser } from '../../../../../lib/session';
import { BTN_DARK, HubEmpty, activityBucket, clock, dayMonth, type ActivityBucket } from '../hub-ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Activity · Property Hub', robots: { index: false, follow: false } };

/** How far back the tab reads; "Later" is everything past a month within it. */
const DAYS = 180;

const ICON: Record<HubActivityKind, IconName> = {
  search: 'search',
  view: 'eye',
  save: 'star',
  enquiry: 'mail',
  alert: 'bell',
  watch: 'pin',
};

/**
 * Activity (ADR 0126; drawn as the Lovable design, 2026-12-21): everything this buyer did, newest first, in Today /
 * Yesterday / Last week / Last month / Later cards, each line with its time (today and yesterday) or its date. One read.
 */
export default async function HubActivityPage() {
  await requireWebUser('/account/hub/activity');
  const session = await ensureConsumerAccount();
  if (!session) return null;
  const items = await hubActivity(getWebDb(), { userId: session.id }, { days: DAYS, limit: 300 });
  const now = new Date();

  // Newest first already, so each bucket is one run.
  const groups: { label: ActivityBucket; items: HubActivity[] }[] = [];
  for (const a of items) {
    const label = activityBucket(a.at, now);
    if (groups.at(-1)?.label === label) groups.at(-1)!.items.push(a);
    else groups.push({ label, items: [a] });
  }

  return (
    <>
      <h2 className="m-0 mb-4 text-[1.0625rem] font-semibold text-ink">Activity</h2>
      {!groups.length ? (
        <HubEmpty
          icon="history"
          title="Nothing here yet"
          text="Your searches, the homes you open and save, and the enquiries you send show here, newest first."
          action={
            <Link href="/search" className={BTN_DARK}>
              Start searching
            </Link>
          }
        />
      ) : (
        <div className="grid max-w-3xl gap-5">
          {groups.map((g) => (
            <section key={g.label} aria-label={g.label} className="overflow-hidden rounded-xl border border-line-subtle bg-card">
              <h3 className="m-0 border-0 border-b border-solid border-line-subtle bg-sunken/70 px-4 py-2.5 text-label-md font-semibold text-ink">
                {g.label}
              </h3>
              <ol className="m-0 list-none p-0">
                {g.items.map((a, i) => (
                  <li
                    key={`${a.kind}-${a.at.toISOString()}-${i}`}
                    className="flex items-start gap-3 border-0 border-t border-solid border-line-subtle px-4 py-3.5 first:border-t-0"
                  >
                    <span className="mt-0.5 shrink-0 text-ink-soft [&_svg]:size-[1.125rem]">
                      <Icon name={ICON[a.kind]} />
                    </span>
                    <div className="min-w-0 flex-1">
                      {a.href ? (
                        <Link href={a.href} prefetch={false} className="text-body-md text-ink no-underline hover:text-brand hover:underline">
                          {a.title}
                        </Link>
                      ) : (
                        <span className="text-body-md text-ink">{a.title}</span>
                      )}
                      {a.detail ? <p className="m-0 mt-1 text-body-sm text-ink-soft">{a.detail}</p> : null}
                    </div>
                    <time dateTime={a.at.toISOString()} className="shrink-0 text-label-md tabular-nums text-ink-soft">
                      {g.label === 'Today' || g.label === 'Yesterday' ? clock(a.at) : dayMonth(a.at)}
                    </time>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
