'use client';

import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { hubHref, type HubSurface } from './paths';

/** Which console the hub's islands are on, set once by the hub's layout. */
const SurfaceContext = createContext<HubSurface>('agency');

export function HubSurfaceProvider({ surface, children }: { surface: HubSurface; children: ReactNode }) {
  return <SurfaceContext.Provider value={surface}>{children}</SurfaceContext.Provider>;
}

export function useHubSurface(): HubSurface {
  return useContext(SurfaceContext);
}

/** `href('/skills')` → this console's page for it. */
export function useHubHref(): (path: string) => string {
  const surface = useContext(SurfaceContext);
  return useCallback((path: string) => hubHref(surface, path), [surface]);
}
