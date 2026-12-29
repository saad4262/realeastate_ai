import type { ReactNode } from 'react';
import { hubFontVars } from '@/components/live-hub/fonts';
import { CrumbBar } from '@/components/listings/stitch-ui';
import s from '@/components/listings/stitch.module.css';
import f from './import-frame.module.css';

/** A Listings import in the Stitch Listings chrome: the breadcrumb bar and the page's 24px margins (docs/mocks/listings). */
export function ListingImportFrame({ base, here, children }: { base: string; here: string; children: ReactNode }) {
  return (
    <div data-full-bleed className={`${s.root} ${hubFontVars} ${f.frame}`}>
      <CrumbBar base={base} here={here} />
      <div className={`${s.page} ${f.body}`}>{children}</div>
    </div>
  );
}

export { f as importFrameStyles };
