'use client';

import { useEffect, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { ReviewTarget } from '@repo/core/site-reviews';
import { deleteReviewAction, myReviewAction, reportReviewAction, saveReviewAction } from '../lib/site-review-actions';

/** Write, edit or delete one's review of this agent or agency (ADR 0128). Stars 1-5, up to 1,000 characters. */
export function ReviewForm({ target, name }: { target: ReviewTarget; name: string }) {
  const router = useRouter();
  const path = usePathname();
  const [mine, setMine] = useState<{ id: string; stars: number; comment: string } | null>(null);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string; signIn?: boolean } | null>(null);
  const [busy, start] = useTransition();

  useEffect(() => {
    let live = true;
    void myReviewAction(target).then((r) => {
      if (!live || !r) return;
      setMine(r);
      setStars(r.stars);
      setComment(r.comment);
    });
    return () => {
      live = false;
    };
  }, [target]);

  return (
    <form
      data-testid="review-form"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveReviewAction(target, { stars, comment });
          setMessage(r.ok ? { ok: true, text: mine ? 'Your review is updated.' : 'Thank you. Your review is published.' } : { ok: false, text: r.error, signIn: r.signIn });
          if (r.ok) {
            setMine({ id: mine?.id ?? '', stars, comment });
            router.refresh();
          }
        });
      }}
      className="grid gap-3 rounded-xl border border-line bg-card p-4 shadow-card"
    >
      <h3 className="m-0 text-title-sm font-semibold text-ink">{mine ? 'Your review' : `Review ${name}`}</h3>
      <fieldset className="m-0 flex items-center gap-1 border-0 p-0">
        <legend className="sr-only">Stars</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer text-[22px] leading-none">
            <input type="radio" name="stars" value={n} checked={stars === n} onChange={() => setStars(n)} className="sr-only" aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`} />
            <span aria-hidden className={n <= stars ? 'text-[#F59E0B]' : 'text-line-strong'}>★</span>
          </label>
        ))}
      </fieldset>
      <label className="grid gap-1 text-label-md text-ink-soft">
        What was it like? (optional)
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} rows={3} className="w-full rounded-md border border-line bg-canvas px-3 py-2 text-body-md text-ink focus:border-brand focus:outline-none" />
      </label>
      {message ? (
        <p role={message.ok ? 'status' : 'alert'} className={`m-0 text-body-sm ${message.ok ? 'text-success' : 'text-brand-text'}`}>
          {message.text}{' '}
          {message.signIn ? <a href={`/login?next=${encodeURIComponent(path)}`} className="underline">Sign in</a> : null}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || stars === 0} className="cursor-pointer rounded-lg border-0 bg-brand px-4 py-2 font-[inherit] text-body-sm font-semibold text-brand-ink hover:bg-brand-deep disabled:opacity-50">
          {busy ? 'Saving…' : mine ? 'Update review' : 'Publish review'}
        </button>
        {mine?.id ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              start(async () => {
                const r = await deleteReviewAction(mine.id);
                if (r.ok) {
                  setMine(null);
                  setStars(0);
                  setComment('');
                  router.refresh();
                }
                setMessage(r.ok ? { ok: true, text: 'Your review is deleted.' } : { ok: false, text: r.error });
              })
            }
            className="cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-body-sm text-ink-soft underline"
          >
            Delete my review
          </button>
        ) : null}
      </div>
      <p className="m-0 text-label-sm text-ink-faint">Reviews are public with your first name. Only reviews from people with a confirmed email count. The agency can reply, never remove one.</p>
    </form>
  );
}

/** "Report": once per person, with a reason, for the platform to look at. */
export function ReportReview({ reviewId }: { reviewId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [busy, start] = useTransition();
  if (done) return <span className="text-label-sm text-ink-faint">{done}</span>;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-label-sm text-ink-faint underline">
        Report
      </button>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await reportReviewAction(reviewId, reason);
          setDone(r.ok ? 'Reported. Thank you.' : r.error);
        });
      }}
      className="mt-1 flex flex-wrap items-center gap-2"
    >
      <input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={500} placeholder="What is wrong with it?" aria-label="Why report this review" className="min-w-48 flex-1 rounded-md border border-line bg-canvas px-2 py-1 text-body-sm" />
      <button type="submit" disabled={busy} className="cursor-pointer rounded-md border border-line bg-card px-2 py-1 font-[inherit] text-body-sm">
        Send
      </button>
    </form>
  );
}
