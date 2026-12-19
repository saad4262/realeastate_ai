import type { Metadata } from 'next';
import Link from 'next/link';
import { hubEnquiries } from '@repo/core/hub';
import { ensureConsumerAccount } from '../../../../../lib/account';
import { getWebDb } from '../../../../../lib/db';
import { requireWebUser } from '../../../../../lib/session';
import { BTN_DARK, BTN_OUTLINE, BTN_QUIET, CardList, Eyebrow, HomeThumb, HubEmpty, HubSection, Pill, SplitCard, StatStrip, dayMonthYear, relativeDays } from '../hub-ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Enquiries · Property Hub', robots: { index: false, follow: false } };

const KIND: Record<string, string> = { enquiry: 'Enquiry', inspection: 'Inspection request', appraisal: 'Appraisal request', offer: 'Offer' };
const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', maximumFractionDigits: 0 });

/**
 * Enquiries (ADR 0126): every enquiry, inspection request and offer this buyer sent while signed in: which home,
 * which agency and agent, what they wrote, and whether the agency has replied. The agency's own handling of it is
 * never shown. The conversation itself is on Messages. One read.
 */
export default async function HubEnquiriesPage() {
  await requireWebUser('/account/hub/enquiries');
  const session = await ensureConsumerAccount();
  if (!session) return null;
  const rows = await hubEnquiries(getWebDb(), { userId: session.id });
  const now = new Date();

  if (!rows.length)
    return (
      <HubEmpty
        icon="mail"
        title="No enquiries sent yet"
        text="When you contact an agent about a home, ask to inspect or make an offer, it is kept here with the agency's replies."
        action={
          <Link href="/search" className={BTN_DARK}>
            Find a home
          </Link>
        }
      />
    );

  const replied = rows.filter((r) => r.replies > 0).length;
  const agencies = new Set(rows.map((r) => r.agencyName)).size;

  return (
    <>
      <StatStrip
        stats={[
          { label: 'Sent', value: rows.length },
          { label: 'Replied', value: replied },
          { label: 'Awaiting reply', value: rows.length - replied },
          { label: 'Agencies', value: agencies },
        ]}
      />
      <HubSection
        title="Your enquiries"
        count={rows.length}
        action={
          <Link href="/account/messages" className={BTN_OUTLINE}>
            All messages
          </Link>
        }
      >
        <CardList>
          {rows.map((e) => {
            const href = e.listingId && e.listingLive ? `/listing/${e.listingId}` : null;
            return (
              <li key={e.id}>
                <SplitCard
                  aside={
                    <>
                      <Eyebrow tone={e.kind === 'offer' ? 'notice' : 'brand'}>{KIND[e.kind] ?? 'Enquiry'}</Eyebrow>
                      <span className="text-[0.9375rem] font-semibold leading-snug text-ink">{e.agencyName}</span>
                      <span className="text-body-sm text-ink-soft">{e.agentName ? `To ${e.agentName}` : 'To the agency'}</span>
                      <span className="mt-1 text-label-md text-ink">Sent {dayMonthYear(e.sentAt)}</span>
                    </>
                  }
                  footer={
                    <>
                      {e.replies ? (
                        <Pill tone="success">
                          Replied{e.lastReplyAt ? ` ${relativeDays(e.lastReplyAt, now)}` : ''} · {e.replies} {e.replies === 1 ? 'reply' : 'replies'}
                        </Pill>
                      ) : (
                        <Pill tone="notice">Awaiting reply</Pill>
                      )}
                      <span className="flex items-center gap-1">
                        {href ? (
                          <Link href={href} prefetch={false} className={BTN_QUIET}>
                            View home
                          </Link>
                        ) : null}
                        {e.threadId ? (
                          <Link href={`/account/messages/${e.threadId}`} className={BTN_DARK}>
                            Open conversation
                          </Link>
                        ) : null}
                      </span>
                    </>
                  }
                >
                  <div className="flex gap-4">
                    {e.listingId ? <HomeThumb home={{ listingId: e.listingId, mainPhotoKey: e.mainPhotoKey, street: e.street, suburb: e.suburb }} size="sm" href={href} /> : null}
                    <div className="grid min-w-0 flex-1 content-start gap-1">
                      <p className="m-0 truncate text-[0.9375rem] font-semibold text-ink">{e.street}</p>
                      <p className="m-0 text-body-sm text-ink-soft">
                        {e.suburb} {e.state}
                      </p>
                      {e.offerAmount ? (
                        <p className="m-0 text-body-sm text-ink">
                          <span className="font-semibold">Your offer:</span> {AUD.format(e.offerAmount)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  {e.message ? (
                    <blockquote className="m-0 mt-3 line-clamp-2 rounded-lg bg-sunken/60 px-3 py-2 text-body-sm italic text-ink-soft">“{e.message}”</blockquote>
                  ) : null}
                </SplitCard>
              </li>
            );
          })}
        </CardList>
      </HubSection>
    </>
  );
}
