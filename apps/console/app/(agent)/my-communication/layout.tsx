import type { ReactNode } from 'react';
import { hubFontVars } from '@/components/live-hub/fonts';
import hub from '@/components/live-hub/live-hub.module.css';

/** The Communication Centre (ADR 0135; mocks docs/mocks/communication-centre): the design's type and tokens, edge to edge. */
export default function CommunicationLayout({ children }: { children: ReactNode }) {
  return (
    <div data-full-bleed className={`${hub.hub} ${hubFontVars}`}>
      {children}
    </div>
  );
}
