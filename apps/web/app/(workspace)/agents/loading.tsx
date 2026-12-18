import { WebShell } from '../../../components/web-shell';
import { ResultListSkeleton } from '../../../components/skeletons';
import { portalFonts } from '../../portal-fonts';

/** The results skeleton, at this page's width: it reads the database once. */
export default function AgentsLoading() {
  return (
    <WebShell bare>
      <div data-skin="portal" className={`${portalFonts} min-h-screen bg-canvas`}>
        <div className="mx-auto w-full max-w-[1000px] px-gutter py-xl">
          <ResultListSkeleton count={3} />
        </div>
      </div>
    </WebShell>
  );
}
