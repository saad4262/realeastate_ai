import type { ReactNode } from 'react';
import { hubFontVars } from '@/components/live-hub/fonts';
import hub from '@/components/live-hub/live-hub.module.css';
import { requireConsoleAccess } from '@/lib/require-console-access';

/** AI AGENTS (ADR 0132; mocks docs/mocks/ai-agents): Live Hub's type and tokens, edge to edge. */
export default async function AiAgentsLayout({ children }: { children: ReactNode }) {
  await requireConsoleAccess('agency');
  return (
    <div data-full-bleed className={`${hub.hub} ${hubFontVars}`}>
      {children}
    </div>
  );
}
