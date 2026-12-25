import type { ReactNode } from 'react';
import { HubLayout } from '@/components/live-hub/pages';

/** LIVE HUB (ADR 0130; mocks docs/mocks/live-hub). */
export default function LiveHubLayout({ children }: { children: ReactNode }) {
  return <HubLayout surface="agency">{children}</HubLayout>;
}
