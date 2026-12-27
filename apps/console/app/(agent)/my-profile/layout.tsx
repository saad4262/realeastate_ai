import type { ReactNode } from 'react';
import { hubFontVars } from '@/components/live-hub/fonts';

/** Complete your profile (ADR 0140): the Stitch type, as LIVE HUB and CRM load it. */
export default function MyProfileLayout({ children }: { children: ReactNode }) {
  return <div className={hubFontVars}>{children}</div>;
}
