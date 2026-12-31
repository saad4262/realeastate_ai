'use client';

import { useEffect, useRef, useState } from 'react';
import { loadGoogleMaps, mapsBrowserKey } from './loader';
import styles from './map-view.module.css';

type Ring = [number, number][];
/** GeoJSON, [lng, lat] — as the site plan holds it (ADR 0149). */
export type SitePlanShape = { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };

export type SitePlanMapProps = {
  /** Null when only the building is known. */
  lot: SitePlanShape | null;
  buildings: SitePlanShape[];
  /** Each boundary side's length at its midpoint. */
  sides: { lat: number; lng: number; metres: number }[];
  height?: number;
};

const LOT_YELLOW = '#ffd400';

const paths = (s: SitePlanShape) =>
  (s.type === 'Polygon' ? [s.coordinates] : s.coordinates).flatMap((rings) => rings.map((r) => r.map(([lng, lat]) => ({ lat, lng }))));

/**
 * The site plan's Satellite view: the lot boundary in yellow and the house outline in white over Google's imagery,
 * each side's length on it. Read-only; loaded only when someone opens the tab.
 */
export function SitePlanMap({ lot, buildings, sides, height = 420 }: SitePlanMapProps) {
  const holder = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const drawn: { setMap(m: google.maps.Map | null): void }[] = [];
    loadGoogleMaps()
      .then((maps) => {
        if (cancelled || !holder.current) return;
        const map = new maps.Map(holder.current, {
          mapTypeId: 'satellite',
          tilt: 0,
          mapTypeControl: false,
          streetViewControl: false,
          zoomControl: true,
          cameraControl: false,
          fullscreenControl: true,
        });
        if (lot) drawn.push(new maps.Polygon({ map, paths: paths(lot), strokeColor: LOT_YELLOW, strokeWeight: 3, fillColor: LOT_YELLOW, fillOpacity: 0.06, clickable: false }));
        for (const b of buildings) {
          drawn.push(new maps.Polygon({ map, paths: paths(b), strokeColor: '#ffffff', strokeWeight: 2, fillColor: '#ffffff', fillOpacity: 0.2, clickable: false }));
        }
        for (const s of sides) {
          drawn.push(
            new maps.Marker({
              map,
              position: { lat: s.lat, lng: s.lng },
              icon: { path: maps.SymbolPath.CIRCLE, scale: 0 },
              label: { text: `${s.metres.toFixed(1)} m`, color: '#ffffff', fontSize: '12px', fontWeight: '600', className: styles.sideLabel },
              clickable: false,
            }),
          );
        }
        const bounds = new maps.LatLngBounds();
        for (const s of lot ? [lot] : buildings) for (const p of paths(s)) for (const pt of p) bounds.extend(pt);
        map.fitBounds(bounds, 56);
        setReady(true);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
      for (const d of drawn) d.setMap(null);
    };
  }, [lot, buildings, sides]);

  if (error) {
    return (
      <div className={styles.fallback} style={{ minHeight: height }} role="note">
        <p className={styles.fallbackTitle}>{mapsBrowserKey() ? 'Map could not load' : 'Map not configured'}</p>
        <p className={styles.fallbackBody}>{mapsBrowserKey() ? error : 'Set NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY to show the satellite view. The plan view works without it.'}</p>
      </div>
    );
  }

  return (
    <div className={styles.wrap}>
      <div ref={holder} className={styles.canvas} style={{ height }} role="img" aria-label="Satellite photo with the lot boundary and house outline" />
      {!ready ? <div className={styles.loading}>Loading map…</div> : null}
    </div>
  );
}
