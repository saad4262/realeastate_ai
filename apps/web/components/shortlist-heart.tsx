'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { pressHeart, useSavedHomes } from '../lib/saved-homes';
import styles from './shortlist-heart.module.css';

/**
 * Save a home to the shortlist (ADR 0080 C4, ADR 0100), from any card or the listing page. A client island on
 * cached pages: every heart reads one shared store (`lib/saved-homes`), so the page stays cached for everyone
 * and asks the server once, however many cards it draws. What happened is said once, by the toaster.
 *
 * Drawn empty from the first paint, so nothing pops in; it fills when the store knows. `pill` is the listing
 * page's labelled button; `icon` is the round one on a card's photo, named by the address so a page of twenty
 * is not twenty buttons called "Save".
 */
export function ShortlistHeart({
  listingId,
  look = 'pill',
  address,
}: {
  listingId: string;
  /** 'stack' is the listing page's icon over "Save"; 'block' its full-width "Save property" (DETAIL-PAGES-PLAN step 2). */
  /** 'star' is 'icon' drawn as the hub cards' plain star (2026-12-21, the Lovable design). */
  /** 'auction' is the auction card's dark "Add auction to plan": saving puts the home in Property Hub → Auctions (ADR 0126). */
  look?: 'pill' | 'icon' | 'star' | 'stack' | 'block' | 'auction';
  address?: string;
}) {
  const { loaded, signedIn, ids, busy } = useSavedHomes();
  const router = useRouter();
  const [pop, setPop] = useState(0);

  const saved = ids.has(listingId);
  const home = address ?? 'this home';
  const known = loaded && signedIn;

  async function press() {
    if (!saved) setPop((n) => n + 1);
    const next = await pressHeart(listingId);
    if (next) router.push(next);
  }

  const heart = (
    <svg
      key={pop}
      viewBox="0 0 24 24"
      className={`${look === 'icon' || look === 'star' ? 'size-5' : 'size-4'} ${styles.heart} ${pop ? styles.pop : ''}`}
      aria-hidden
      fill="currentColor"
      style={{ fillOpacity: saved ? 1 : 0 }}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
    >
      {/* The listing page's two buttons are the design's star; everywhere else the heart. */}
      <path d={look === 'stack' || look === 'block' || look === 'star' ? 'm12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9L12 3.5Z' : 'M12 20s-7-4.4-9.2-9A4.8 4.8 0 0 1 12 6.6 4.8 4.8 0 0 1 21.2 11C19 15.6 12 20 12 20Z'} />
    </svg>
  );

  const common = {
    type: 'button' as const,
    onClick: press,
    'aria-pressed': known ? saved : undefined,
    'aria-busy': busy.has(listingId) || undefined,
  };

  if (look === 'icon' || look === 'star') {
    return (
      <button
        {...common}
        aria-label={
          loaded && !signedIn ? `Sign in to save ${home}` : `${saved ? 'Saved' : 'Save'} ${home}`
        }
        title={loaded && !signedIn ? 'Sign in to save' : saved ? 'Remove from saved' : 'Save'}
        className={[
          // No preflight on this site: a <button> keeps the browser's border unless told.
          `relative grid size-10 cursor-pointer place-items-center rounded-full border-0 ${look === 'star' ? 'bg-transparent' : 'bg-card/95 shadow-card backdrop-blur-sm'}`,
          'transition duration-200 ease-out hover:scale-110 hover:bg-card hover:text-brand active:scale-90',
          'motion-reduce:transition-none motion-reduce:hover:scale-100',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
          saved ? 'text-brand' : 'text-ink',
        ].join(' ')}
      >
        {pop ? <span key={pop} className={styles.burst} aria-hidden /> : null}
        {heart}
      </button>
    );
  }

  // The listing page's buttons keep the design's words; signed out, a click goes to sign-in and the label says so.
  const signInLabel = loaded && !signedIn ? `Sign in to save ${home}` : undefined;

  if (look === 'stack') {
    return (
      <button
        {...common}
        aria-label={signInLabel}
        className={`inline-flex cursor-pointer flex-col items-center gap-0.5 border-0 bg-transparent p-0 font-[inherit] text-label-sm transition-colors ${saved ? 'text-brand' : 'text-ink-soft hover:text-brand'}`}
      >
        {heart}
        <span>{saved ? 'Saved' : 'Save'}</span>
      </button>
    );
  }

  if (look === 'auction') {
    return (
      <button
        {...common}
        aria-label={loaded && !signedIn ? `Sign in to add the auction at ${home} to your plan` : undefined}
        className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border-0 px-3.5 py-2 font-[inherit] text-body-sm font-medium transition-colors hover:opacity-90 ${saved ? 'bg-success text-white' : 'bg-ink text-canvas'}`}
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.8}><path d="M4 6h16v14H4V6Zm0 4h16M8 3v4m8-4v4" /></svg>
        {saved ? 'In my plan' : 'Add auction to plan'}
      </button>
    );
  }

  if (look === 'block') {
    return (
      <button
        {...common}
        aria-label={signInLabel}
        className={`inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border py-2 font-[inherit] text-body-sm font-medium transition-colors ${saved ? 'border-brand bg-brand-soft text-brand' : 'border-line-strong bg-card text-ink hover:bg-sunken'}`}
      >
        {heart}
        {saved ? 'Saved' : 'Save property'}
      </button>
    );
  }

  return (
    <button
      {...common}
      className={[
        'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 font-[inherit] py-1.5 text-body-sm font-semibold transition duration-200 ease-out active:scale-95 motion-reduce:transition-none',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
        saved
          ? 'border-brand bg-brand-soft text-brand'
          : 'border-line bg-card text-ink hover:border-brand hover:text-brand',
      ].join(' ')}
    >
      {heart} {loaded && !signedIn ? 'Sign in to save' : saved ? 'Saved' : 'Save'}
    </button>
  );
}
