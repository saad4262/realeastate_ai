import type { ReactNode } from 'react';
import { hubFontVars } from '@/components/live-hub/fonts';
import { HubTabs } from '@/components/live-hub/tabs';
import { HubToastProvider } from '@/components/live-hub/toast';
import s from '@/components/live-hub/live-hub.module.css';
import { requireConsoleAccess } from '@/lib/require-console-access';

/** LIVE HUB (ADR 0130; mocks docs/mocks/live-hub): the design's own type and tokens, its tab bar, one toast. */
export default async function LiveHubLayout({ children }: { children: ReactNode }) {
  await requireConsoleAccess('agency');
  return (
    <div data-full-bleed className={`${s.hub} ${hubFontVars}`}>
      <HubToastProvider>
        <HubTabs />
        {children}
      </HubToastProvider>
    </div>
  );
}
