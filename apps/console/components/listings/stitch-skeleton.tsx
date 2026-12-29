import { SkeletonBar } from '@/components/page-skeleton';
import { hubFontVars } from '@/components/live-hub/fonts';
import s from './stitch.module.css';

/**
 * The Listings pages' loading shapes, built from the Stitch pages' own classes (ARCHITECTURE.md § 10): the same
 * full-bleed frame, 48px bar and 24px margins, so the page fills in where it stands instead of jumping from the
 * console's generic padding into the Stitch layout.
 */
export function ListingsSkeleton({ shape }: { shape: 'overview' | 'book' | 'form' | 'import' | 'workspace' }) {
  return (
    <div data-full-bleed className={`${s.root} ${hubFontVars}`} aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading</span>
      {shape === 'workspace' ? <WorkspaceShape /> : <PageShape shape={shape} />}
    </div>
  );
}

function Head() {
  return (
    <div className={s.head}>
      <div className={s.headLeft}>
        <SkeletonBar height={40} width={40} radius={8} />
        <div style={{ display: 'grid', gap: 6 }}>
          <SkeletonBar height={24} width={200} />
          <SkeletonBar height={14} width="min(460px, 60vw)" />
        </div>
      </div>
    </div>
  );
}

function PageShape({ shape }: { shape: 'overview' | 'book' | 'form' | 'import' }) {
  return (
    <>
      <header className={s.topbar}>
        <SkeletonBar height={14} width={220} />
      </header>
      <div className={s.page}>
        <Head />
        {shape === 'overview' ? (
          <>
            <div className={s.kpis}>
              {[0, 1, 2, 3].map((i) => (
                <SkeletonBar key={i} height={102} radius={12} />
              ))}
            </div>
            <div className={s.split}>
              <div className={s.main}>
                <SkeletonBar height={176} radius={12} />
                <SkeletonBar height={216} radius={12} />
              </div>
              <div className={s.rail}>
                <SkeletonBar height={168} radius={12} />
              </div>
            </div>
          </>
        ) : null}
        {shape === 'book' ? (
          <>
            <SkeletonBar height={30} width="min(640px, 100%)" />
            <SkeletonBar height={36} />
            <SkeletonBar height={360} radius={12} />
          </>
        ) : null}
        {shape === 'form' ? <FormShape /> : null}
        {shape === 'import' ? (
          <>
            <SkeletonBar height={38} width="min(960px, 100%)" />
            <SkeletonBar height={230} radius={12} />
            <SkeletonBar height={130} radius={12} />
          </>
        ) : null}
      </div>
    </>
  );
}

function FormShape() {
  return (
    <div className={s.split}>
      <div className={s.main}>
        <SkeletonBar height={128} radius={12} />
        <SkeletonBar height={320} radius={12} />
        <SkeletonBar height={150} radius={12} />
      </div>
      <div className={s.rail}>
        <SkeletonBar height={200} radius={12} />
      </div>
    </div>
  );
}

function WorkspaceShape() {
  return (
    <>
      <header className={s.topbar}>
        <SkeletonBar height={14} width={260} />
      </header>
      <div className={s.wsHead}>
        <div className={s.wsHeadInner}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            <SkeletonBar height={64} width={64} radius={12} />
            <div style={{ display: 'grid', gap: 8 }}>
              <SkeletonBar height={28} width={280} />
              <SkeletonBar height={14} width={320} />
              <SkeletonBar height={14} width={240} />
            </div>
          </div>
        </div>
        <div className={s.wsTabsBar}>
          <div className={s.wsTabs} style={{ height: 38 }}>
            {[72, 104, 96, 52, 150, 120, 140, 136, 76, 112].map((w, i) => (
              <SkeletonBar key={i} height={12} width={w} />
            ))}
          </div>
        </div>
      </div>
      <div className={s.wsBody}>
        <FormShape />
      </div>
    </>
  );
}
