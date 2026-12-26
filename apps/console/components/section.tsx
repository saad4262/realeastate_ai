'use client';

import { Component, Suspense, type ReactNode } from 'react';
import { unstable_rethrow } from 'next/navigation';
import styles from './section.module.css';

/**
 * A card that loads and fails on its own (P1-1): its own Suspense, and its own error boundary, so one slow or broken
 * query never takes the page, the shell or the assistant with it. A Server Component's error under it reaches this
 * boundary as it reaches error.tsx. Use it for secondary parts of a page; the page's main content keeps error.tsx.
 *
 * `failed`: what shows instead — by default one quiet line; `null` for a notice that may simply not be there.
 */
export function Section({ children, fallback = null, failed = DEFAULT_FAILED }: { children: ReactNode; fallback?: ReactNode; failed?: ReactNode }) {
  return (
    <Boundary failed={failed}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </Boundary>
  );
}

const DEFAULT_FAILED = (
  <p className={styles.failed} role="status">
    This part could not load. Reload the page to try again.
  </p>
);

class Boundary extends Component<{ children: ReactNode; failed: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error('Section failed') };
  }

  componentDidCatch(error: unknown) {
    console.error('[section] failed', error instanceof Error ? error.message : error);
  }

  render() {
    if (this.state.error === null) return this.props.children;
    // redirect() and notFound() are Next's, not failures: they go on to the router.
    unstable_rethrow(this.state.error);
    return this.props.failed;
  }
}
