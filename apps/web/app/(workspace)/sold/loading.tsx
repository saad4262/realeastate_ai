import { WebShell } from '../../../components/web-shell';
import { ResultListSkeleton } from '../../../components/skeletons';
import { portalFonts } from '../../portal-fonts';

/** The same skeleton /search uses — this page reads the database twice. */
export default function SoldLoading() {
  return (
    <WebShell bare>
      {/* Its own data-page: smoke reads "sold-index" as proof the page itself rendered, not this skeleton. */}
      <main data-skin="portal" data-page="sold-loading" className={`${portalFonts} min-h-screen bg-canvas`}>
        <div className="mx-auto w-full max-w-[1200px] px-gutter py-md pb-xl">
          <ResultListSkeleton />
        </div>
      </main>
    </WebShell>
  );
}
