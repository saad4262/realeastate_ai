import type { AdminReview, ConsoleReview } from '@repo/core/site-reviews';
import { HideForm, ReplyForm } from './review-forms';

/**
 * Reviews from this site (ADR 0126), as the console shows them: stars, who and when, the comment, and the agency's
 * reply under it. A hidden review stays listed with the platform's reason. No edit or delete here: not the agency's.
 */
export function ReviewList({ reviews, mode }: { reviews: (ConsoleReview | AdminReview)[]; mode: 'agency' | 'admin' }) {
  if (!reviews.length) {
    return <p style={{ margin: 0, color: 'var(--text-secondary)' }}>No reviews on this site yet.</p>;
  }
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 }}>
      {reviews.map((r) => (
        <li key={r.id} data-testid="review" style={{ border: '1px solid var(--border-default)', borderRadius: 12, padding: 16, background: 'var(--surface-card)' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'baseline', justifyContent: 'space-between' }}>
            <span>
              <span aria-label={`${r.stars} out of 5 stars`} style={{ color: '#f59e0b', letterSpacing: 1 }}>{'★'.repeat(r.stars)}<span style={{ color: 'var(--border-strong)' }}>{'★'.repeat(5 - r.stars)}</span></span>{' '}
              <strong>{r.author}</strong>
              {r.agentName ? <span style={{ color: 'var(--text-secondary)' }}> · about {r.agentName}</span> : <span style={{ color: 'var(--text-secondary)' }}> · about the agency</span>}
              {'agencyName' in r ? <span style={{ color: 'var(--text-secondary)' }}> · {r.agencyName}</span> : null}
            </span>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{r.createdAt.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
          </div>
          {r.comment ? <p style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{r.comment}</p> : null}
          {r.hiddenReason ? <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--rose)' }}>Hidden by the platform: {r.hiddenReason}</p> : null}
          {r.reports ? <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--text-secondary)' }}>Reported {r.reports} {r.reports === 1 ? 'time' : 'times'}{'reportReasons' in r && r.reportReasons.length ? `: ${r.reportReasons.join(' · ')}` : ''}</p> : null}
          {r.reply ? (
            <div style={{ marginTop: 10, padding: '8px 12px', borderLeft: '3px solid var(--border-strong)', background: 'var(--surface-canvas)', borderRadius: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 600 }}>Reply from the agency</div>
              <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{r.reply}</p>
            </div>
          ) : null}
          {mode === 'agency' && 'mayReply' in r && r.mayReply && !r.hiddenReason ? <ReplyForm reviewId={r.id} again={Boolean(r.reply)} /> : null}
          {mode === 'admin' && !r.hiddenReason ? <HideForm reviewId={r.id} /> : null}
        </li>
      ))}
    </ul>
  );
}
