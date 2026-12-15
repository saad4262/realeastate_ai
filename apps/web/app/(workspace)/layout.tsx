import type { ReactNode } from 'react';
import { WorkspaceShell } from '../../components/workspace';

/**
 * The guide, Home and the account pages share one sidebar (2026-12-14): it is here, in their layout, so it is not
 * rebuilt on every move between them. A route group: the addresses are unchanged. Reads no session, so `/home`
 * stays static.
 */
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
