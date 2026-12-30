'use client';

import { useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import type { SitePlanMapProps } from '@repo/ui/maps';

/** Google's script loads only when someone opens Satellite: the Plan view is plain SVG from the server. */
const SitePlanMap = dynamic(() => import('@repo/ui/maps').then((m) => m.SitePlanMap), { ssr: false });

/** The site plan's two views (ADR 0149): Plan (drawn on the server, passed in) and Satellite. */
export function SitePlanViews({ plan, satellite }: { plan: ReactNode; satellite: SitePlanMapProps }) {
  const [view, setView] = useState<'plan' | 'satellite'>('plan');
  const tab = (v: typeof view, label: string) => (
    <button
      type="button"
      aria-pressed={view === v}
      onClick={() => setView(v)}
      className={`cursor-pointer rounded-md border-0 px-3.5 py-1.5 text-body-sm font-medium ${view === v ? 'bg-card text-ink shadow-card' : 'bg-transparent text-ink-soft hover:text-ink'}`}
    >
      {label}
    </button>
  );
  return (
    <div className="mt-3">
      <div role="group" aria-label="Site plan view" className="inline-flex gap-0.5 rounded-lg border border-line bg-sunken p-0.5">
        {tab('plan', 'Plan')}
        {tab('satellite', 'Satellite')}
      </div>
      <div className="mt-3">{view === 'plan' ? plan : <SitePlanMap {...satellite} height={380} />}</div>
    </div>
  );
}
