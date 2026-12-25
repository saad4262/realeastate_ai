'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import styles from './sorting.module.css';
import { Icon } from '../../../components/icons';

/**
 * Re-sorting is a refinement, not a new question.
 *
 * Sort used to be four plain <Link>s. They worked — the URL is the only copy
 * of the search, so writing to it is the only correct way to change one — but
 * they gave no sign of having been pressed. The server has to run the search
 * again, and for the ~400 ms that takes, the old order sat there looking like
 * a control that does nothing. Pressing it twice was the obvious next move,
 * and the second press is a whole second search.
 *
 * So the navigation moves into a transition and the pending flag is published
 * here, where the results can read it. Two things follow from that:
 *
 *   1. React keeps the current results on screen for the whole transition
 *      instead of blanking to search/loading.tsx, which is what made a sort
 *      read as a page reload.
 *   2. `Refreshing` can dim and shimmer the list it is about to replace, so
 *      the feedback is on the thing that changes rather than on the button.
 *
 * The other half of this lives in page.tsx, which deliberately leaves `sort`
 * out of the Suspense key: a keyed boundary throws its children away and shows
 * the skeleton, which is right when the visitor has asked a *different*
 * question and wrong here, where the same listings come back in another order.
 */
type Sorting = { pending: boolean; go: (href: string) => void };

const SortingContext = createContext<Sorting>({ pending: false, go: () => {} });

export function SortingProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const value = useMemo<Sorting>(
    () => ({
      pending,
      go: (href: string) =>
        start(() => {
          // scroll: false — a sort changes the order of what is already under
          // the cursor. Jumping to the top of the page throws away the
          // position the visitor was reading at, for no reason.
          router.push(href, { scroll: false });
        }),
    }),
    [pending, router],
  );

  return <SortingContext.Provider value={value}>{children}</SortingContext.Provider>;
}

type Option = { value: string; label: string; href: string };

/**
 * The sort control: a dropdown of real links, intercepted (2026-12-21, the Lovable design).
 *
 * Still <a href> rather than buttons, because the href is the whole search and it has to survive middle-click,
 * "open in new tab", and JavaScript never arriving. A <details> so the list opens with no JavaScript too; the
 * effect only adds closing on a click outside or Escape. next/link would prefetch four full search pages.
 */
export function SortBar({ options, current }: { options: Option[]; current: string }) {
  const { pending, go } = useContext(SortingContext);
  const box = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const chosen = options.find((o) => o.value === current) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      const outside = event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(event.target as Node);
      if (outside && box.current) box.current.open = false;
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <details ref={box} className="relative" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full border border-line bg-card px-3.5 py-1.5 text-[12px] text-ink hover:border-line-strong [&::-webkit-details-marker]:hidden">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-soft">Sort by</span>
        <span className="font-semibold">{chosen?.label}</span>
        <Icon name="chevronDown" />
      </summary>
      <div
        role="group"
        aria-label="Sort results"
        className="absolute right-0 top-full z-20 mt-1 min-w-52 rounded-md border border-line-subtle bg-card py-1 shadow-raised"
      >
        {options.map((option) => {
          const on = option.value === current;
          return (
            <a
              key={option.value || 'default'}
              href={option.href}
              aria-current={on ? 'true' : undefined}
              aria-disabled={pending || undefined}
              className={`flex items-center justify-between gap-md px-md py-2 text-body-sm ${on ? 'font-semibold text-brand' : 'text-ink hover:bg-sunken'}`}
              onClick={(event) => {
                // Anything that is not a plain left click is the browser's: a new tab is a second search.
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                if (box.current) box.current.open = false;
                // Already the current order: re-running the search would return the same rows.
                if (!on) go(option.href);
              }}
            >
              {option.label}
              {on ? <span aria-hidden>✓</span> : null}
            </a>
          );
        })}
      </div>
    </details>
  );
}

/**
 * A row of tabs that change the URL (ADR 0123: List | Map | Inspections | Auctions, and the inspection days).
 *
 * The same intercepted links as SortBar and for the same reasons: the href is the view, so a new tab or no
 * JavaScript still works, and the ordinary click runs as a transition so the old view dims under `Refreshing`
 * instead of the page blanking.
 */
export function TabLinks({
  label,
  options,
  current,
  className,
}: {
  label: string;
  options: { key: string; label: string; href: string; icon?: ReactNode }[];
  current: string;
  className?: string;
}) {
  const { pending, go } = useContext(SortingContext);
  return (
    <nav aria-label={label} className={`flex flex-wrap gap-2 ${className ?? ''}`}>
      {options.map((o) => {
        const on = o.key === current;
        return (
          <a
            key={o.key}
            href={o.href}
            aria-current={on ? 'page' : undefined}
            aria-disabled={pending || undefined}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition motion-reduce:transition-none ${
              on ? 'border-brand bg-brand-soft text-brand' : 'border-line bg-card text-ink-soft hover:bg-sunken hover:text-ink'
            }`}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              if (!on) go(o.href);
            }}
          >
            {o.icon}
            {o.label}
          </a>
        );
      })}
    </nav>
  );
}

/**
 * The region that is about to be replaced, while it is being replaced.
 *
 * Takes server-rendered children and only adds a class, so the results stay a
 * server component — nothing about the listings becomes client state. Pointer
 * events are off for the duration, which is what stops a click landing on the
 * row that used to be in that position.
 */
export function Refreshing({ children }: { children: ReactNode }) {
  const { pending } = useContext(SortingContext);

  return (
    <div className={pending ? styles.refreshing : undefined} aria-busy={pending}>
      {children}
    </div>
  );
}
