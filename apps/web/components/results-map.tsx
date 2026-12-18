'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import type { MapPin } from '@repo/ui/maps';
import styles from './results-map.module.css';

/**
 * The map arrives only when someone asks for it.
 *
 * MapView was a static import, so its code shipped with this component whether
 * or not the map was ever opened — and it is collapsed by default, because a
 * map costs a script load and a billed map view and most searches are read as
 * a list. Rendering it conditionally was never code splitting; the module was
 * in the bundle either way.
 *
 * ssr: false because a map cannot render on the server at all: it needs
 * `window` and a Google script that only exists in a browser.
 */
const MapView = dynamic(() => import('@repo/ui/maps').then((m) => m.MapView), {
  ssr: false,
});


/**
 * Every result that has a pin, on one map.
 *
 * Collapsed by default on search: the map costs a script load and a billed map
 * view, and most searches are read as a list. Opening it is a deliberate act.
 * Chat passes `defaultOpen` so pins sit beside the conversation.
 *
 * Unpinned results are counted rather than hidden silently — a buyer comparing
 * "12 results" with nine markers should be told why, not left to guess.
 */
export function ResultsMap({
  pins,
  unpinned,
  defaultOpen = false,
  height = 420,
}: {
  pins: MapPin[];
  unpinned: number;
  defaultOpen?: boolean;
  height?: number;
}) {
  const [open, setOpen] = useState(defaultOpen);

  if (!pins.length) return null;

  return (
    <div className={styles.wrap}>
      <button type="button" className={styles.toggle} onClick={() => setOpen((v) => !v)}>
        {open ? 'Hide map' : `Show ${pins.length} on a map`}
      </button>

      {open ? (
        <>
          <MapView pins={pins} height={height} />
          {unpinned > 0 ? (
            <p className={styles.note}>
              {unpinned} {unpinned === 1 ? 'result is' : 'results are'} not on the map — those
              listings have no pin yet.
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

/**
 * The Map view (ADR 0123): every pin of the search, open from the start, full width. The count is the page's
 * own words for what is drawn, so 200 markers under "225 results" is never left for the visitor to work out.
 */
export function FullMap({ pins, total, height = 560 }: { pins: MapPin[]; total: number; height?: number }) {
  return (
    <div className="relative overflow-hidden rounded-md border border-line-subtle bg-card">
      <p className="absolute left-1/2 top-sm z-10 -translate-x-1/2 rounded-full bg-card px-md py-1.5 text-body-sm text-ink shadow-card">
        {pins.length === total
          ? `${total} ${total === 1 ? 'property' : 'properties'}`
          : `Showing ${pins.length} of ${total} properties`}
      </p>
      <MapView pins={pins} height={height} />
    </div>
  );
}
