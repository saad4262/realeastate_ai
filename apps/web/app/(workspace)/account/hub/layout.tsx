import type { ReactNode } from 'react';
import { AppFrame } from '../../../../components/app-frame';
import { HubTabs } from './hub-tabs';

/** Property Hub's frame (ADR 0126): the title and tabs stay on screen while a tab's own page loads. */
export default function PropertyHubLayout({ children }: { children: ReactNode }) {
  return (
    <AppFrame wide>
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-2 sm:px-8 lg:pt-8">
        <HubTabs />
        {children}
      </main>
    </AppFrame>
  );
}
