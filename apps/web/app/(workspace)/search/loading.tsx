import { WebShell } from '../../../components/web-shell';
import { portalFonts } from '../../portal-fonts';
import { ResultListSkeleton, PanelSkeleton, SearchBarSkeleton, Bar } from '../../../components/skeletons';

/**
 * Only ever seen on a COLD arrival at /search — from the home page, or a
 * pasted link.
 *
 * Searching from the search page does not reach this: The search box pushes inside
 * a useTransition, and a transition suppresses loading.tsx by design. That is
 * the better behaviour there — the box stays on screen with its own spinner in
 * the button, and the keyed Suspense boundaries swap only the results. The two
 * mechanisms compose rather than compete.
 */
export default function SearchLoading() {
  return (
    <WebShell bare>
      {/* The same skin, container, order and rhythm as page.tsx — box, heading,
          count line, then results beside a sidebar. A skeleton in a different
          shape from the page it stands in for is a layout shift with extra
          steps, and the portal skin has to be here too or the page arrives and
          changes colour. */}
      <main data-skin="portal" className={`${portalFonts} min-h-screen bg-canvas`}>
        <div className="mx-auto w-full max-w-[920px] px-6 pb-20 pt-5">
          <SearchBarSkeleton />
          <div className="mt-6">
            <Bar w="26rem" h="1.75rem" />
          </div>
          <div className="mt-2 pb-md">
            <Bar w="18rem" h="1rem" />
          </div>
          <div className="grid items-start gap-5 pt-4 lg:grid-cols-[1fr_290px]">
            <section>
              <ResultListSkeleton count={4} />
            </section>
            <aside className="grid gap-4">
              <PanelSkeleton rows={3} />
              <PanelSkeleton rows={4} />
            </aside>
          </div>
        </div>
      </main>
    </WebShell>
  );
}
