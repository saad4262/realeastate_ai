'use client';

import { Glyph } from '../../../components/icons';
import { Spinner } from '../../../components/spinner';
import styles from './chat.module.css';

/** One thing the guide did for an answer, in the server's words. */
export type Step = { id: string; label: string; done: boolean };

const ended = (label: string) => label.replace(/…$/, '');

/**
 * What the guide is doing while it answers: a line a step, a spinner on the running one and a tick on the finished ones,
 * with grey lines under them until words arrive. Only real steps, from the server's `tool` frames. Once the answer is
 * complete they fold into one line that opens.
 */
export function StepList({ steps, live, waiting }: { steps: Step[]; live: boolean; waiting: boolean }) {
  const list = (
    <ul className={styles.steps}>
      {steps.map((s) => (
        <li key={s.id} className={styles.step}>
          {live && !s.done ? <Spinner /> : <Glyph name="check" className="size-4" />}
          <span>{live && !s.done ? s.label : ended(s.label)}</span>
        </li>
      ))}
    </ul>
  );
  if (!live) {
    return steps.length ? (
      <details className={styles.stepsDone}>
        <summary>{steps.length === 1 ? ended(steps[0]!.label) : `${steps.length} steps`}</summary>
        {steps.length > 1 ? list : null}
      </details>
    ) : null;
  }
  const idle = steps.every((s) => s.done);
  return (
    <div className={waiting ? styles.stepsLive : undefined}>
      {steps.length ? list : null}
      {waiting ? (
        <>
          {idle ? <p className={styles.typingLabel}>{steps.length ? 'Writing your answer…' : 'Reading your message…'}</p> : null}
          <div className={styles.skeleton} aria-hidden>
            <span className={styles.skeletonBar} />
            <span className={`${styles.skeletonBar} ${styles.skeletonBarMid}`} />
            <span className={`${styles.skeletonBar} ${styles.skeletonBarShort}`} />
          </div>
        </>
      ) : null}
    </div>
  );
}
