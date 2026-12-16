'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { agentIcon } from '../../../components/agent-icons';
import { Glyph, Icon } from '../../../components/icons';

const SEEN = 'scheduled-intro';
const card = 'rounded-xl border border-line bg-white p-3 text-left text-[0.8125rem] leading-snug text-ink';
const chip = 'inline-flex items-center gap-1 rounded-md bg-sunken px-2 py-1 text-xs text-ink-soft';
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * The first visit to Scheduled tasks with nothing set up (ADR 0115, after the reference): the three ways to ask. Shown
 * once on each browser. The browser's own dialog: Escape, the focus trap and the backdrop come with it.
 */
export function ScheduledIntro() {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(SEEN) === '1';
    } catch {
      // Private window or blocked storage: show it, and it shows again next time.
    }
    if (!seen && !box.current?.open) box.current?.showModal();
  }, []);
  const close = () => box.current?.close();

  return (
    <dialog
      ref={box}
      aria-labelledby="scheduled-intro-title"
      onClose={() => {
        try {
          localStorage.setItem(SEEN, '1');
        } catch {
          // Nothing to keep it in.
        }
      }}
      className="m-auto w-[min(54rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-line bg-white p-0 text-ink shadow-2xl backdrop:bg-white/70 backdrop:backdrop-blur-[3px]"
    >
      <div className="relative p-5 sm:p-7">
        <button type="button" onClick={close} aria-label="Close" className="absolute right-4 top-4 grid size-8 cursor-pointer place-items-center rounded-full border-0 bg-sunken p-0 text-ink-soft hover:text-ink">
          <Glyph name="close" className="size-[18px]" />
        </button>
        <h2 id="scheduled-intro-title" className="m-0 px-8 text-center text-xl font-semibold tracking-tight">
          Create your first scheduled task
        </h2>
        <p className="mx-auto mb-0 mt-2 max-w-[36rem] text-center text-sm text-ink-soft">Say what you want and when. It runs by itself and tells you what it found.</p>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <Way
            title="On a schedule"
            text="Work that repeats: every day, every week, or every few hours."
            first={
              <div className={card}>
                <b className="font-semibold">Every Monday, 7:00 am</b>
                <div aria-hidden className="mt-2 grid grid-cols-7 text-center text-[0.6875rem] text-ink-soft">
                  {DAYS.map((d, i) => (
                    <span key={d} className={i === 0 ? 'rounded-full bg-brand py-1 font-medium text-white' : 'py-1'}>
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            }
            then={
              <div className={card}>
                <b className="font-semibold">New homes in your suburb</b>, only the ones you have not seen.
                <div className="mt-2">
                  <span className={chip}>
                    <Icon name="doc" className="size-3.5" /> Report by email
                  </span>
                </div>
              </div>
            }
          />
          <Way
            title="When something happens"
            text="Follow a home, and choose what to hear about."
            first={
              <div className={card}>
                <span className={chip}>
                  <Glyph name="favorite" className="size-3.5" /> A home you saved
                </span>
                <p className="mb-0 mt-2 font-semibold">
                  Price reduced <span aria-hidden className="ml-1 inline-block size-2 rounded-full bg-brand align-middle" />
                </p>
              </div>
            }
            then={
              <div className={card}>
                <b className="font-semibold">You are told</b> what changed, once a day or as it happens.
              </div>
            }
          />
          <Way
            title="In your own words"
            text="Put several agents to work in one task."
            first={<div className={card}>&ldquo;Every Friday, the five cheapest homes side by side, and what sold there.&rdquo;</div>}
            then={
              <div className={`${card} flex flex-wrap items-center gap-1.5`}>
                <span className={chip}>
                  <Icon name={agentIcon('comparison')} className="size-3.5" /> Comparison AI
                </span>
                <span aria-hidden>→</span>
                <span className={chip}>
                  <Icon name={agentIcon('suburb_insights')} className="size-3.5" /> Suburb AI
                </span>
                <span aria-hidden>→</span>
                <span className={chip}>One report</span>
              </div>
            }
          />
        </div>

        <div className="mt-6 text-center">
          <button type="button" onClick={close} className="h-10 cursor-pointer rounded-lg border-0 bg-brand px-10 font-[inherit] text-sm font-medium text-white hover:bg-brand-deep">
            Get started
          </button>
        </div>
      </div>
    </dialog>
  );
}

function Way({ title, text, first, then }: { title: string; text: string; first: ReactNode; then: ReactNode }) {
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border border-line">
      <div className="flex flex-1 flex-col justify-center gap-1.5 border-b border-line bg-sunken p-4">
        {first}
        <span aria-hidden className="text-center text-xs leading-none text-ink-soft">
          ↓
        </span>
        {then}
      </div>
      <div className="p-4">
        <h3 className="m-0 text-[0.9375rem] font-semibold">{title}</h3>
        <p className="m-0 mt-1 text-[0.8125rem] text-ink-soft">{text}</p>
      </div>
    </section>
  );
}
