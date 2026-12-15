'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { deletePostAction, publishPostAction, unschedulePostAction } from '@/lib/social-post-actions';
import styles from '@/components/contacts/contacts.module.css';

/** The buttons on a post that is not being edited (ADR 0117): cancel a schedule, try failed accounts again, delete. */
export function PostButtons({ postId, status, basePath }: { postId: string; status: string; basePath: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, then?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error);
      if (then) then();
      else router.refresh();
    });
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
      {status === 'scheduled' ? <button type="button" className={styles.btnGhost} disabled={busy} onClick={() => run(() => unschedulePostAction(postId))}>Cancel schedule (back to draft)</button> : null}
      {status === 'failed' ? <button type="button" className={styles.btn} disabled={busy} onClick={() => run(async () => { const r = await publishPostAction(postId, null); return r.ok ? { ok: true } : r; })}>Try the failed accounts again</button> : null}
      {status !== 'publishing' ? (
        <button
          type="button"
          className={styles.btnGhost}
          disabled={busy}
          onClick={() => {
            if (window.confirm(status === 'published' ? 'Remove this post from the list here? It stays on the platforms.' : 'Delete this post?')) run(() => deletePostAction(postId), () => router.replace(basePath));
          }}
        >
          Delete
        </button>
      ) : null}
      {error ? <p role="alert" className={styles.error}>{error}</p> : null}
    </div>
  );
}

/** While a post is going out: refresh every 10 s (a server render, never a Server Action poll) until it settles. */
export function RefreshWhileWorking() {
  const router = useRouter();
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, 10_000);
    return () => window.clearInterval(id);
  }, [router]);
  return null;
}
