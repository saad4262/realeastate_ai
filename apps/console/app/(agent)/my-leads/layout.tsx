import type { ReactNode } from 'react';
import { hubFontVars } from '@/components/live-hub/fonts';
import hub from '@/components/live-hub/live-hub.module.css';

/** Leads board and lead workspace (ADR 0133; mocks docs/mocks/leads): the design's type and tokens, edge to edge. */
export default function LeadsLayout({ children }: { children: ReactNode }) {
  return (
    <div data-full-bleed className={`${hub.hub} ${hubFontVars}`}>
      {children}
    </div>
  );
}
