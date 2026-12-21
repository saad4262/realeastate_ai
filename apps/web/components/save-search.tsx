'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { createScheduleAction } from '../app/alerts/actions';
import { Spinner } from './spinner';

const pill = 'rounded-full border border-line bg-card px-4 py-2 text-sm font-semibold text-ink hover:border-line-strong';

/**
 * Save the search currently on screen, in one click (the user, 2026-12-21).
 *
 * It sends the `searchPath` — the link, not the filters. The server parses
 * it with the same vocabulary /search parses, so what gets saved is what
 * produced the results being looked at, and a browser cannot hand over
 * filters the person never saw (§ 9). That matters more than usual here,
 * because the thing being created sends email in their name. When it is sent
 * is the server's choice too (see createScheduleAction).
 *
 * `signedIn` only decides what this renders. The action refuses on its own.
 */
export function SaveSearch({
  searchPath,
  signedIn,
  hasFilters,
  name,
}: {
  searchPath: string;
  signedIn: boolean;
  hasFilters: boolean;
  /** What was searched ("Pakenham, VIC 3810", "pakenham"): the saved search's name. */
  name: string;
}) {
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // A schedule with no filters is "email me every listing, daily" — a valid
  // search page and a useless alert. The server refuses it too.
  if (!hasFilters) return null;

  if (!signedIn) {
    return (
      <Link href={`/login?next=${encodeURIComponent(searchPath)}`} className={pill}>
        Save this search
      </Link>
    );
  }

  if (saved) {
    return (
      <span className="flex flex-wrap items-center gap-2 text-sm text-success">
        Saved. We&apos;ll email you each evening when something new matches.
        <Link href="/chat?agent=tasks" className="rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-canvas">
          Turn off
        </Link>
      </span>
    );
  }

  return (
    <span className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        aria-busy={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await createScheduleAction(searchPath, name);
            if (result.ok) setSaved(true);
            else setError(result.error);
          });
        }}
        className={`${pill} inline-flex items-center gap-2 disabled:opacity-60`}
      >
        {pending ? (
          <>
            <Spinner /> Saving…
          </>
        ) : (
          'Save this search'
        )}
      </button>
      {error ? (
        <span role="alert" className="rounded-md bg-alert-soft px-3 py-1.5 text-sm text-alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
