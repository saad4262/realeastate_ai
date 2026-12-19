'use client';

import { useState, useTransition } from 'react';
import { hideReviewAction, replyReviewAction } from '../../lib/site-review-actions';

/** One text box and a button: the agency's reply, or the admin's reason for hiding (ADR 0126). */
function OneBox({ label, button, run, minLength }: { label: string; button: string; run: (text: string) => Promise<{ ok: boolean; error?: string }>; minLength: number }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await run(text);
          if (r.ok) setText('');
          setError(r.ok ? null : (r.error ?? 'Could not save that.'));
        });
      }}
      style={{ display: 'grid', gap: 6, marginTop: 8 }}
    >
      <label style={{ display: 'grid', gap: 4, fontSize: 12, color: 'var(--text-secondary)' }}>
        {label}
        <textarea value={text} onChange={(e) => setText(e.target.value)} required minLength={minLength} maxLength={1000} rows={2} style={{ font: 'inherit', padding: 8, borderRadius: 8, border: '1px solid var(--border-default)' }} />
      </label>
      {error ? <p role="alert" style={{ margin: 0, fontSize: 12, color: 'var(--rose)' }}>{error}</p> : null}
      <button type="submit" disabled={busy} style={{ justifySelf: 'start', padding: '6px 12px', borderRadius: 8, border: 0, background: 'var(--text-primary)', color: 'var(--surface-card)', font: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
        {busy ? 'Saving…' : button}
      </button>
    </form>
  );
}

export function ReplyForm({ reviewId, again }: { reviewId: string; again: boolean }) {
  return <OneBox label={again ? 'Change your reply' : 'Reply under this review (shown publicly)'} button={again ? 'Save reply' : 'Reply'} minLength={1} run={(t) => replyReviewAction(reviewId, t)} />;
}

export function HideForm({ reviewId }: { reviewId: string }) {
  return <OneBox label="Why hide it? (the agency sees this in its audit log)" button="Hide review" minLength={3} run={(t) => hideReviewAction(reviewId, t)} />;
}
