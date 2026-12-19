'use client';

import dynamic from 'next/dynamic';
import type { MapPin } from '@repo/ui/maps';

const MapView = dynamic(() => import('@repo/ui/maps').then((m) => m.MapView), { ssr: false });

/** Several listings on one map, each pin a link to its page (the agency and agent pages, step 6). */
export function PinsMap({ pins, height = 300 }: { pins: MapPin[]; height?: number }) {
  if (!pins.length) return null;
  return <MapView pins={pins} height={height} />;
}
